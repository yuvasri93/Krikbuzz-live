import http from 'node:http';
import { createApp } from './app.js';
import { config } from './config.js';
import { RealtimePubSub } from './services/pubsub.js';
import { SimulatorManager } from './services/simulator.js';
import { createDataStore } from './services/store.js';
import { WsHub } from './services/wsHub.js';

async function bootstrap() {
  const store = await createDataStore();
  const pubsub = new RealtimePubSub();

  const wsHub = new WsHub({
    getBallsSince: (matchId, since) => store.getBallsSince(matchId, since),
    getScorecard: (matchId) => store.getScorecard(matchId),
    pubsub,
  });

  await pubsub.init((matchId, message) => {
    wsHub.deliverLocal(matchId, message);
  });

  const simulatorManager = new SimulatorManager(store, wsHub);
  const demoSimulator = simulatorManager.getOrCreate('demo');
  await demoSimulator.hydrate();

  // Ensure incognito visitors see immediate live match data on the very first second
  const existingBalls = await store.getAllBalls('demo');
  if (existingBalls.length === 0) {
    for (let i = 0; i < 3; i += 1) {
      await demoSimulator.step();
    }
  }

  // Hydrate secondary fixture with 3 opening balls (paused by default; admin can start anytime)
  const secondaryMatch = await store.getMatch('ind-eng');
  if (secondaryMatch) {
    const secondarySim = simulatorManager.getOrCreate('ind-eng');
    await secondarySim.hydrate();
    const secBalls = await store.getAllBalls('ind-eng');
    if (secBalls.length === 0) {
      for (let i = 0; i < 3; i += 1) {
        await secondarySim.step();
      }
    }
  }

  const app = createApp({ store, wsHub, simulatorManager });
  const server = http.createServer(app);
  wsHub.attach(server);

  if (config.simulatorAutostart) {
    demoSimulator.start(config.simulatorIntervalMs);
    console.log(`[simulator] Auto-started demo match loop every ${config.simulatorIntervalMs}ms.`);
  }

  server.listen(config.port, () => {
    console.log(
      `[krikbuzz-api] Listening on http://localhost:${config.port} (WS: /ws, store: ${store.mode}, pubsub: ${pubsub.getMode()})`
    );
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[krikbuzz-api] Received ${signal}, shutting down gracefully...`);
    simulatorManager.stopAll();
    await wsHub.close();
    await pubsub.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await store.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[krikbuzz-api] Fatal startup error:', err);
  process.exit(1);
});
