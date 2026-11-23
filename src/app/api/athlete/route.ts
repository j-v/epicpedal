import { NextResponse } from 'next/server';
import { createClient } from '@/lib/intervals';
import { invalidateCache } from '@/lib/dashboard-cache';
import { ensureCurrentMonth, getCurrentWellness } from '@/lib/dashboard-data';
import { getLatestRideActivity, type RideFilter } from '@/lib/activity-stats';

/**
 * Always-current athlete data, independent of the selected date range:
 * current-day wellness (CTL/ATL/TSB) and the most recent ride (respecting
 * the ride filter). Serves the sections above the date range picker.
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rideFilter = (searchParams.get('filter') as RideFilter) || 'all';
    const forceRefresh = searchParams.get('refresh') === 'true';

    const client = createClient();
    if (forceRefresh) {
      await invalidateCache();
    }

    const currentMonthCache = await ensureCurrentMonth(client);
    const wellness = await getCurrentWellness(client);
    const latestRide = getLatestRideActivity(currentMonthCache.activities, rideFilter);

    return NextResponse.json({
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
    }, {
      headers: {
        'Cache-Control': 's-maxage=60, stale-while-revalidate=300',
      },
    });
  } catch (error) {
    console.error('Error fetching athlete data:', error);
    return NextResponse.json(
      { error: 'Failed to fetch athlete data' },
      { status: 502 }
    );
  }
}
