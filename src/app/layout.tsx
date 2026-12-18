import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { headers } from 'next/headers';

const inter = localFont({
  src: '../assets/fonts/inter.woff2',
  weight: '100 900',
  display: 'swap',
  variable: '--font-inter',
});

const sora = localFont({
  src: '../assets/fonts/sora.woff2',
  weight: '100 800',
  display: 'swap',
  variable: '--font-sora',
});

const instrumentSerif = localFont({
  src: '../assets/fonts/instrument-serif-italic.woff2',
  weight: '400',
  style: 'italic',
  display: 'swap',
  variable: '--font-instrument',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://banca.monivia.it'),
  title: 'Monivia Banca | Il tuo capitale, in movimento',
  description: 'Conto, carte e pagamenti in un unico spazio sicuro. Monitora ogni operazione con chiarezza e gestisci il tuo capitale con Monivia Banca.',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
    ],
    apple: '/apple-touch-icon.png',
    other: [
      { url: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
  },
  manifest: '/site.webmanifest',
  openGraph: {
    title: 'Monivia Banca',
    description: 'Gestione sicura dei fondi Monivia â€” conto, carte, pagamenti e trasferimenti.',
    url: 'https://banca.monivia.it',
    siteName: 'Monivia Banca',
    images: [{ url: '/og-default.png', width: 1200, height: 630 }],
    locale: 'it_IT',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Monivia Banca',
    description: 'Gestione sicura dei fondi Monivia.',
    images: ['/og-default.png'],
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Force dynamic rendering so the per-request CSP nonce from the proxy is applied to Next.js scripts.
  await headers();
  return (
    <html lang="it" className={`${inter.variable} ${sora.variable} ${instrumentSerif.variable} scroll-smooth`}>
      <head>
        <meta name="msapplication-TileColor" content="#0a1628" />
        <meta name="theme-color" content="#0a1628" />
      </head>
      <body className="bg-white text-slate-900 antialiased" style={{ fontFamily: 'var(--font-inter), sans-serif' }}>
        {children}
      </body>
    </html>
  );
}
