import { NextResponse } from 'next/server';
import { createClient } from '@/lib/intervals';
import {
  getCachedPartialMonth,
  setCachedPartialMonth,
} from '@/lib/dashboard-cache';
import {
  ensureFreshCache,
  fetchActivitiesForMonth,
  getCurrentMonth,
} from '@/lib/dashboard-data';
import {
  getMonthBreakdown,
  calculateCombinedZoneTime,
  type RideFilter,
  type MonthlySummary,
} from '@/lib/activity-stats';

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

    const monthsData: {
      month: string;
      distance: number;
      elevation: number;
      load: number;
      movingTime: number;
      activityCount: number;
      combinedZoneTime: number[];
    }[] = [];

    const addMonthStats = (monthStr: string, filter: RideFilter) => {
      const [year, mon] = monthStr.split('-').map(Number);
      const monthIndex = mon - 1;
      const yearStr = year.toString();
      let summary: MonthlySummary | null = null;

      if (byYear[yearStr]?.[monthIndex]) {
        summary = byYear[yearStr][monthIndex];
      }

      if (!summary) return;

      const stats = filter === 'indoor' ? summary.byType.indoor :
                    filter === 'outdoor' ? summary.byType.outdoor :
                    summary;

      const date = new Date(year, mon - 1, 1);
      const label = date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

      monthsData.push({
        month: label,
        distance: stats.distance,
        elevation: stats.elevation,
        load: stats.load,
        movingTime: stats.movingTime,
        activityCount: stats.activityCount,
        combinedZoneTime: stats.combinedZoneTime || [0, 0, 0, 0, 0, 0, 0],
      });
    };

    for (const monthStr of completeMonths) {
      addMonthStats(monthStr, rideFilter);
    }

    if (firstPartial) {
      const currentMonthStr = getCurrentMonth();
      if (firstPartial === currentMonthStr) {
        const filtered = currentMonthCache.activities.filter(a => {
          const date = a.start_date_local?.slice(0, 10);
          return date && date >= startDate && date <= endDate;
        });
        if (rideFilter !== 'all') {
          const isIndoor = (t: string) => ['VirtualRide'].includes(t);
          const filteredRides = rideFilter === 'indoor'
            ? filtered.filter(a => isIndoor(a.type ?? ''))
            : filtered.filter(a => !isIndoor(a.type ?? ''));
          const distance = filteredRides.reduce((sum, a) => sum + (a.icu_distance || a.distance || 0), 0) / 1000;
          const elevation = filteredRides.reduce((sum, a) => sum + (a.total_elevation_gain || 0), 0);
          const load = filteredRides.reduce((sum, a) => sum + (a.icu_training_load || 0), 0);
          const movingTime = filteredRides.reduce((sum, a) => sum + (a.moving_time || 0), 0);
          const combinedZoneTime = filteredRides.reduce(
            (acc, a) => {
              const zones = calculateCombinedZoneTime(a);
              for (let i = 0; i < 7; i++) acc[i] += zones[i] || 0;
              return acc;
            },
            [0, 0, 0, 0, 0, 0, 0]
          );
          const [year, mon] = firstPartial.split('-').map(Number);
          const date = new Date(year, mon - 1, 1);
          const label = date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
          monthsData.unshift({
            month: label,
            distance: Math.round(distance * 10) / 10,
            elevation: Math.round(elevation),
            load: Math.round(load),
            movingTime: Math.round(movingTime),
            activityCount: filteredRides.length,
            combinedZoneTime,
          });
        } else {
          const distance = filtered.reduce((sum, a) => sum + (a.icu_distance || a.distance || 0), 0) / 1000;
          const elevation = filtered.reduce((sum, a) => sum + (a.total_elevation_gain || 0), 0);
          const load = filtered.reduce((sum, a) => sum + (a.icu_training_load || 0), 0);
          const movingTime = filtered.reduce((sum, a) => sum + (a.moving_time || 0), 0);
          const combinedZoneTime = filtered.reduce(
            (acc, a) => {
              const zones = calculateCombinedZoneTime(a);
              for (let i = 0; i < 7; i++) acc[i] += zones[i] || 0;
              return acc;
            },
            [0, 0, 0, 0, 0, 0, 0]
          );
          const [year, mon] = firstPartial.split('-').map(Number);
          const date = new Date(year, mon - 1, 1);
          const label = date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
          monthsData.unshift({
            month: label,
            distance: Math.round(distance * 10) / 10,
            elevation: Math.round(elevation),
            load: Math.round(load),
            movingTime: Math.round(movingTime),
            activityCount: filtered.length,
            combinedZoneTime,
          });
        }
      } else {
        let partialCache = await getCachedPartialMonth(firstPartial);
        if (!partialCache) {
          const activities = await fetchActivitiesForMonth(client, firstPartial);
          partialCache = { activities, month: firstPartial, fetchedAt: now };
          await setCachedPartialMonth(firstPartial, partialCache);
        }
        const filtered = partialCache.activities.filter(a => {
          const date = a.start_date_local?.slice(0, 10);
          return date && date >= startDate && date <= endDate;
        });
        if (rideFilter !== 'all') {
          const isIndoor = (t: string) => ['VirtualRide'].includes(t);
          const filteredRides = rideFilter === 'indoor'
            ? filtered.filter(a => isIndoor(a.type ?? ''))
            : filtered.filter(a => !isIndoor(a.type ?? ''));
          const distance = filteredRides.reduce((sum, a) => sum + (a.icu_distance || a.distance || 0), 0) / 1000;
          const elevation = filteredRides.reduce((sum, a) => sum + (a.total_elevation_gain || 0), 0);
          const load = filteredRides.reduce((sum, a) => sum + (a.icu_training_load || 0), 0);
          const movingTime = filteredRides.reduce((sum, a) => sum + (a.moving_time || 0), 0);
          const combinedZoneTime = filteredRides.reduce(
            (acc, a) => {
              const zones = calculateCombinedZoneTime(a);
              for (let i = 0; i < 7; i++) acc[i] += zones[i] || 0;
              return acc;
            },
            [0, 0, 0, 0, 0, 0, 0]
          );
          const [year, mon] = firstPartial.split('-').map(Number);
          const date = new Date(year, mon - 1, 1);
          const label = date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
          monthsData.unshift({
            month: label,
            distance: Math.round(distance * 10) / 10,
            elevation: Math.round(elevation),
            load: Math.round(load),
            movingTime: Math.round(movingTime),
            activityCount: filteredRides.length,
            combinedZoneTime,
          });
        } else {
          const distance = filtered.reduce((sum, a) => sum + (a.icu_distance || a.distance || 0), 0) / 1000;
          const elevation = filtered.reduce((sum, a) => sum + (a.total_elevation_gain || 0), 0);
          const load = filtered.reduce((sum, a) => sum + (a.icu_training_load || 0), 0);
          const movingTime = filtered.reduce((sum, a) => sum + (a.moving_time || 0), 0);
          const combinedZoneTime = filtered.reduce(
            (acc, a) => {
              const zones = calculateCombinedZoneTime(a);
              for (let i = 0; i < 7; i++) acc[i] += zones[i] || 0;
              return acc;
            },
            [0, 0, 0, 0, 0, 0, 0]
          );
          const [year, mon] = firstPartial.split('-').map(Number);
          const date = new Date(year, mon - 1, 1);
          const label = date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
          monthsData.unshift({
            month: label,
            distance: Math.round(distance * 10) / 10,
            elevation: Math.round(elevation),
            load: Math.round(load),
            movingTime: Math.round(movingTime),
            activityCount: filtered.length,
            combinedZoneTime,
          });
        }
      }
    }

    if (lastPartial && lastPartial !== firstPartial) {
      const currentMonthStr = getCurrentMonth();
      if (lastPartial === currentMonthStr) {
        const filtered = currentMonthCache.activities.filter(a => {
          const date = a.start_date_local?.slice(0, 10);
          return date && date >= startDate && date <= endDate;
        });
        if (rideFilter !== 'all') {
          const isIndoor = (t: string) => ['VirtualRide'].includes(t);
          const filteredRides = rideFilter === 'indoor'
            ? filtered.filter(a => isIndoor(a.type ?? ''))
            : filtered.filter(a => !isIndoor(a.type ?? ''));
          const distance = filteredRides.reduce((sum, a) => sum + (a.icu_distance || a.distance || 0), 0) / 1000;
          const elevation = filteredRides.reduce((sum, a) => sum + (a.total_elevation_gain || 0), 0);
          const load = filteredRides.reduce((sum, a) => sum + (a.icu_training_load || 0), 0);
          const movingTime = filteredRides.reduce((sum, a) => sum + (a.moving_time || 0), 0);
          const combinedZoneTime = filteredRides.reduce(
            (acc, a) => {
              const zones = calculateCombinedZoneTime(a);
              for (let i = 0; i < 7; i++) acc[i] += zones[i] || 0;
              return acc;
            },
            [0, 0, 0, 0, 0, 0, 0]
          );
          const [year, mon] = lastPartial.split('-').map(Number);
          const date = new Date(year, mon - 1, 1);
          const label = date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
          monthsData.push({
            month: label,
            distance: Math.round(distance * 10) / 10,
            elevation: Math.round(elevation),
            load: Math.round(load),
            movingTime: Math.round(movingTime),
            activityCount: filteredRides.length,
            combinedZoneTime,
          });
        } else {
          const distance = filtered.reduce((sum, a) => sum + (a.icu_distance || a.distance || 0), 0) / 1000;
          const elevation = filtered.reduce((sum, a) => sum + (a.total_elevation_gain || 0), 0);
          const load = filtered.reduce((sum, a) => sum + (a.icu_training_load || 0), 0);
          const movingTime = filtered.reduce((sum, a) => sum + (a.moving_time || 0), 0);
          const combinedZoneTime = filtered.reduce(
            (acc, a) => {
              const zones = calculateCombinedZoneTime(a);
              for (let i = 0; i < 7; i++) acc[i] += zones[i] || 0;
              return acc;
            },
            [0, 0, 0, 0, 0, 0, 0]
          );
          const [year, mon] = lastPartial.split('-').map(Number);
          const date = new Date(year, mon - 1, 1);
          const label = date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
          monthsData.push({
            month: label,
            distance: Math.round(distance * 10) / 10,
            elevation: Math.round(elevation),
            load: Math.round(load),
            movingTime: Math.round(movingTime),
            activityCount: filtered.length,
            combinedZoneTime,
          });
        }
      } else {
        let partialCache = await getCachedPartialMonth(lastPartial);
        if (!partialCache) {
          const activities = await fetchActivitiesForMonth(client, lastPartial);
          partialCache = { activities, month: lastPartial, fetchedAt: now };
          await setCachedPartialMonth(lastPartial, partialCache);
        }
        const filtered = partialCache.activities.filter(a => {
          const date = a.start_date_local?.slice(0, 10);
          return date && date >= startDate && date <= endDate;
        });
        if (rideFilter !== 'all') {
          const isIndoor = (t: string) => ['VirtualRide'].includes(t);
          const filteredRides = rideFilter === 'indoor'
            ? filtered.filter(a => isIndoor(a.type ?? ''))
            : filtered.filter(a => !isIndoor(a.type ?? ''));
          const distance = filteredRides.reduce((sum, a) => sum + (a.icu_distance || a.distance || 0), 0) / 1000;
          const elevation = filteredRides.reduce((sum, a) => sum + (a.total_elevation_gain || 0), 0);
          const load = filteredRides.reduce((sum, a) => sum + (a.icu_training_load || 0), 0);
          const movingTime = filteredRides.reduce((sum, a) => sum + (a.moving_time || 0), 0);
          const combinedZoneTime = filteredRides.reduce(
            (acc, a) => {
              const zones = calculateCombinedZoneTime(a);
              for (let i = 0; i < 7; i++) acc[i] += zones[i] || 0;
              return acc;
            },
            [0, 0, 0, 0, 0, 0, 0]
          );
          const [year, mon] = lastPartial.split('-').map(Number);
          const date = new Date(year, mon - 1, 1);
          const label = date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
          monthsData.push({
            month: label,
            distance: Math.round(distance * 10) / 10,
            elevation: Math.round(elevation),
            load: Math.round(load),
            movingTime: Math.round(movingTime),
            activityCount: filteredRides.length,
            combinedZoneTime,
          });
        } else {
          const distance = filtered.reduce((sum, a) => sum + (a.icu_distance || a.distance || 0), 0) / 1000;
          const elevation = filtered.reduce((sum, a) => sum + (a.total_elevation_gain || 0), 0);
          const load = filtered.reduce((sum, a) => sum + (a.icu_training_load || 0), 0);
          const movingTime = filtered.reduce((sum, a) => sum + (a.moving_time || 0), 0);
          const combinedZoneTime = filtered.reduce(
            (acc, a) => {
              const zones = calculateCombinedZoneTime(a);
              for (let i = 0; i < 7; i++) acc[i] += zones[i] || 0;
              return acc;
            },
            [0, 0, 0, 0, 0, 0, 0]
          );
          const [year, mon] = lastPartial.split('-').map(Number);
          const date = new Date(year, mon - 1, 1);
          const label = date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
          monthsData.push({
            month: label,
            distance: Math.round(distance * 10) / 10,
            elevation: Math.round(elevation),
            load: Math.round(load),
            movingTime: Math.round(movingTime),
            activityCount: filtered.length,
            combinedZoneTime,
          });
        }
      }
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