import { kv } from '@vercel/kv';
import type { Activity } from 'intervals-icu';

export interface ActivitiesCache {
  activities: Activity[];
  latestActivityId: string;
  ytdStartDate: string;
  fetchedAt: number;
}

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

const ACTIVITIES_KEY = 'dashboard:activities';
const WELLNESS_KEY = 'dashboard:wellness';
const MONTHLY_KEY_PREFIX = 'dashboard:monthly:';

export interface MonthlyCache {
  distance: number;
  elevation: number;
  load: number;
  movingTime: number;
  activityCount: number;
  fetchedAt: number;
}

export async function getCachedMonthly(month: string): Promise<MonthlyCache | null> {
  return await get(`${MONTHLY_KEY_PREFIX}${month}`);
}

export async function setCachedMonthly(month: string, data: MonthlyCache, isCurrentMonth: boolean): Promise<void> {
  const ttl = isCurrentMonth ? 3600 : 2592000;
  await set(`${MONTHLY_KEY_PREFIX}${month}`, data, { ex: ttl });
}

export async function getCachedActivities(): Promise<ActivitiesCache | null> {
  return await get(ACTIVITIES_KEY);
}

export async function setCachedActivities(data: ActivitiesCache): Promise<void> {
  await set(ACTIVITIES_KEY, data, { ex: 3600 });
}

export async function getCachedWellness(): Promise<WellnessCache | null> {
  return await get(WELLNESS_KEY);
}

export async function setCachedWellness(data: WellnessCache): Promise<void> {
  await set(WELLNESS_KEY, data, { ex: 21600 });
}

export async function invalidateCache(): Promise<void> {
  await del(ACTIVITIES_KEY);
  await del(WELLNESS_KEY);
}

export async function invalidateMonthlyCache(month: string): Promise<void> {
  await del(`${MONTHLY_KEY_PREFIX}${month}`);
}

export async function invalidateAllMonthlyCache(): Promise<void> {
  if (useKV) {
    const keys = await kv.keys(`${MONTHLY_KEY_PREFIX}*`);
    await Promise.all(keys.map(k => kv.del(k)));
  } else {
    for (const k of memoryCache.keys()) {
      if (k.startsWith(MONTHLY_KEY_PREFIX)) {
        memoryCache.delete(k);
      }
    }
  }
}