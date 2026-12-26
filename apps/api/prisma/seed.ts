import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, Role } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const adminPasswordHash = await bcrypt.hash('Admin@123', 10);
  const fanPasswordHash = await bcrypt.hash('Fan@123', 10);

  await prisma.user.upsert({
    where: { email: 'admin@krikbuzz.live' },
    update: { name: 'Match Referee', role: Role.admin, passwordHash: adminPasswordHash },
    create: {
      email: 'admin@krikbuzz.live',
      name: 'Match Referee',
      passwordHash: adminPasswordHash,
      role: Role.admin,
    },
  });

  await prisma.user.upsert({
    where: { email: 'fan@krikbuzz.live' },
    update: { name: 'Aarav Sharma', role: Role.fan, passwordHash: fanPasswordHash },
    create: {
      email: 'fan@krikbuzz.live',
      name: 'Aarav Sharma',
      passwordHash: fanPasswordHash,
      role: Role.fan,
    },
  });

  await prisma.match.upsert({
    where: { id: 'demo' },
    update: {},
    create: {
      id: 'demo',
      title: 'India vs Australia — 3rd T20I',
      format: 'T20',
      venue: 'Wankhede Stadium, Mumbai',
      teamA: 'India',
      teamB: 'Australia',
      teamAShort: 'IND',
      teamBShort: 'AUS',
      oversLimit: 20,
      status: 'live',
      currentInnings: 1,
      lastSeq: 0,
    },
  });

  console.log('Seeded Krikbuzz Live database successfully:');
  console.log('  Match: demo (India vs Australia — 3rd T20I)');
  console.log('  Admin: admin@krikbuzz.live / Admin@123');
  console.log('  Fan:   fan@krikbuzz.live / Fan@123');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
