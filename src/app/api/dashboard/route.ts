import { NextResponse } from 'next/server';
import { createClient } from '@/lib/intervals';
import {
  getCachedMonthlySummaries,
  setCachedMonthlySummaries,
  getCachedCurrentMonth,
  setCachedCurrentMonth,
  getCachedPartialMonth,
  setCachedPartialMonth,
  getCachedWellness,
  setCachedWellness,
  updateCachedYear,
  invalidateCache,
  type MonthlySummariesCache,
  type CurrentMonthCache,
} from '@/lib/dashboard-cache';
import {
  summarizeMonth,
  combineMonthlyStats,
  computeStatsForPeriod,
  getMonthBreakdown,
  getLatestRideActivity,
  isRide,
  type RideFilter,
  type MonthlySummary,
} from '@/lib/activity-stats';
import type { Activity } from 'intervals-icu';

const ACTIVITIES_FRESH_TTL = 5 * 60 * 1000;
const ACTIVITIES_STALE_TTL = 60 * 60 * 1000;
const WELLNESS_STALE_TTL = 60 * 60 * 1000;

const ACTIVITY_FIELDS = [
  'id', 'name', 'icu_zone_times', 'icu_hr_zone_times', 'icu_distance', 'distance',
  'total_elevation_gain', 'icu_training_load', 'moving_time', 'elapsed_time',
  'type', 'start_date_local', 'calories', 'icu_average_watts', 'icu_weighted_avg_watts',
];

function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getToday(): string {
  const now = new Date();
  return formatDate(now);
}

function getCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

async function fetchTodayWellness(client: ReturnType<typeof createClient>) {
  const today = getToday();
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

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  const oldestStr = formatDate(sevenDaysAgo);

  const wellnessEntries = await client.wellness.listWellness({
    oldest: oldestStr,
    newest: today,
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

async function fetchAndSummarizeYear(
  client: ReturnType<typeof createClient>,
  year: number
): Promise<MonthlySummary[]> {
  const result = await client.activities.listActivities({
    oldest: `${year}-01-01`,
    newest: `${year}-12-31`,
    limit: 300,
    fields: ACTIVITY_FIELDS,
  });
  const activities = (result ?? []).filter(isRide);
  const summaries: MonthlySummary[] = [];
  for (let mon = 0; mon < 12; mon++) {
    const monthStr = `${year}-${String(mon + 1).padStart(2, '0')}`;
    const monthActivities = activities.filter(a => {
      const d = a.start_date_local?.slice(0, 7);
      return d === monthStr;
    });
    summaries.push(summarizeMonth(monthActivities, monthStr));
  }
  return summaries;
}

async function fetchActivitiesForMonth(
  client: ReturnType<typeof createClient>,
  month: string
): Promise<Activity[]> {
  const [year, mon] = month.split('-').map(Number);
  const nextMonth = mon === 12
    ? `${year + 1}-01`
    : `${year}-${String(mon + 1).padStart(2, '0')}`;
  const result = await client.activities.listActivities({
    oldest: `${month}-01`,
    newest: `${nextMonth}-01`,
    limit: 300,
    fields: ACTIVITY_FIELDS,
  });
  return (result ?? []).filter(isRide);
}

function getPeriodLabel(startDate: string, endDate: string): string {
  const start = new Date(startDate + 'T00:00:00');
  const end = new Date(endDate + 'T00:00:00');
  const startLabel = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const endLabel = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return `${startLabel} – ${endLabel}`;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const rideFilter = (searchParams.get('filter') as RideFilter) || 'all';
    const forceRefresh = searchParams.get('refresh') === 'true';

    if (!startDate || !endDate) {
      return NextResponse.json(
        { error: 'startDate and endDate are required' },
        { status: 400 }
      );
    }

    const now = Date.now();
    const client = createClient();
    const today = getToday();
    const wellnessAvailable = endDate >= today;

    if (forceRefresh) {
      await invalidateCache();
    }

    let monthlySummaries = await getCachedMonthlySummaries();
    let currentMonthCache = await getCachedCurrentMonth();

    const needsFullRefresh = !monthlySummaries ||
      (now - monthlySummaries.fetchedAt) >= ACTIVITIES_STALE_TTL;

    const startYear = new Date(startDate + 'T00:00:00').getFullYear();
    const endYear = new Date(endDate + 'T00:00:00').getFullYear();

    let didFetch = false;
    for (let year = startYear; year <= endYear; year++) {
      const yearStr = year.toString();
      const needsYearFetch = !monthlySummaries?.byYear[yearStr];

      if (needsFullRefresh || needsYearFetch) {
        const summaries = await fetchAndSummarizeYear(client, year);
        await updateCachedYear(yearStr, summaries);
        didFetch = true;
      }
    }

    if (didFetch) {
      monthlySummaries = await getCachedMonthlySummaries();
    }

    if (currentMonthCache && (now - currentMonthCache.fetchedAt) >= ACTIVITIES_FRESH_TTL) {
      const recentActivityResult = await client.activities.listActivities({
        oldest: '2020-01-01',
        newest: today,
        limit: 1,
      });
      const latestActivity = recentActivityResult?.find(isRide);
      const latestId = latestActivity?.id ?? '';

      if (latestId !== currentMonthCache.latestActivityId) {
        const currentMonth = getCurrentMonth();
        const activities = await fetchActivitiesForMonth(client, currentMonth);
        currentMonthCache = {
          activities,
          latestActivityId: latestId,
          month: currentMonth,
          fetchedAt: now,
        };
        await setCachedCurrentMonth(currentMonthCache);

        const monthSummary = summarizeMonth(activities, currentMonth);
        const year = new Date().getFullYear();
        if (monthlySummaries?.byYear[year]) {
          const monthIndex = new Date().getMonth();
          const updatedYear = [...monthlySummaries.byYear[year]];
          updatedYear[monthIndex] = monthSummary;
          monthlySummaries.byYear[year] = updatedYear;
          monthlySummaries.fetchedAt = now;
          monthlySummaries.latestActivityId = latestId;
          await setCachedMonthlySummaries(monthlySummaries);
        }
      }
    }

    if (!currentMonthCache) {
      const currentMonth = getCurrentMonth();
      const activities = await fetchActivitiesForMonth(client, currentMonth);
      const latestRide = getLatestRideActivity(activities);
      currentMonthCache = {
        activities,
        latestActivityId: latestRide?.id ?? '',
        month: currentMonth,
        fetchedAt: now,
      };
      await setCachedCurrentMonth(currentMonthCache);
    }

    const { firstPartial, completeMonths, lastPartial } = getMonthBreakdown(startDate, endDate);

    const completeSummaries: MonthlySummary[] = [];
    for (const monthStr of completeMonths) {
      const [year, mon] = monthStr.split('-').map(Number);
      const monthIndex = mon - 1;
      const yearStr = year.toString();
      if (monthlySummaries?.byYear[yearStr]?.[monthIndex]) {
        completeSummaries.push(monthlySummaries.byYear[yearStr][monthIndex]);
      }
    }

    let stats = combineMonthlyStats(completeSummaries, rideFilter);

    if (firstPartial) {
      const [year, mon] = firstPartial.split('-').map(Number);
      const currentMonthStr = getCurrentMonth();
      const isCurrentMonth = firstPartial === currentMonthStr;

      if (isCurrentMonth) {
        const partialStats = computeStatsForPeriod(
          currentMonthCache.activities,
          startDate,
          endDate,
          rideFilter
        );
        const firstPartialSummary = summarizeMonth(currentMonthCache.activities, firstPartial);
        const combinedStats: MonthlySummary[] = [];
        if (rideFilter === 'indoor') {
          combinedStats.push({ ...firstPartialSummary, ...firstPartialSummary.byType.indoor });
        } else if (rideFilter === 'outdoor') {
          combinedStats.push({ ...firstPartialSummary, ...firstPartialSummary.byType.outdoor });
        } else {
          combinedStats.push(firstPartialSummary);
        }
        const combined = combineMonthlyStats([...combinedStats, ...completeSummaries], rideFilter);
        stats = combined;
      } else {
        let partialCache = await getCachedPartialMonth(firstPartial);
        if (!partialCache) {
          const activities = await fetchActivitiesForMonth(client, firstPartial);
          partialCache = { activities, month: firstPartial, fetchedAt: now };
          await setCachedPartialMonth(firstPartial, partialCache);
        }
        const partialStats = computeStatsForPeriod(
          partialCache.activities,
          startDate,
          endDate,
          rideFilter
        );
        const firstPartialSummary = summarizeMonth(partialCache.activities, firstPartial);
        if (rideFilter === 'indoor') {
          stats.distance += firstPartialSummary.byType.indoor.distance;
          stats.elevation += firstPartialSummary.byType.indoor.elevation;
          stats.load += firstPartialSummary.byType.indoor.load;
          stats.movingTime += firstPartialSummary.byType.indoor.movingTime;
          stats.calories += firstPartialSummary.byType.indoor.calories;
          stats.activityCount += firstPartialSummary.byType.indoor.activityCount;
          if (firstPartialSummary.byType.indoor.avgPower != null && stats.avgPower != null) {
            stats.avgPower = Math.round((stats.avgPower + firstPartialSummary.byType.indoor.avgPower) / 2);
          } else if (firstPartialSummary.byType.indoor.avgPower != null) {
            stats.avgPower = firstPartialSummary.byType.indoor.avgPower;
          }
        } else if (rideFilter === 'outdoor') {
          stats.distance += firstPartialSummary.byType.outdoor.distance;
          stats.elevation += firstPartialSummary.byType.outdoor.elevation;
          stats.load += firstPartialSummary.byType.outdoor.load;
          stats.movingTime += firstPartialSummary.byType.outdoor.movingTime;
          stats.calories += firstPartialSummary.byType.outdoor.calories;
          stats.activityCount += firstPartialSummary.byType.outdoor.activityCount;
        } else {
          stats.distance += firstPartialSummary.distance;
          stats.elevation += firstPartialSummary.elevation;
          stats.load += firstPartialSummary.load;
          stats.movingTime += firstPartialSummary.movingTime;
          stats.calories += firstPartialSummary.calories;
          stats.activityCount += firstPartialSummary.activityCount;
        }
      }
    }

    if (lastPartial && lastPartial !== firstPartial) {
      const [year, mon] = lastPartial.split('-').map(Number);
      const currentMonthStr = getCurrentMonth();
      const isCurrentMonth = lastPartial === currentMonthStr;

      if (isCurrentMonth) {
        const partialStats = computeStatsForPeriod(
          currentMonthCache.activities,
          startDate,
          endDate,
          rideFilter
        );
        stats.distance += partialStats.distance;
        stats.elevation += partialStats.elevation;
        stats.load += partialStats.load;
        stats.movingTime += partialStats.movingTime;
        stats.calories += partialStats.calories;
        stats.activityCount += partialStats.activityCount;
        if (partialStats.avgPower != null) {
          if (stats.avgPower != null) {
            stats.avgPower = Math.round((stats.avgPower + partialStats.avgPower) / 2);
          } else {
            stats.avgPower = partialStats.avgPower;
          }
        }
      } else {
        let partialCache = await getCachedPartialMonth(lastPartial);
        if (!partialCache) {
          const activities = await fetchActivitiesForMonth(client, lastPartial);
          partialCache = { activities, month: lastPartial, fetchedAt: now };
          await setCachedPartialMonth(lastPartial, partialCache);
        }
        const partialStats = computeStatsForPeriod(
          partialCache.activities,
          startDate,
          endDate,
          rideFilter
        );
        stats.distance += partialStats.distance;
        stats.elevation += partialStats.elevation;
        stats.load += partialStats.load;
        stats.movingTime += partialStats.movingTime;
        stats.calories += partialStats.calories;
        stats.activityCount += partialStats.activityCount;
        if (partialStats.avgPower != null) {
          if (stats.avgPower != null) {
            stats.avgPower = Math.round((stats.avgPower + partialStats.avgPower) / 2);
          } else {
            stats.avgPower = partialStats.avgPower;
          }
        }
      }
    }

    let wellness = { ctl: null as number | null, atl: null as number | null, tsb: null as number | null };
    if (wellnessAvailable) {
      const cachedWellness = await getCachedWellness();
      if (!cachedWellness || (now - cachedWellness.fetchedAt) >= WELLNESS_STALE_TTL) {
        wellness = await fetchTodayWellness(client);
        await setCachedWellness({ ...wellness, fetchedAt: now });
      } else {
        wellness = cachedWellness;
      }
    }

    const latestRide = getLatestRideActivity(currentMonthCache.activities, rideFilter);

    const periodLabel = getPeriodLabel(startDate, endDate);

    const responseBody = {
      stats: { ...stats, period: periodLabel },
      wellness: wellnessAvailable ? wellness : null,
      wellnessAvailable,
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
      periodLabel,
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