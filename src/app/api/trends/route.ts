import { NextResponse } from 'next/server';
import { createClient } from '@/lib/intervals';
import { ensureFreshCache, getActivitiesForPartialMonth } from '@/lib/dashboard-data';
import {
  getMonthBreakdown,
  computeStatsForPeriod,
  type RideFilter,
  type ActivityStats,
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

    const client = createClient();

    const { byYear, currentMonthCache } = await ensureFreshCache(
      client,
      startDate,
      endDate,
      forceRefresh
    );

    const { firstPartial, completeMonths, lastPartial } = getMonthBreakdown(startDate, endDate);

    const monthsData: ReturnType<typeof toMonthEntry>[] = [];

    // Partial months at the range edges: exact stats from raw activities.
    const addPartialMonth = async (month: string) => {
      const activities = await getActivitiesForPartialMonth(client, month, currentMonthCache);
      const stats = computeStatsForPeriod(activities, startDate, endDate, rideFilter);
      monthsData.push(toMonthEntry(month, stats));
    };

    if (firstPartial) {
      await addPartialMonth(firstPartial);
    }

    // Complete months: pre-aggregated summaries (with indoor/outdoor slices).
    for (const monthStr of completeMonths) {
      const [year, mon] = monthStr.split('-').map(Number);
      const summary = byYear[String(year)]?.[mon - 1];
      if (!summary) continue;
      const stats = rideFilter === 'indoor' ? summary.byType.indoor :
                    rideFilter === 'outdoor' ? summary.byType.outdoor :
                    summary;
      monthsData.push(toMonthEntry(monthStr, stats));
    }

    if (lastPartial && lastPartial !== firstPartial) {
      await addPartialMonth(lastPartial);
    }

    return NextResponse.json({ months: monthsData }, {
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
