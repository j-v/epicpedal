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

const MONTHLY_SUMMARIES_KEY = 'dashboard:monthly_summaries';
const CURRENT_MONTH_KEY = 'dashboard:current_month';
const WELLNESS_KEY = 'dashboard:wellness';
const PARTIAL_MONTH_PREFIX = 'dashboard:partial_month:';

export interface MonthlySummariesCache {
  byYear: Record<string, MonthlySummary[]>;
  latestActivityId: string;
  fetchedAt: number;
}

export interface CurrentMonthCache {
  activities: Activity[];
  latestActivityId: string;
  month: string;
  fetchedAt: number;
}

export interface PartialMonthCache {
  activities: Activity[];
  month: string;
  fetchedAt: number;
}

export async function getCachedMonthlySummaries(): Promise<MonthlySummariesCache | null> {
  return await get(MONTHLY_SUMMARIES_KEY);
}

export async function setCachedMonthlySummaries(data: MonthlySummariesCache): Promise<void> {
  await set(MONTHLY_SUMMARIES_KEY, data, { ex: 21600 });
}

export async function updateCachedYear(year: string, summaries: MonthlySummary[]): Promise<void> {
  const existing = await getCachedMonthlySummaries();
  const byYear = existing?.byYear ? { ...existing.byYear } : {};
  byYear[year] = summaries;
  
  const updated: MonthlySummariesCache = {
    byYear,
    latestActivityId: existing?.latestActivityId ?? '',
    fetchedAt: existing?.fetchedAt ?? Date.now(),
  };
  
  await setCachedMonthlySummaries(updated);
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
  const keysToDelete: string[] = [MONTHLY_SUMMARIES_KEY, CURRENT_MONTH_KEY, WELLNESS_KEY];
  
  if (useKV) {
    const partialKeys = await kv.keys(`${PARTIAL_MONTH_PREFIX}*`);
    keysToDelete.push(...partialKeys);
  } else {
    for (const k of memoryCache.keys()) {
      if (k.startsWith(PARTIAL_MONTH_PREFIX)) {
        keysToDelete.push(k);
      }
    }
  }
  
  await Promise.all(keysToDelete.map(k => del(k)));
}