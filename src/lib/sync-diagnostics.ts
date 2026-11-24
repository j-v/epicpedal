import 'server-only';

import type { SyncEvent, SyncReport } from './sync-types';

/**
 * Per-request sync diagnostics. Each route creates one collector, passes it
 * through the data layer, and embeds collector.report() in its response so
 * the client's Sync.log terminal can show what actually happened: cache
 * reads with ages, upstream calls with durations, probe outcomes,
 * invalidations, failures.
 */
export interface SyncCollector {
  push(event: SyncEvent): void;
  /** Count one upstream intervals.icu call of the given duration. */
  noteUpstream(ms: number): void;
  report(): SyncReport;
}

export class SyncCollectorImpl implements SyncCollector {
  private readonly events: SyncEvent[] = [];
  private upstreamCalls = 0;
  private upstreamMs = 0;

  constructor(private readonly backend: 'vercel-kv' | 'memory') {}

  push(event: SyncEvent) {
    this.events.push(event);
  }

  noteUpstream(ms: number) {
    this.upstreamCalls++;
    this.upstreamMs += ms;
  }

  report(): SyncReport {
    return {
      backend: this.backend,
      generatedAt: Date.now(),
      upstreamCalls: this.upstreamCalls,
      upstreamMs: this.upstreamMs,
      events: this.events,
    };
  }
}

/** No-op collector for call sites that run without diagnostics. */
export const NULL_COLLECTOR: SyncCollector = {
  push() {},
  noteUpstream() {},
  report(): SyncReport {
    return { backend: 'memory', generatedAt: 0, upstreamCalls: 0, upstreamMs: 0, events: [] };
  },
};

export function errorNote(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}

/** Cache-read event helper. */
export function cacheEvent(label: string, ageMs?: number, note?: string): SyncEvent {
  const event: SyncEvent = { label, source: 'cache' };
  if (ageMs != null) event.ageMs = ageMs;
  if (note) event.note = note;
  return event;
}

/**
 * Time one upstream call, count it, and log an event. Re-throws on failure
 * after recording it, so existing error handling is unchanged.
 */
export async function timedUpstream<T>(
  collector: SyncCollector,
  label: string,
  fn: () => Promise<T>,
  count?: (result: T) => number | undefined
): Promise<T> {
  const start = Date.now();
  try {
    const result = await fn();
    const ms = Date.now() - start;
    collector.noteUpstream(ms);
    collector.push({ label, source: 'upstream', ms, count: count?.(result) });
    return result;
  } catch (error) {
    const ms = Date.now() - start;
    collector.noteUpstream(ms);
    collector.push({ label, source: 'upstream', ok: false, ms, note: errorNote(error) });
    throw error;
  }
}
