import { NextResponse } from 'next/server';
import { createClient } from '@/lib/intervals';
import { getCachedWellness, setCachedWellness } from '@/lib/dashboard-cache';
import {
  ensureFreshCache,
  fetchTodayWellness,
  getActivitiesForPartialMonth,
  WELLNESS_STALE_TTL,
} from '@/lib/dashboard-data';
import {
  combineMonthlyStats,
  addStats,
  computeStatsForPeriod,
  getMonthBreakdown,
  getLatestRideActivity,
  type RideFilter,
  type MonthlySummary,
} from '@/lib/activity-stats';

function getPeriodLabel(startDate: string, endDate: string): string {
  const start = new Date(startDate + 'T00:00:00');
  const end = new Date(endDate + 'T00:00:00');
  const sameYear = start.getFullYear() === end.getFullYear();
  const startLabel = start.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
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

    const { byYear, currentMonthCache } = await ensureFreshCache(
      client,
      startDate,
      endDate,
      forceRefresh
    );

    const { firstPartial, completeMonths, lastPartial } = getMonthBreakdown(startDate, endDate);

    const completeSummaries: MonthlySummary[] = [];
    for (const monthStr of completeMonths) {
      const [year, mon] = monthStr.split('-').map(Number);
      const monthIndex = mon - 1;
      const yearStr = year.toString();
      if (byYear[yearStr]?.[monthIndex]) {
        completeSummaries.push(byYear[yearStr][monthIndex]);
      }
    }

    let stats = combineMonthlyStats(completeSummaries, rideFilter);

    // Partial months at the range edges: exact stats computed from raw
    // activities (cached per month, current month always live).
    const partialMonths: string[] = [];
    if (firstPartial) partialMonths.push(firstPartial);
    if (lastPartial && lastPartial !== firstPartial) partialMonths.push(lastPartial);

    for (const month of partialMonths) {
      const activities = await getActivitiesForPartialMonth(client, month, currentMonthCache);
      stats = addStats(stats, computeStatsForPeriod(activities, startDate, endDate, rideFilter));
    }

    // Wellness (CTL/ATL/TSB) always reflects the current day,
    // regardless of the selected date range.
    let wellness: { ctl: number | null; atl: number | null; tsb: number | null };
    const cachedWellness = await getCachedWellness();
    if (cachedWellness && (now - cachedWellness.fetchedAt) < WELLNESS_STALE_TTL) {
      wellness = { ctl: cachedWellness.ctl, atl: cachedWellness.atl, tsb: cachedWellness.tsb };
    } else {
      wellness = await fetchTodayWellness(client);
      await setCachedWellness({ ...wellness, fetchedAt: now });
    }

    const latestRide = getLatestRideActivity(currentMonthCache.activities, rideFilter);

    const periodLabel = getPeriodLabel(startDate, endDate);

    const responseBody = {
      stats,
      wellness,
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