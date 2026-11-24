/**
 * App version, single-sourced from package.json via the `env` key in
 * next.config.ts. Inlined at build time so it is safe in client components.
 */
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "0.0.0";
