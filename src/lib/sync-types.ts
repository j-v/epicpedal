/**
 * Shared types for the sync diagnostics embedded in API responses.
 * Pure types, no imports: safe for both server-only modules and client
 * components (the Sync.log terminal).
 */

export type SyncSource = 'cache' | 'upstream' | 'invalidate' | 'probe' | 'mock';

export interface SyncEvent {
  /** What was read or fetched, e.g. "year 2026", "month 2026-11", "wellness". */
  label: string;
  /** cache: served from KV/memory; upstream: fetched from intervals.icu;
   *  invalidate: cache wiped; probe: new-activity check outcome. */
  source: SyncSource;
  /** Defaults to true; false marks a failed upstream call. */
  ok?: boolean;
  /** Age of the cache entry at read time (ms since it was fetched). */
  ageMs?: number;
  /** Duration of the upstream call. */
  ms?: number;
  /** Rides fetched or found. */
  count?: number;
  /** Extra detail, e.g. "ttl 24h" or the failure message. */
  note?: string;
}

export interface SyncReport {
  backend: 'redis' | 'memory';
  generatedAt: number;
  /** intervals.icu calls made while serving this request. */
  upstreamCalls: number;
  upstreamMs: number;
  events: SyncEvent[];
}
