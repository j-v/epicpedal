import { NextResponse } from 'next/server';
import { createClient } from '@/lib/intervals';
import { invalidateCache, getCacheBackend } from '@/lib/dashboard-cache';
import { ensureCurrentMonth, getCurrentWellness } from '@/lib/dashboard-data';
import { getLatestRideActivity, type RideFilter } from '@/lib/activity-stats';
import { SyncCollectorImpl } from '@/lib/sync-diagnostics';
import { getMockAthleteResponse, isMockPreset, mockPresetNames } from '@/lib/mock-athlete';

/**
 * Always-current athlete data, independent of the selected date range:
 * current-day wellness (CTL/ATL/TSB) and the most recent ride (respecting
 * the ride filter). Serves the sections above the date range picker.
 */
export async function GET(request: Request) {
  // Created before the try block: the 502 path reports whatever the
  // collector managed to record before the failure.
  const collector = new SyncCollectorImpl(getCacheBackend());
  try {
    const { searchParams } = new URL(request.url);
    const rideFilter = (searchParams.get('filter') as RideFilter) || 'all';
    const forceRefresh = searchParams.get('refresh') === 'true';

    // Mock mode: serve a canned latest-ride payload without touching
    // upstream or cache.
    // Dev-only (NODE_ENV is 'development' under `next dev`, 'production'
    // in every built deployment). In production the param falls through
    // to real data — no 404, no error body
    const mockName = searchParams.get('mock');
    if (mockName && process.env.NODE_ENV !== 'production') {
      if (!isMockPreset(mockName)) {
        return NextResponse.json(
          { error: `Unknown mock preset "${mockName}". Valid: ${mockPresetNames().join(', ')}` },
          { status: 400 }
        );
      }
      return NextResponse.json(getMockAthleteResponse(mockName), {
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    const client = createClient();
    if (forceRefresh) {
      collector.push({ label: 'cache', source: 'invalidate', note: 'manual refresh' });
      await invalidateCache();
    }

    const currentMonthCache = await ensureCurrentMonth(client, undefined, collector);
    const wellness = await getCurrentWellness(client, collector);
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
        avgPower: latestRide.icu_average_watts ?? null,
        calories: latestRide.calories ?? null,
      } : null,
      sync: collector.report(),
    }, {
      headers: {
        'Cache-Control': 's-maxage=60, stale-while-revalidate=300',
      },
    });
  } catch (error) {
    console.error('Error fetching athlete data:', error);
    return NextResponse.json(
      { error: 'Failed to fetch athlete data', sync: collector.report() },
      { status: 502 }
    );
  }
}
