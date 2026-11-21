import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them.
  transpilePackages: ['@realestate/i18n'],
  images: {
    remotePatterns: [{ protocol: 'http', hostname: 'localhost', port: '9000' }],
  },
};

export default withNextIntl(nextConfig);
