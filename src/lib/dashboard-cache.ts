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

const memoryCache = new Map<string, ActivitiesCache | WellnessCache>();

async function get<T extends ActivitiesCache | WellnessCache>(key: string): Promise<T | null> {
  if (useKV) {
    return await kv.get(key) as T | null;
  }
  return (memoryCache.get(key) as T) ?? null;
}

async function set(key: string, value: ActivitiesCache | WellnessCache, opts?: { ex: number }): Promise<void> {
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