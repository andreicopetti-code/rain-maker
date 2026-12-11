import type { Metadata, Viewport } from 'next';
import { DM_Sans } from 'next/font/google';
import { headers } from 'next/headers';
import { AppShell } from '@/components/AppShell';
import { WarmRoutes } from '@/components/nav/WarmRoutes';
import { APP_NAME, APP_PRODUCTION_URL, APP_TAGLINE } from '@/lib/brand';
import { detectMobileShellFromHeaders } from '@/lib/nav/detect-mobile-shell';
import { MobileShellProvider } from '@/lib/nav/use-is-mobile-shell';
import appleSplashes from '@/lib/pwa-apple-splashes.json';
import './globals.css';

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-dm-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') || APP_PRODUCTION_URL,
  ),
  title: APP_NAME,
  description: APP_TAGLINE,
  applicationName: APP_NAME,
  appleWebApp: {
    capable: true,
    title: APP_NAME,
    statusBarStyle: 'default',
  },
  formatDetection: {
    telephone: false,
  },
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { url: '/icon-1024.png', sizes: '1024x1024', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  // Android Chrome: layout encolhe com o teclado (em vez de overlay).
  interactiveWidget: 'resizes-content',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F1F5F9' },
    { media: '(prefers-color-scheme: dark)', color: '#0B1220' },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const headerList = await headers();
  const initialIsMobile = detectMobileShellFromHeaders(headerList);

  return (
    <html
      lang="pt-BR"
      className={dmSans.variable}
      data-shell={initialIsMobile ? 'mobile' : 'desktop'}
      suppressHydrationWarning
    >
      <head>
        {/* Splash nativo iOS (Add to Home Screen) — evita esticar o ícone 180px */}
        {appleSplashes.map((splash) => (
          <link
            key={splash.href}
            rel="apple-touch-startup-image"
            href={splash.href}
            media={splash.media}
          />
        ))}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('ceo-brain-theme');if(t==='dark')document.documentElement.setAttribute('data-theme','dark');var mq=window.matchMedia('(max-width:899px)');function s(){document.documentElement.setAttribute('data-shell',mq.matches?'mobile':'desktop');}s();mq.addEventListener('change',s);}catch(e){}})();`,
          }}
        />
      </head>
      <body>
        <MobileShellProvider initialIsMobile={initialIsMobile}>
          <WarmRoutes />
          <AppShell>{children}</AppShell>
        </MobileShellProvider>
      </body>
    </html>
  );
}
