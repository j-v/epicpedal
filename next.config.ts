import { loadEnvFile } from 'node:process';
import type { NextConfig } from "next";
import pkg from './package.json';

try {
  loadEnvFile('.env.local');
} catch {
  // no .env.local — fall through with an empty list
}

const nextConfig: NextConfig = {
  // Emits .next/standalone/server.js for the Docker image. Vercel ignores
  // standalone output, so this is additive to the existing deploy path.
  output: 'standalone',
  env: {
    // Inlined at build time; `src/lib/version.ts` is the only consumer.
    NEXT_PUBLIC_APP_VERSION: pkg.version,
  },
  allowedDevOrigins: (process.env.DEV_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean),
};

export default nextConfig;
