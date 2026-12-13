import type { NextConfig } from 'next';

const config: NextConfig = {
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  devIndicators: false,
  poweredByHeader: false,
};

export default config;
