import { NextResponse } from 'next/server';
import { createClient } from '@/lib/intervals';
import { getCachedActivities, setCachedActivities, getCachedWellness, setCachedWellness, invalidateCache } from '@/lib/dashboard-cache';
import { computeStatsForPeriod, getLatestRideActivity, isRide, getDateRange, type RideFilter } from '@/lib/activity-stats';
import type { Activity } from 'intervals-icu';

const ACTIVITIES_FRESH_TTL = 5 * 60 * 1000;
const ACTIVITIES_STALE_TTL = 60 * 60 * 1000;
const WELLNESS_STALE_TTL = 60 * 60 * 1000;

async function fetchTodayWellness(client: ReturnType<typeof createClient>) {
  const today = getDateRange('day').oldest;
  try {
    const wellness = await client.wellness.getWellnessByDate(today);
    if (wellness && (wellness.ctl != null || wellness.atl != null)) {
      return {
        ctl: wellness.ctl ? Math.round(wellness.ctl * 10) / 10 : null,
        atl: wellness.atl ? Math.round(wellness.atl * 10) / 10 : null,
        tsb: (wellness.ctl != null && wellness.atl != null)
          ? Math.round((wellness.ctl - wellness.atl) * 10) / 10
          : null,
      };
    }
  } catch {
  }
  // TODO validate this fallback is needed

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  const oldestStr = `${sevenDaysAgo.getFullYear()}-${String(sevenDaysAgo.getMonth() + 1).padStart(2, '0')}-${String(sevenDaysAgo.getDate()).padStart(2, '0')}`;
  const tomorrowStr = getDateRange('day').newest;

  const wellnessEntries = await client.wellness.listWellness({
    oldest: oldestStr,
    newest: tomorrowStr,
  });

  if (!wellnessEntries || wellnessEntries.length === 0) {
    return { ctl: null, atl: null, tsb: null };
  }

  const latest = wellnessEntries[wellnessEntries.length - 1];
  return {
    ctl: latest.ctl ? Math.round(latest.ctl * 10) / 10 : null,
    atl: latest.atl ? Math.round(latest.atl * 10) / 10 : null,
    tsb: (latest.ctl != null && latest.atl != null)
      ? Math.round((latest.ctl - latest.atl) * 10) / 10
      : null,
  };
}

async function fetchYTDActivities(client: ReturnType<typeof createClient>) {
  const { oldest, newest } = getDateRange('year');
  const activitiesResult = await client.activities.listActivities({
    oldest,
    newest,
    limit: 300,
    fields: ['id', 'name', 'icu_zone_times', 'icu_hr_zone_times', 'icu_distance', 'distance', 'total_elevation_gain', 'icu_training_load', 'moving_time', 'elapsed_time', 'type', 'start_date_local', 'calories', 'icu_average_watts', 'icu_weighted_avg_watts'],
  });
  return (activitiesResult ?? []).filter(isRide);
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const forceRefresh = searchParams.get('refresh') === 'true';
    const rideFilter = (searchParams.get('filter') as RideFilter) || 'all';

    const now = Date.now();
    const client = createClient();

    if (forceRefresh) {
      await invalidateCache();
    }

    const cachedActivities = await getCachedActivities();
    const cachedWellness = await getCachedWellness();

    let activities: Activity[];
    let wellnessData: { ctl: number | null; atl: number | null; tsb: number | null };

    const activitiesFresh = cachedActivities && (now - cachedActivities.fetchedAt) < ACTIVITIES_FRESH_TTL;
    const activitiesStale = cachedActivities && (now - cachedActivities.fetchedAt) < ACTIVITIES_STALE_TTL;
    const yearStart = getDateRange('year').oldest;
    const cacheValidYear = cachedActivities?.ytdStartDate === yearStart;

    if (forceRefresh || !cachedActivities || !activitiesStale || !cacheValidYear) {
      const [fetchedActivities, fetchedWellness] = await Promise.all([
        fetchYTDActivities(client),
        fetchTodayWellness(client),
      ]);

      activities = fetchedActivities;
      wellnessData = fetchedWellness;

      const latestRide = getLatestRideActivity(activities, rideFilter);
      await setCachedActivities({
        activities,
        latestActivityId: latestRide?.id ?? '',
        ytdStartDate: yearStart,
        fetchedAt: now,
      });
      await setCachedWellness({
        ...wellnessData,
        fetchedAt: now,
      });

    } else if (activitiesFresh) {
      activities = cachedActivities.activities;

      if (!cachedWellness || (now - cachedWellness.fetchedAt) >= WELLNESS_STALE_TTL) {
        wellnessData = await fetchTodayWellness(client);
        await setCachedWellness({ ...wellnessData, fetchedAt: now });
      } else {
        wellnessData = cachedWellness;
      }

    } else {
      const { newest } = getDateRange('day');
      const recentActivityResult = await client.activities.listActivities({
        oldest: '2020-01-01',
        newest,
        limit: 1,
      });
      const latestActivity = recentActivityResult?.find(isRide) ?? null;
      const latestId = latestActivity?.id ?? '';

      if (latestId === cachedActivities.latestActivityId) {
        activities = cachedActivities.activities;
        await setCachedActivities({
          ...cachedActivities,
          fetchedAt: now,
        });
      } else {
        activities = await fetchYTDActivities(client);
        const newLatestRide = getLatestRideActivity(activities, rideFilter);
        await setCachedActivities({
          activities,
          latestActivityId: newLatestRide?.id ?? '',
          ytdStartDate: yearStart,
          fetchedAt: now,
        });
      }

      if (!cachedWellness || (now - cachedWellness.fetchedAt) >= WELLNESS_STALE_TTL) {
        wellnessData = await fetchTodayWellness(client);
        await setCachedWellness({ ...wellnessData, fetchedAt: now });
      } else {
        wellnessData = cachedWellness;
      }
    }

    const dayStats = computeStatsForPeriod(activities, 'day', rideFilter);
    const weekStats = computeStatsForPeriod(activities, 'week', rideFilter);
    const monthStats = computeStatsForPeriod(activities, 'month', rideFilter);
    const yearStats = computeStatsForPeriod(activities, 'year', rideFilter);
    const latestRide = getLatestRideActivity(activities, rideFilter);

    const responseBody = {
      day: { ...dayStats, ...wellnessData },
      week: { ...weekStats, ...wellnessData },
      month: { ...monthStats, ...wellnessData },
      year: { ...yearStats, ...wellnessData },
      latestActivity: latestRide?.id ? {
        id: latestRide.id ?? '',
        name: latestRide.name ?? 'Unknown Activity',
        date: latestRide.start_date_local ?? '',
        distance: ((latestRide.icu_distance ?? latestRide.distance) ?? 0) / 1000,
        movingTime: latestRide.moving_time ?? 0,
        elevation: latestRide.total_elevation_gain ?? 0,
        load: latestRide.icu_training_load ?? 0,
        type: latestRide.type ?? '',
      } : null,
    };

    return NextResponse.json(responseBody, {
      headers: {
        'Cache-Control': 's-maxage=60, stale-while-revalidate=300',
      },
    });
  } catch (error) {
    console.error('Error fetching dashboard data:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to fetch dashboard data' },
      { status: 500 }
    );
  }
}