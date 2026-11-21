import { NextResponse } from 'next/server';
import { createClient } from '@/lib/intervals';
import {
  getCachedMonthlySummaries,
  getCachedCurrentMonth,
  setCachedCurrentMonth,
  getCachedPartialMonth,
  setCachedPartialMonth,
  updateCachedYear,
  type MonthlySummariesCache,
  type CurrentMonthCache,
} from '@/lib/dashboard-cache';
import {
  summarizeMonth,
  getMonthBreakdown,
  isRide,
  calculateCombinedZoneTime,
  type RideFilter,
  type MonthlySummary,
} from '@/lib/activity-stats';
import type { Activity } from 'intervals-icu';

const ACTIVITIES_FRESH_TTL = 5 * 60 * 1000;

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

  const noZoneRides = activities.filter(a => (a.moving_time || 0) > 0 && (!a.icu_zone_times || a.icu_zone_times.length === 0));
  if (noZoneRides.length > 0) {
    console.warn(`[DIAG] ${noZoneRides.length} rides in ${year} have moving_time > 0 but empty icu_zone_times:`);
    for (const r of noZoneRides.slice(0, 20)) {
      console.warn(`  [DIAG]   "${r.name}" (${r.type}) ${r.start_date_local} moving_time=${r.moving_time}s has_power=${r.icu_average_watts != null} type=${r.type}`);
    }
    if (noZoneRides.length > 20) console.warn(`  [DIAG]   ... and ${noZoneRides.length - 20} more`);
  }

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

    if (forceRefresh) {
      const { invalidateCache } = await import('@/lib/dashboard-cache');
      await invalidateCache();
    }

    let monthlySummaries = await getCachedMonthlySummaries();
    let currentMonthCache = await getCachedCurrentMonth();

    const startYear = new Date(startDate + 'T00:00:00').getFullYear();
    const endYear = new Date(endDate + 'T00:00:00').getFullYear();

    const needsFullRefresh = !monthlySummaries ||
      (now - monthlySummaries.fetchedAt) >= 60 * 60 * 1000;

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
        newest: getToday(),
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
          await import('@/lib/dashboard-cache').then(m => m.setCachedMonthlySummaries(monthlySummaries!));
        }
      }
    }

    if (!currentMonthCache) {
      const currentMonth = getCurrentMonth();
      const activities = await fetchActivitiesForMonth(client, currentMonth);
      const latestRide = activities.reduce((latest: Activity | null, a) => {
        if (!latest) return a;
        if (!latest.start_date_local) return a;
        if (!a.start_date_local) return latest;
        return a.start_date_local > latest.start_date_local ? a : latest;
      }, null as Activity | null);
      currentMonthCache = {
        activities,
        latestActivityId: latestRide?.id ?? '',
        month: currentMonth,
        fetchedAt: now,
      };
      await setCachedCurrentMonth(currentMonthCache);
    }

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

    const addMonthStats = (monthStr: string, filter: RideFilter, start: string, end: string) => {
      const [year, mon] = monthStr.split('-').map(Number);
      const monthIndex = mon - 1;
      const yearStr = year.toString();
      let summary: MonthlySummary | null = null;

      if (monthlySummaries?.byYear[yearStr]?.[monthIndex]) {
        summary = monthlySummaries.byYear[yearStr][monthIndex];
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
      addMonthStats(monthStr, rideFilter, startDate, endDate);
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

    for (const m of monthsData) {
      const totalZoneSecs = m.combinedZoneTime.reduce((s: number, t: number) => s + (t || 0), 0);
      const ratio = m.movingTime > 0 ? Math.round(totalZoneSecs / m.movingTime * 100) : 0;
      console.log(`[DIAG] ${m.month}: zoneTime=${Math.round(totalZoneSecs / 60)}min movingTime=${Math.round(m.movingTime / 60)}min coverage=${ratio}% activities=${m.activityCount}`);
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