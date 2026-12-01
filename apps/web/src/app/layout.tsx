import type { Metadata, Viewport } from 'next';
import { DM_Sans } from 'next/font/google';
import { AppShell } from '@/components/AppShell';
import { APP_NAME, APP_PRODUCTION_URL, APP_TAGLINE } from '@/lib/brand';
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
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F1F5F9' },
    { media: '(prefers-color-scheme: dark)', color: '#0B1220' },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={dmSans.variable} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('ceo-brain-theme');if(t==='dark')document.documentElement.setAttribute('data-theme','dark');var mq=window.matchMedia('(max-width:899px)');function s(){document.documentElement.setAttribute('data-shell',mq.matches?'mobile':'desktop');}s();mq.addEventListener('change',s);}catch(e){}})();`,
          }}
        />
      </head>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
