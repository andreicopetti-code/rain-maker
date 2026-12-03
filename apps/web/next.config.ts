import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ['@ceo-brain/shared'],
  experimental: {
    // Next 15 zera o cache do cliente (0s) por padrão — abas refetcham sempre.
    // dynamic: após visitar; static: prefetch={true}/router.prefetch FULL.
    // revalidatePath nas mutations ainda força dados frescos após edições.
    staleTimes: {
      dynamic: 300,
      static: 600,
    },
  },
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'rainmaker.ia.br' }],
        destination: 'https://www.rainmaker.ia.br/:path*',
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Accept-CH',
            value: 'Sec-CH-UA-Mobile, Sec-CH-Viewport-Width',
          },
        ],
      },
      // SW precisa revalidar sempre; senão updates ficam presos no browser.
      {
        source: '/sw.js',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
          {
            key: 'Service-Worker-Allowed',
            value: '/',
          },
        ],
      },
      {
        source: '/offline.html',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
