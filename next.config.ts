import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  typescript: { tsconfigPath: 'tsconfig.web.json' },
  async headers() {
    return ['/dashboard/:path*', '/projects/:path*', '/settings/:path*'].map(source => ({
      source,
      headers: [{ key: 'Cache-Control', value: 'private, no-store' }]
    }));
  }
};

export default config;
