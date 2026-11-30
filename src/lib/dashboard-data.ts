import 'server-only';

import { createClient } from './intervals';
import {
  getCachedYear,
  setCachedYear,
  getCachedCurrentMonth,
  setCachedCurrentMonth,
  getCachedPartialMonth,
  setCachedPartialMonth,
  getCachedWellness,
  setCachedWellness,
  invalidateCache,
  type CurrentMonthCache,
} from './dashboard-cache';
import {
  summarizeMonth,
  getLatestRideActivity,
  isRide,
  type MonthlySummary,
} from './activity-stats';
import type { Activity } from 'intervals-icu';
import type { SyncEvent } from './sync-types';
import {
  timedUpstream,
  cacheEvent,
  NULL_COLLECTOR,
  errorNote,
  type SyncCollector,
} from './sync-diagnostics';

// How stale the current-month cache may get before we probe upstream
// (1 lightweight call) for a newer activity.
const CURRENT_MONTH_FRESH_TTL = 5 * 60 * 1000;

export const WELLNESS_STALE_TTL = 60 * 60 * 1000;

const ACTIVITY_FIELDS = [
  'id', 'name', 'icu_zone_times', 'icu_hr_zone_times', 'icu_distance', 'distance',
  'total_elevation_gain', 'icu_training_load', 'moving_time', 'elapsed_time',
  'type', 'start_date_local', 'calories', 'icu_average_watts', 'icu_weighted_avg_watts',
  'device_name', // Garmin attribution (isGarminActivity) needs this field
];

function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getToday(): string {
  return formatDate(new Date());
}

export function getCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export async function fetchTodayWellness(
  client: ReturnType<typeof createClient>,
  collector: SyncCollector = NULL_COLLECTOR
) {
  const today = getToday();
  try {
    const wellness = await timedUpstream(
      collector,
      'wellness today',
      () => client.wellness.getWellnessByDate(today)
    );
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

  const wellnessEntries = await timedUpstream(
    collector,
    'wellness 7-day list',
    () => client.wellness.listWellness({ oldest: oldestStr, newest: today })
  );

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

/**
 * Current-day wellness (CTL/ATL/TSB), served from cache unless older than
 * WELLNESS_STALE_TTL. Always reflects the current day regardless of any
 * selected date range.
 */
export async function getCurrentWellness(
  client: ReturnType<typeof createClient>,
  collector: SyncCollector = NULL_COLLECTOR
): Promise<{ ctl: number | null; atl: number | null; tsb: number | null }> {
  const now = Date.now();
  const cached = await getCachedWellness();
  if (cached && (now - cached.fetchedAt) < WELLNESS_STALE_TTL) {
    collector.push(cacheEvent('wellness', now - cached.fetchedAt));
    return { ctl: cached.ctl, atl: cached.atl, tsb: cached.tsb };
  }
  const wellness = await fetchTodayWellness(client, collector);
  await setCachedWellness({ ...wellness, fetchedAt: now });
  return wellness;
}

// Returns the fetch's event instead of pushing it: ensureFreshCache
// pushes year events in deterministic order once the parallel loads
// settle. A failure is pushed immediately — the ordered push never comes.
async function fetchAndSummarizeYear(
  client: ReturnType<typeof createClient>,
  year: number,
  collector: SyncCollector = NULL_COLLECTOR
): Promise<{ summaries: MonthlySummary[]; event: SyncEvent }> {
  const start = Date.now();
  try {
    const result = await client.activities.listActivities({
      oldest: `${year}-01-01`,
      newest: `${year}-12-31`,
      limit: 300,
      fields: ACTIVITY_FIELDS,
    });
    const ms = Date.now() - start;
    collector.noteUpstream(ms);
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
    return {
      summaries,
      event: { label: `year ${year}`, source: 'upstream', ms, count: activities.length },
    };
  } catch (error) {
    const ms = Date.now() - start;
    collector.noteUpstream(ms);
    collector.push({
      label: `year ${year}`,
      source: 'upstream',
      ok: false,
      ms,
      note: errorNote(error),
    });
    throw error;
  }
}

export async function fetchActivitiesForMonth(
  client: ReturnType<typeof createClient>,
  month: string,
  collector: SyncCollector = NULL_COLLECTOR
): Promise<Activity[]> {
  const [year, mon] = month.split('-').map(Number);
  const nextMonth = mon === 12
    ? `${year + 1}-01`
    : `${year}-${String(mon + 1).padStart(2, '0')}`;
  const result = await timedUpstream(
    collector,
    `month ${month}`,
    () => client.activities.listActivities({
      oldest: `${month}-01`,
      newest: `${nextMonth}-01`,
      limit: 300,
      fields: ACTIVITY_FIELDS,
    }),
    (r) => (r ?? []).filter(isRide).length
  );
  return (result ?? []).filter(isRide);
}

/**
 * Raw activities for a partial month at the edge of a range: the current
 * month's cache, or the partial-month cache (fetched and stored on first
 * request, 24h TTL).
 */
export async function getActivitiesForPartialMonth(
  client: ReturnType<typeof createClient>,
  month: string,
  currentMonthCache: CurrentMonthCache,
  collector: SyncCollector = NULL_COLLECTOR,
  /** What the read is for — surfaces in the sync log, e.g. "range edge". */
  purpose?: string
): Promise<Activity[]> {
  if (month === getCurrentMonth()) {
    collector.push(cacheEvent(`month ${month}`, Date.now() - currentMonthCache.fetchedAt, purpose));
    return currentMonthCache.activities;
  }
  let partialCache = await getCachedPartialMonth(month);
  if (!partialCache) {
    const activities = await fetchActivitiesForMonth(client, month, collector);
    partialCache = { activities, month, fetchedAt: Date.now() };
    await setCachedPartialMonth(month, partialCache);
    return partialCache.activities;
  }
  collector.push(cacheEvent(`month ${month}`, Date.now() - partialCache.fetchedAt, purpose));
  return partialCache.activities;
}

/**
 * Current-month raw activities, kept fresh: fetched if missing, probed for
 * newer activities when older than CURRENT_MONTH_FRESH_TTL. When byYear is
 * provided (range requests), the current month's summary is updated in it
 * too; standalone calls update only the per-year cache key.
 */
export async function ensureCurrentMonth(
  client: ReturnType<typeof createClient>,
  byYear?: Record<string, MonthlySummary[]>,
  collector: SyncCollector = NULL_COLLECTOR
): Promise<CurrentMonthCache> {
  const now = Date.now();
  let currentMonthCache = await getCachedCurrentMonth();

  if (currentMonthCache && (now - currentMonthCache.fetchedAt) >= CURRENT_MONTH_FRESH_TTL) {
    // Current-month cache is stale: probe upstream for a newer activity.
    collector.push(cacheEvent(`month ${currentMonthCache.month}`, now - currentMonthCache.fetchedAt, 'stale'));
    const recentActivityResult = await timedUpstream(
      collector,
      'new-activity probe',
      () => client.activities.listActivities({
        oldest: '2020-01-01',
        newest: getToday(),
        limit: 1,
      })
    );
    const latestActivity = recentActivityResult?.find(isRide);
    const latestId = latestActivity?.id ?? '';

    if (latestId !== currentMonthCache.latestActivityId) {
      collector.push({
        label: 'new-activity probe',
        source: 'probe',
        note: latestId ? `new ride ${latestId} → month refetch` : 'no ride upstream → month refetch',
      });
      // New activity found: refetch the current month and refresh its summary.
      const currentMonth = getCurrentMonth();
      const activities = await fetchActivitiesForMonth(client, currentMonth, collector);
      currentMonthCache = {
        activities,
        latestActivityId: latestId,
        month: currentMonth,
        fetchedAt: now,
      };
      await setCachedCurrentMonth(currentMonthCache);

      const monthSummary = summarizeMonth(activities, currentMonth);
      const yearStr = String(new Date().getFullYear());
      // The current year may lie outside the loaded range; fetch it if so.
      const yearSummaries = byYear?.[yearStr] ?? await getCachedYear(yearStr);
      if (yearSummaries) {
        // Concurrent writers here write equivalent data — benign for single-user.
        const monthIndex = new Date().getMonth();
        const updatedYear = [...yearSummaries];
        updatedYear[monthIndex] = monthSummary;
        if (byYear) byYear[yearStr] = updatedYear;
        await setCachedYear(yearStr, updatedYear);
      }
    } else {
      collector.push({ label: 'new-activity probe', source: 'probe', note: 'no new ride' });
    }
  } else if (currentMonthCache) {
    collector.push(cacheEvent(`month ${currentMonthCache.month}`, now - currentMonthCache.fetchedAt, 'fresh'));
  }

  if (!currentMonthCache) {
    const currentMonth = getCurrentMonth();
    const activities = await fetchActivitiesForMonth(client, currentMonth, collector);
    const latestRide = getLatestRideActivity(activities);
    currentMonthCache = {
      activities,
      latestActivityId: latestRide?.id ?? '',
      month: currentMonth,
      fetchedAt: now,
    };
    await setCachedCurrentMonth(currentMonthCache);
  }

  return currentMonthCache;
}

/**
 * Loads the cache for a date range and brings it up to date:
 * - forceRefresh wipes the cache first.
 * - Any year in the range that isn't cached (or whose 24h TTL expired) is
 *   fetched and summarized — years load and fetch in parallel.
 * - The current month is kept fresh via ensureCurrentMonth.
 *
 * There is deliberately no time-based "full refresh" of yearly summaries:
 * new activities are event-detected via the probe, and edits/backfills of
 * old activities are covered by the yearly keys' 24h TTL, or the manual
 * refresh button for immediate effect.
 */
export async function ensureFreshCache(
  client: ReturnType<typeof createClient>,
  startDate: string,
  endDate: string,
  forceRefresh: boolean,
  collector: SyncCollector = NULL_COLLECTOR
): Promise<{
  byYear: Record<string, MonthlySummary[]>;
  currentMonthCache: CurrentMonthCache;
}> {
  if (forceRefresh) {
    collector.push({ label: 'cache', source: 'invalidate', note: 'manual refresh' });
    await invalidateCache();
  }

  const startYear = new Date(startDate + 'T00:00:00').getFullYear();
  const endYear = new Date(endDate + 'T00:00:00').getFullYear();

  const years: number[] = [];
  for (let year = startYear; year <= endYear; year++) years.push(year);

  // Load each year in parallel: cache hit, otherwise fetch + store. Events
  // are returned, not pushed, so the log keeps deterministic year order
  // even though the loads run in parallel.
  const perYear = await Promise.all(years.map(async (year) => {
    const yearStr = String(year);
    const cachedSummaries = await getCachedYear(yearStr);
    if (cachedSummaries) {
      return { yearStr, summaries: cachedSummaries, event: cacheEvent(`year ${yearStr}`, undefined, 'ttl 24h') };
    }
    const { summaries, event } = await fetchAndSummarizeYear(client, year, collector);
    await setCachedYear(yearStr, summaries);
    return { yearStr, summaries, event };
  }));

  const byYear: Record<string, MonthlySummary[]> = {};
  for (const { yearStr, summaries, event } of perYear) {
    byYear[yearStr] = summaries;
    collector.push(event);
  }

  const currentMonthCache = await ensureCurrentMonth(client, byYear, collector);

  return { byYear, currentMonthCache };
}
