'use client';

import { useSyncExternalStore } from 'react';

const darkModeQuery = typeof window !== 'undefined'
  ? window.matchMedia('(prefers-color-scheme: dark)')
  : null;

function subscribe(callback: () => void) {
  darkModeQuery?.addEventListener('change', callback);
  return () => darkModeQuery?.removeEventListener('change', callback);
}

/**
 * Tracks the OS color-scheme preference via useSyncExternalStore. Needed
 * because chart libraries (recharts) render SVG attributes — they can't
 * consume Tailwind `dark:` classes, so colors must be chosen in JS.
 */
export function usePrefersDark(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => darkModeQuery?.matches ?? false,
    () => false // server snapshot
  );
}
