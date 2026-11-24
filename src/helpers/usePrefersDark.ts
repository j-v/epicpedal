'use client';

import { useSyncExternalStore } from 'react';

// Observes <html data-theme> — the single source of truth for the
// effective theme. The pre-paint init script in the root layout sets it
// from the stored theme mode, and the settings provider keeps it in sync
// (including system-scheme changes while in auto mode). MutationObserver
// covers manual mode picks; the provider's matchMedia listener covers
// auto-mode system flips by rewriting the attribute.
function subscribe(callback: () => void) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  return () => observer.disconnect();
}

/**
 * True when the app is currently rendering the dark (phosphor) theme.
 * Needed because chart libraries (recharts) render SVG attributes —
 * they can't consume the data-theme attribute, so colors must be chosen
 * in JS.
 */
export function usePrefersDark(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.theme === 'dark',
    () => false, // server snapshot
  );
}
