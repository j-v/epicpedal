import { NextResponse } from 'next/server';
import { createClient } from '@/lib/intervals';
import { ensureFreshCache, getActivitiesForPartialMonth } from '@/lib/dashboard-data';
import { getCacheBackend } from '@/lib/dashboard-cache';
import { SyncCollectorImpl } from '@/lib/sync-diagnostics';
import {
  combineMonthlyStats,
  addStats,
  computeStatsForPeriod,
  getMonthBreakdown,
  type RideFilter,
  type ActivityStats,
  type MonthlySummary,
} from '@/lib/activity-stats';

function monthLabel(monthStr: string): string {
  const [year, mon] = monthStr.split('-').map(Number);
  return new Date(year, mon - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

function toMonthEntry(monthStr: string, stats: ActivityStats) {
  return {
    month: monthLabel(monthStr),
    distance: stats.distance,
    elevation: stats.elevation,
    load: stats.load,
    movingTime: stats.movingTime,
    activityCount: stats.activityCount,
    combinedZoneTime: stats.combinedZoneTime,
  };
}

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

/**
 * All range-bound data in one request: aggregate stats for the selected
 * range, plus the monthly series for the trends window. The client controls
 * both ranges (calendar presets deliberately send a trailing 12-month
 * window while stats use the selected range).
 */
export async function GET(request: Request) {
  // Created before the try block: the 502 path reports whatever the
  // collector managed to record before the failure.
  const collector = new SyncCollectorImpl(getCacheBackend());
  try {
    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const trendsStartDate = searchParams.get('trendsStartDate');
    const trendsEndDate = searchParams.get('trendsEndDate');
    const rideFilter = (searchParams.get('filter') as RideFilter) || 'all';
    const forceRefresh = searchParams.get('refresh') === 'true';

    if (!startDate || !endDate || !trendsStartDate || !trendsEndDate) {
      return NextResponse.json(
        { error: 'startDate, endDate, trendsStartDate and trendsEndDate are required' },
        { status: 400 }
      );
    }

    const client = createClient();

    // The trends window can span years the stats range doesn't; cover the union.
    const earliest = [startDate, trendsStartDate].sort()[0];
    const latest = [endDate, trendsEndDate].sort()[0];

    const { byYear, currentMonthCache } = await ensureFreshCache(
      client,
      earliest,
      latest,
      forceRefresh,
      collector
    );

    // --- Stats for the selected range ---
    const { firstPartial, completeMonths, lastPartial } = getMonthBreakdown(startDate, endDate);

    const completeSummaries: MonthlySummary[] = [];
    for (const monthStr of completeMonths) {
      const [year, mon] = monthStr.split('-').map(Number);
      const summary = byYear[String(year)]?.[mon - 1];
      if (summary) completeSummaries.push(summary);
    }

    let stats = combineMonthlyStats(completeSummaries, rideFilter);

    // Partial months at the range edges: exact stats from raw activities.
    const partialMonths: string[] = [];
    if (firstPartial) partialMonths.push(firstPartial);
    if (lastPartial && lastPartial !== firstPartial) partialMonths.push(lastPartial);

    for (const month of partialMonths) {
      const activities = await getActivitiesForPartialMonth(client, month, currentMonthCache, collector, 'range edge');
      stats = addStats(stats, computeStatsForPeriod(activities, startDate, endDate, rideFilter));
    }

    // --- Monthly series for the trends window ---
    const monthsData: ReturnType<typeof toMonthEntry>[] = [];

    const addPartialMonth = async (month: string) => {
      const activities = await getActivitiesForPartialMonth(client, month, currentMonthCache, collector, 'trends edge');
      const partialStats = computeStatsForPeriod(activities, trendsStartDate, trendsEndDate, rideFilter);
      monthsData.push(toMonthEntry(month, partialStats));
    };

    const trends = getMonthBreakdown(trendsStartDate, trendsEndDate);
    if (trends.firstPartial) {
      await addPartialMonth(trends.firstPartial);
    }

    // Complete months: pre-aggregated summaries (with indoor/outdoor slices).
    for (const monthStr of trends.completeMonths) {
      const [year, mon] = monthStr.split('-').map(Number);
      const summary = byYear[String(year)]?.[mon - 1];
      if (!summary) continue;
      const monthStats = rideFilter === 'indoor' ? summary.byType.indoor :
                         rideFilter === 'outdoor' ? summary.byType.outdoor :
                         summary;
      monthsData.push(toMonthEntry(monthStr, monthStats));
    }

    if (trends.lastPartial && trends.lastPartial !== trends.firstPartial) {
      await addPartialMonth(trends.lastPartial);
    }

    return NextResponse.json({
      stats,
      months: monthsData,
      periodLabel: getPeriodLabel(startDate, endDate),
      sync: collector.report(),
    }, {
      headers: {
        'Cache-Control': 's-maxage=60, stale-while-revalidate=300',
      },
    });
  } catch (error) {
    console.error('Error fetching range data:', error);
    return NextResponse.json(
      { error: 'Failed to fetch range data', sync: collector.report() },
      { status: 502 }
    );
  }
}
