import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Krikbuzz Live — Real-Time Cricket Match Centre',
  description:
    'Live ball-by-ball cricket match centre with AI commentary, grounded Q&A, over predictions, fan chat, voice ask, wicket notifications, and offline PWA scorecard.',
  manifest: '/manifest.json',
  icons: {
    icon: '/icon-192.svg',
    apple: '/icon-192.svg',
  },
};

export const viewport: Viewport = {
  themeColor: '#10B981',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-pitch-950 text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
