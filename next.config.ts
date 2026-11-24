import { loadEnvFile } from 'node:process';
import type { NextConfig } from "next";

try {
  loadEnvFile('.env.local');
} catch {
  // no .env.local — fall through with an empty list
}

const nextConfig: NextConfig = {
  allowedDevOrigins: (process.env.DEV_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean),
};

export default nextConfig;
