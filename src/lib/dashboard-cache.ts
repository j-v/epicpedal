import 'server-only';

import { kv } from '@vercel/kv';
import type { Activity } from 'intervals-icu';
import type { MonthlySummary } from './activity-stats';

export interface WellnessCache {
  ctl: number | null;
  atl: number | null;
  tsb: number | null;
  fetchedAt: number;
}

const useKV = !!process.env.KV_REST_API_URL;
if (!useKV) {
  console.warn('KV not configured; using in-memory cache');
}

/** Which store is backing the cache — surfaced in sync diagnostics. */
export function getCacheBackend(): 'vercel-kv' | 'memory' {
  return useKV ? 'vercel-kv' : 'memory';
}

const memoryCache = new Map<string, unknown>();

async function get<T>(key: string): Promise<T | null> {
  if (useKV) {
    return await kv.get(key) as T | null;
  }
  return (memoryCache.get(key) as T) ?? null;
}

async function set<T>(key: string, value: T, opts?: { ex: number }): Promise<void> {
  if (useKV) {
    await kv.set(key, value, opts?.ex ? { ex: opts.ex } : undefined);
  } else {
    // In-memory fallback ignores TTLs; dev staleness resets on restart or
    // the manual refresh button.
    memoryCache.set(key, value);
  }
}

async function del(key: string): Promise<void> {
  if (useKV) {
    await kv.del(key);
  } else {
    memoryCache.delete(key);
  }
}

// SCAN-based iteration (mitigate O(N) keys() operation by iterating in bounded chunks)
async function delByPrefix(prefix: string): Promise<void> {
  if (useKV) {
    for await (const key of kv.scanIterator({ match: `${prefix}*`, count: 100 })) {
      await del(key);
    }
  } else {
    for (const key of memoryCache.keys()) {
      if (key.startsWith(prefix)) {
        memoryCache.delete(key);
      }
    }
  }
}

const YEARLY_PREFIX = 'dashboard:yearly:'; // dashboard:yearly:2026 -> MonthlySummary[12]
const CURRENT_MONTH_KEY = 'dashboard:current_month';
const WELLNESS_KEY = 'dashboard:wellness';
const PARTIAL_MONTH_PREFIX = 'dashboard:partial_month:';

export interface PartialMonthCache {
  activities: Activity[];
  month: string;
  fetchedAt: number;
}

export interface CurrentMonthCache extends PartialMonthCache {
  latestActivityId: string;
}

// Yearly summaries carry no fetchedAt: expiry is the KV TTL below (a safety
// net for edits/deletes/backfills, which the new-activity probe can't see).
// Use the refresh button (?refresh=true) to force a rebuild.
export async function getCachedYear(year: string): Promise<MonthlySummary[] | null> {
  return await get(`${YEARLY_PREFIX}${year}`);
}

export async function setCachedYear(year: string, summaries: MonthlySummary[]): Promise<void> {
  await set(`${YEARLY_PREFIX}${year}`, summaries, { ex: 86400 });
}

export async function getCachedCurrentMonth(): Promise<CurrentMonthCache | null> {
  return await get(CURRENT_MONTH_KEY);
}

export async function setCachedCurrentMonth(data: CurrentMonthCache): Promise<void> {
  await set(CURRENT_MONTH_KEY, data, { ex: 3600 });
}

export async function getCachedPartialMonth(month: string): Promise<PartialMonthCache | null> {
  return await get(`${PARTIAL_MONTH_PREFIX}${month}`);
}

export async function setCachedPartialMonth(month: string, data: PartialMonthCache): Promise<void> {
  await set(`${PARTIAL_MONTH_PREFIX}${month}`, data, { ex: 86400 });
}

export async function getCachedWellness(): Promise<WellnessCache | null> {
  return await get(WELLNESS_KEY);
}

export async function setCachedWellness(data: WellnessCache): Promise<void> {
  await set(WELLNESS_KEY, data, { ex: 21600 });
}

export async function invalidateCache(): Promise<void> {
  await Promise.all([
    delByPrefix(YEARLY_PREFIX),
    delByPrefix(PARTIAL_MONTH_PREFIX),
    del(CURRENT_MONTH_KEY),
    del(WELLNESS_KEY),
  ]);
}
