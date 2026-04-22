import { NextResponse } from 'next/server';
import { createClient } from '@/lib/intervals';
import { filterRides, type RideFilter } from '@/lib/activity-stats';
import type { Activity } from 'intervals-icu';

const TRENDS_CACHE_KEY = 'dashboard:trends_12m';
const TRENDS_CACHE_TTL = 3600;

const useKV = !!process.env.KV_REST_API_URL;
const memoryCache = new Map<string, { activities: Activity[]; fetchedAt: number }>();

async function getTrendsCache(): Promise<{ activities: Activity[]; fetchedAt: number } | null> {
  if (useKV) {
    const { kv } = await import('@vercel/kv');
    return await kv.get(TRENDS_CACHE_KEY) as { activities: Activity[]; fetchedAt: number } | null;
  }
  return (memoryCache.get(TRENDS_CACHE_KEY) as { activities: Activity[]; fetchedAt: number }) ?? null;
}

async function setTrendsCache(data: { activities: Activity[]; fetchedAt: number }): Promise<void> {
  if (useKV) {
    const { kv } = await import('@vercel/kv');
    await kv.set(TRENDS_CACHE_KEY, data, { ex: TRENDS_CACHE_TTL });
  } else {
    memoryCache.set(TRENDS_CACHE_KEY, data);
  }
}

const RIDE_TYPES = ['Ride', 'VirtualRide', 'GravelRide', 'MountainBikeRide', 'EBikeRide'];

function isRideType(type: string | undefined): boolean {
  return RIDE_TYPES.includes(type || '');
}

function getMonthsBack(count: number): { monthStr: string; label: string; start: string; end: string }[] {
  const now = new Date();
  const months: { monthStr: string; label: string; start: string; end: string }[] = [];

  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    const monthStr = `${year}-${String(month).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });

    const start = `${monthStr}-01`;
    const nextMonth = new Date(year, month, 1);
    const end = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}-${String(nextMonth.getDate()).padStart(2, '0')}`;

    months.push({ monthStr, label, start, end });
  }
  return months;
}

function computeMonthlyStats(activities: Activity[], rideFilter: RideFilter): { month: string; label: string; distance: number; elevation: number; load: number; movingTime: number; activityCount: number }[] {
  const monthsList = getMonthsBack(12);
  const results: { month: string; label: string; distance: number; elevation: number; load: number; movingTime: number; activityCount: number }[] = [];

  for (const { monthStr, label, start, end } of monthsList) {
    const byDate = activities.filter(a => {
      const date = a.start_date_local?.slice(0, 10);
      return date && date >= start && date < end;
    }).filter(a => isRideType(a.type));

    const filtered = filterRides(byDate, rideFilter);

    const distance = filtered.reduce((sum, a) => sum + (a.icu_distance || a.distance || 0), 0);
    const elevation = filtered.reduce((sum, a) => sum + (a.total_elevation_gain || 0), 0);
    const load = filtered.reduce((sum, a) => sum + (a.icu_training_load || 0), 0);
    const movingTime = filtered.reduce((sum, a) => sum + (a.moving_time || 0), 0);

    results.push({
      month: label,
      label,
      distance: Math.round(distance / 1000 * 10) / 10,
      elevation: Math.round(elevation),
      load: Math.round(load),
      movingTime: Math.round(movingTime),
      activityCount: filtered.length,
    });
  }

  return results;
}

async function fetch12MonthActivities(client: ReturnType<typeof createClient>): Promise<Activity[]> {
  const now = new Date();
  const yearAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  const yearAgoStr = `${yearAgo.getFullYear()}-${String(yearAgo.getMonth() + 1).padStart(2, '0')}-01`;
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const result = await client.activities.listActivities({
    oldest: yearAgoStr,
    newest: today,
    limit: 300,
    fields: ['icu_distance', 'distance', 'total_elevation_gain', 'icu_training_load', 'moving_time', 'type', 'start_date_local'],
  });
  return (result ?? []).filter(a => isRideType(a.type));
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const forceRefresh = searchParams.get('refresh') === 'true';
    const rideFilter = (searchParams.get('filter') as RideFilter) || 'all';
    const now = Date.now();
    const client = createClient();

    let activities: Activity[];

    if (!forceRefresh) {
      const cached = await getTrendsCache();
      if (cached && (now - cached.fetchedAt) < TRENDS_CACHE_TTL * 1000) {
        activities = cached.activities;
      } else {
        activities = await fetch12MonthActivities(client);
        await setTrendsCache({ activities, fetchedAt: now });
      }
    } else {
      activities = await fetch12MonthActivities(client);
      await setTrendsCache({ activities, fetchedAt: now });
    }

    const months = computeMonthlyStats(activities, rideFilter);

    return NextResponse.json({ months }, {
      headers: {
        'Cache-Control': 's-maxage=60, stale-while-revalidate=300',
      },
    });
  } catch (error) {
    console.error('Error fetching trends data:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to fetch trends data' },
      { status: 500 }
    );
  }
}