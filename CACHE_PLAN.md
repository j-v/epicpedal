# Cache Plan: Activity Data Fetching & Caching Optimization

## Problem Statement

Every page visit triggers **6 upstream API calls** to Intervals.icu with zero caching. This causes:

1. Slow page loads (6 sequential/parallel HTTP calls every time)
2. Risk of hitting Intervals.icu rate limits
3. Massive over-fetching of wellness data (all entries since 2020, reduced to one)
4. No refresh mechanism other than full page reload
5. Sequential `latestActivity` call that could run in parallel
6. 6 separate `IntervalsClient` instances per request (no connection reuse)

## Goals

- Reduce API calls from 6-per-visit to 0-2 per visit
- Cache data intelligently using Vercel KV (persists across serverless instances)
- Only do a full refresh when new activity data is detected
- Fix wellness over-fetching (replace 2020-to-present with single-day fetch)
- Consolidate 4 period-specific activity calls into 1 YTD call + in-memory filtering
- Add client-side refresh capability

## Architecture Decision: Vercel KV

Vercel KV (Upstash Redis under the hood) was chosen because:

- Persists across serverless function instances (unlike in-memory module cache)
- HTTP-based, designed for serverless (no persistent connections)
- Built into Vercel, zero additional infra setup
- Free tier: 3,000 requests/day, 256 MB (sufficient for personal dashboard)
- Fast enough for edge caching (~50ms read latency)

In development, when KV env vars are missing, fall back to in-memory `Map` cache.

## Data Flow After Implementation

```
Request → GET /api/dashboard
  │
  ├─ ?refresh=true → Skip cache, do full refresh (2 calls), store in KV, return
  │
  ├─ Check Vercel KV for cached data
  │   │
  │   ├─ Cache miss (cold start / empty KV)
  │   │   → Full refresh (2 calls, parallel): YTD activities + today's wellness
  │   │   → Store in KV
  │   │   → Recompute period stats, return
  │   │
  │   ├─ Cache hit, activities fresh (<5 min old)
  │   │   → Check if wellness stale (>1 hour old)
  │   │     ├─ Wellness fresh → Recompute from cached data (0 API calls)
  │   │     └─ Wellness stale → Fetch today's wellness (1 call), update KV, recompute
  │   │
  │   ├─ Cache hit, activities 5min-1hr old
  │   │   → Fetch latest activity (1 call, limit:1) to check freshness
  │   │     ├─ Same latest ID → Update activities timestamp in KV, recompute (0 more calls)
  │   │     └─ Different latest ID → Full refresh (2 calls), update KV, recompute
  │   │   → Also check wellness staleness independently
  │   │
  │   └─ Cache hit, activities >1hr old
  │       → Full refresh (2 calls), store in KV, recompute
```

### API Call Comparison

| Scenario | Before | After |
|----------|--------|-------|
| First visit / cold cache | 6 | 2 |
| Return within 5 min | 6 | 0 |
| Return after 5 min, no new ride | 6 | 1 |
| Return after 5 min, new ride detected | 6 | 3 (1 check + 2 refresh) |
| Return after 1 hr, no new ride | 6 | 1-2 |
| Manual refresh (?refresh=true) | 6 | 2 |

## Implementation Steps

### Step 1: Install `@vercel/kv`

```bash
npm install @vercel/kv
```

### Step 2: Create `src/lib/dashboard-cache.ts`

**New file.** Vercel KV cache layer with in-memory fallback for development.

KV keys:
- `dashboard:activities` — stores `{ activities: Activity[], latestActivityId: string, ytdStartDate: string, fetchedAt: number }`
- `dashboard:wellness` — stores `{ ctl: number | null, atl: number | null, tsb: number | null, fetchedAt: number }`

TTL: Use Vercel KV's `set` with `ex` (expire) option:
- Activities key: 1 hour TTL (actual freshness is checked by timestamp, TTL is just a safety net)
- Wellness key: 6 hour TTL (wellness staleness is checked by timestamp, TTL is safety net)

The module should:
1. Import `kv` from `@vercel/kv`
2. On module load, check if KV env vars are present. If not, create an in-memory `Map` fallback.
3. Expose async functions:
   - `getCachedActivities(): Promise<ActivitiesCache | null>` — get from KV or in-memory
   - `setCachedActivities(data: ActivitiesCache): Promise<void>` — store in KV or in-memory
   - `getCachedWellness(): Promise<WellnessCache | null>`
   - `setCachedWellness(data: WellnessCache): Promise<void>`
   - `invalidateCache(): Promise<void>` — delete both keys from KV or in-memory

Interface types:
```typescript
interface ActivitiesCache {
  activities: Activity[];       // raw YTD activity data
  latestActivityId: string;     // most recent ride's ID
  ytdStartDate: string;         // e.g. "2026-01-01"
  fetchedAt: number;            // Date.now() timestamp
}

interface WellnessCache {
  ctl: number | null;
  atl: number | null;
  tsb: number | null;
  fetchedAt: number;
}
```

In-memory fallback implementation:
```typescript
// If KV_REST_API_URL is not set, use a Map
const useKV = !!process.env.KV_REST_API_URL;

const memoryCache = new Map<string, any>();

async function get(key: string) {
  if (useKV) {
    return await kv.get(key);
  }
  return memoryCache.get(key) ?? null;
}

async function set(key: string, value: any, opts?: { ex?: number }) {
  if (useKV) {
    await kv.set(key, value, opts);
  } else {
    memoryCache.set(key, value);
  }
}

async function del(key: string) {
  if (useKV) {
    await kv.del(key);
  } else {
    memoryCache.delete(key);
  }
}
```

Note: The `ex` (expire) option on `kv.set` sets a TTL in seconds. For the in-memory fallback, we don't need to implement TTL since development usage doesn't require it — the timestamp-based staleness checks handle that.

### Step 3: Create `src/lib/activity-stats.ts`

**New file.** Extract pure computation functions from `route.ts`.

Move these functions here:
- `isRide(activity: Activity): boolean` — unchanged
- `calculateZoneTime(activity: Activity): number[]` — unchanged
- `calculateHRZoneTime(activity: Activity): number[]` — unchanged
- `getDateRange(period: string): { oldest: string; newest: string }` — **with fix**: change `day` case to use `newest: today` instead of `newest: tomorrowStr`

New function:
```typescript
function computeStatsForPeriod(
  activities: Activity[],
  period: string
): PeriodStats
```

This function:
1. Calls `getDateRange(period)` to get the date range
2. Filters `activities` array to only those with `start_date_local` within the range
3. Filters to only rides using `isRide()`
4. Aggregates distance, elevation, training load, moving time, zone times (same logic as current `getStatsForPeriod`)
5. Returns a `PeriodStats` object

The `start_date_local` field on activities is a string like `"2026-04-13T08:30:00"`. When filtering, compare just the date portion (`activity.start_date_local?.slice(0, 10)`) against the `oldest` and `newest` dates. Use inclusive range: `oldest <= date <= newest`.

Also add a helper:
```typescript
function getLatestRideActivity(activities: Activity[]): Activity | null
```

This finds the most recent ride activity from the YTD activities list by sorting by `start_date_local` descending and taking the first ride. This replaces the separate `listActivities({limit: 1})` API call.

Interface:
```typescript
interface PeriodStats {
  period: string;
  distance: number;
  elevation: number;
  load: number;
  movingTime: number;
  activityCount: number;
  zoneTime: number[];
  hrZoneTime: number[];
}
```

### Step 4: Rewrite `src/app/api/dashboard/route.ts`

**Major rewrite.** This is the core change.

#### 4a: New imports

```typescript
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/intervals';
import { getCachedActivities, setCachedActivities, getCachedWellness, setCachedWellness, invalidateCache } from '@/lib/dashboard-cache';
import { computeStatsForPeriod, getLatestRideActivity, isRide } from '@/lib/activity-stats';
import type { Activity } from 'intervals-icu';
```

Remove the old helper functions (moved to `activity-stats.ts`): `getDateRange`, `isRide`, `calculateZoneTime`, `calculateHRZoneTime`, `getStatsForPeriod`.

#### 4b: Constants

```typescript
const ACTIVITIES_FRESH_TTL = 5 * 60 * 1000;    // 5 minutes in ms
const ACTIVITIES_STALE_TTL = 60 * 60 * 1000;    // 1 hour in ms
const WELLNESS_STALE_TTL = 60 * 60 * 1000;       // 1 hour in ms
```

#### 4c: Helper: Fetch today's wellness

```typescript
async function fetchTodayWellness(client: ReturnType<typeof createClient>) {
  const today = getDateRange('day').oldest; // "YYYY-MM-DD"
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
    // getWellnessByDate might fail or not exist for today yet
  }

  // Fallback: fetch last 7 days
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

  // Take the most recent entry (sorted by date, last entry is most recent)
  const latest = wellnessEntries[wellnessEntries.length - 1];
  return {
    ctl: latest.ctl ? Math.round(latest.ctl * 10) / 10 : null,
    atl: latest.atl ? Math.round(latest.atl * 10) / 10 : null,
    tsb: (latest.ctl != null && latest.atl != null)
      ? Math.round((latest.ctl - latest.atl) * 10) / 10
      : null,
  };
}
```

Important note about the fallback: the `listWellness` result is likely sorted by date ascending, so the last entry is the most recent. The current code uses a `reduce` over `updated` timestamps which is fragile (could pick a recently-edited old entry). Taking the last entry by date is more correct.

#### 4d: Helper: Fetch YTD activities

```typescript
async function fetchYTDActivities(client: ReturnType<typeof createClient>) {
  const { oldest, newest } = getDateRange('year');
  const activitiesResult = await client.activities.listActivities({
    oldest,
    newest,
    limit: 300,
    fields: ['icu_zone_times', 'icu_hr_zone_times', 'icu_distance', 'distance', 'total_elevation_gain', 'icu_training_load', 'moving_time', 'type', 'start_date_local'],
  });
  return (activitiesResult ?? []).filter(isRide);
}
```

Note: We're increasing the limit from 100 to 300 for YTD. For very active riders with >300 rides per year, the stats would be incomplete. This is an acceptable tradeoff — the alternative is pagination which adds significant complexity. Also note we're adding `start_date_local` to the fields list since `computeStatsForPeriod` needs it for date-based filtering.

#### 4e: The GET handler

```typescript
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const forceRefresh = searchParams.get('refresh') === 'true';

    const now = Date.now();
    const client = createClient(); // Single instance per request

    // If refresh requested, invalidate cache
    if (forceRefresh) {
      await invalidateCache();
    }

    // Check cache
    const cachedActivities = await getCachedActivities();
    const cachedWellness = await getCachedWellness();

    let activities: Activity[];
    let wellnessData: { ctl: number | null; atl: number | null; tsb: number | null };
    let activitiesFetchedAt: number;

    const activitiesFresh = cachedActivities && (now - cachedActivities.fetchedAt) < ACTIVITIES_FRESH_TTL;
    const activitiesStale = cachedActivities && (now - cachedActivities.fetchedAt) < ACTIVITIES_STALE_TTL;
    const yearStart = getDateRange('year').oldest;
    const cacheValidYear = cachedActivities?.ytdStartDate === yearStart;

    if (forceRefresh || !cachedActivities || !activitiesStale || !cacheValidYear) {
      // Full refresh needed
      const [fetchedActivities, fetchedWellness] = await Promise.all([
        fetchYTDActivities(client),
        fetchTodayWellness(client),
      ]);

      activities = fetchedActivities;
      wellnessData = fetchedWellness;
      activitiesFetchedAt = now;

      // Cache results
      const latestRide = getLatestRideActivity(activities);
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
      // Activities are fresh (<5 min), just use cache
      activities = cachedActivities.activities;

      // Check if wellness needs refresh
      if (!cachedWellness || (now - cachedWellness.fetchedAt) >= WELLNESS_STALE_TTL) {
        wellnessData = await fetchTodayWellness(client);
        await setCachedWellness({ ...wellnessData, fetchedAt: now });
      } else {
        wellnessData = cachedWellness;
      }

    } else {
      // Activities are stale (5min-1hr), check if latest activity changed
      const { newest } = getDateRange('day');
      const recentActivityResult = await client.activities.listActivities({
        oldest: '2020-01-01',
        newest,
        limit: 1,
      });
      const latestActivity = recentActivityResult?.find(isRide) ?? null;
      const latestId = latestActivity?.id ?? '';

      if (latestId === cachedActivities.latestActivityId) {
        // No new activity, update timestamp
        activities = cachedActivities.activities;
        await setCachedActivities({
          ...cachedActivities,
          fetchedAt: now,
        });
      } else {
        // New activity detected, full refresh
        activities = await fetchYTDActivities(client);
        const newLatestRide = getLatestRideActivity(activities);
        await setCachedActivities({
          activities,
          latestActivityId: newLatestRide?.id ?? '',
          ytdStartDate: yearStart,
          fetchedAt: now,
        });
      }

      // Check wellness staleness
      if (!cachedWellness || (now - cachedWellness.fetchedAt) >= WELLNESS_STALE_TTL) {
        wellnessData = await fetchTodayWellness(client);
        await setCachedWellness({ ...wellnessData, fetchedAt: now });
      } else {
        wellnessData = cachedWellness;
      }
    }

    // Compute period stats from activities
    const dayStats = computeStatsForPeriod(activities, 'day');
    const weekStats = computeStatsForPeriod(activities, 'week');
    const monthStats = computeStatsForPeriod(activities, 'month');
    const yearStats = computeStatsForPeriod(activities, 'year');
    const latestRide = getLatestRideActivity(activities);

    const responseBody = {
      day: { ...dayStats, ...wellnessData },
      week: { ...weekStats, ...wellnessData },
      month: { ...monthStats, ...wellnessData },
      year: { ...yearStats, ...wellnessData },
      latestActivity: latestRide ? {
        id: latestRide.id,
        name: latestRide.name,
        date: latestRide.start_date_local,
        distance: (latestRide.icu_distance ?? latestRide.distance ?? 0) / 1000,
        movingTime: latestRide.moving_time,
        elevation: latestRide.total_elevation_gain,
        load: latestRide.icu_training_load,
        type: latestRide.type,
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
```

#### 4f: Important notes on the implementation

1. **Year boundary handling**: When the year changes, `ytdStartDate` will differ from the cached value (`2025-01-01` vs `2026-01-01`). This automatically triggers a full refresh since `cacheValidYear` will be `false`. Old cached data from the previous year won't be used for the new year's stats.

2. **The `fields` parameter** in `listActivities` must include `start_date_local` since `computeStatsForPeriod` needs it for date filtering. Check that the `intervals-icu` library supports requesting this field. If not, you may need to remove the `fields` parameter entirely to get the full activity objects, or find the correct field name. The field name might be `start_date_local` or `startdate_local` or similar — verify against the library's type definitions.

3. **Activity type**: The cached activities store full `Activity` objects. Verify that Vercel KV can handle serializing/deserializing these correctly (JSON serialization). The `Activity` type from `intervals-icu` should be a plain object, but if there are any methods or non-serializable properties, we may need to pick specific fields. Test this.

4. **The wellness fallback** (`listWellness` with 7-day range) uses `newest: tomorrowStr` (from `getDateRange('day').newest`). This is intentional — wellness entries for "today" might not exist yet if the user hasn't synced, so looking a day ahead ensures we catch today's entry if it exists.

### Step 5: Update `src/app/page.tsx`

Changes:
1. Remove `cache: 'no-store'` from the fetch call (line 96)
2. Add a refresh button in the header

The fetch becomes:
```typescript
const res = await fetch('/api/dashboard', {
  signal: controller.signal,
});
```

Add a refresh function:
```typescript
const [refreshing, setRefreshing] = useState(false);

async function handleRefresh() {
  setRefreshing(true);
  try {
    const res = await fetch('/api/dashboard?refresh=true');
    if (res.ok) {
      const json = await res.json();
      setData(json);
      setError(null);
    }
  } catch (err) {
    // Silently fail refresh — data stays as-is
  } finally {
    setRefreshing(false);
  }
}
```

Add a refresh button in the header, next to the settings button. It should use a refresh/spinner icon, be disabled while loading or refreshing, and call `handleRefresh()` on click.

### Step 6: Update `.env.example`

Add these lines:
```
# Vercel KV (auto-configured on Vercel, optional for local dev)
# KV_REST_API_URL=
# KV_REST_API_TOKEN=
```

### Step 7: Create Vercel KV store

After deploying, run:
```bash
vercel env pull  # pulls KV env vars to .env.local
```

Or manually create a KV store in the Vercel dashboard and link it to the project. The `@vercel/kv` package will auto-detect the env vars.

## File Summary

| File | Action | Description |
|------|--------|-------------|
| `package.json` | Modify | Add `@vercel/kv` dependency |
| `src/lib/dashboard-cache.ts` | **Create** | KV cache layer with in-memory fallback |
| `src/lib/activity-stats.ts` | **Create** | Pure computation: `computeStatsForPeriod`, `getLatestRideActivity`, `isRide`, zone helpers, `getDateRange` |
| `src/app/api/dashboard/route.ts` | **Rewrite** | Conditional caching, YTD fetch, wellness fix, refresh param, Cache-Control header |
| `src/app/page.tsx` | **Modify** | Remove `no-store`, add refresh button + state |
| `.env.example` | **Modify** | Add KV env vars |

## Behavior Guarantees

1. **First visit / cold cache**: 2 parallel API calls (YTD activities + today's wellness), data cached in KV
2. **Return within 5 minutes**: 0 API calls, data served from KV, period stats recomputed from cached activities
3. **Return after 5 min (no new ride)**: 1 API call (latest activity check), cache timestamp updated
4. **Return after 5 min (new ride)**: 3 API calls (1 activity check + 2 full refresh, or just 2 if check detects change immediately)
5. **Wellness refreshes independently**: If activities are fresh but wellness is >1hr old, only wellness is re-fetched (1 call)
6. **Year boundary**: New year triggers full refresh because `ytdStartDate` changes
7. **Manual refresh**: `?refresh=true` always bypasses cache and does a full 2-call refresh
8. **Dev environment**: Falls back to in-memory Map when KV env vars aren't set

## Out of Scope (Future Improvements)

- SWR or React Query for client-side stale-while-revalidate
- Loading skeletons instead of "Loading..." text
- Partial error handling (show wellness even if activities fail, and vice versa)
- Upstash Redis as alternative to Vercel KV
- Pagination support for >300 activities per year