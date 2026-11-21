# Date Range Selection: Implementation Plan

## Overview

Add arbitrary date range selection across all dashboard sections (training stats, trends, wellness). Replace fixed time-period tabs with a shared date range selector. Change the caching strategy from raw-activity arrays to pre-aggregated monthly summaries plus current-month activities for exact partial-month computation.

## Architecture Summary

- **One shared date range** controls training stats, trends, and wellness
- **Monthly summaries cache** (`byYear` dict): Pre-aggregated per-month stats keyed by year — ~100-150 bytes per month, ~1.2-1.8 KB per year
- **Current month activities cache**: Raw activities for the current (incomplete) month only, for partial-month computation and latest-ride detection
- **Historical partial months**: Refetch that specific month's raw activities on-demand, compute exact stats, cache for 24 hr
- **Lazy per-year fetching**: Only fetch years the user actually selects, never all at once
- **Incremental updates**: When a new activity is detected, only refetch/recompute the affected month (not the whole year)
- **Wellness**: Only shown when the selected date range includes today
- **Trends**: Still monthly aggregation, but number of months and start/end are controlled by the date range

---

## Step 1: Define New Types and Update `src/lib/activity-stats.ts`

### 1a: Add `MonthlySummary` type

```typescript
export interface MonthlySummaryBase {
  distance: number;       // km
  elevation: number;      // meters
  load: number;            // TSS
  movingTime: number;      // seconds
  calories: number;
  avgPower: number | null;
  activityCount: number;
  zoneTime: number[];      // 5 power zone seconds
  hrZoneTime: number[];    // 5 HR zone seconds
}

export interface MonthlySummary extends MonthlySummaryBase {
  month: string;            // "2026-04"
  byType: {
    indoor: MonthlySummaryBase;
    outdoor: MonthlySummaryBase;
  };
}
```

### 1b: Add `summarizeMonth` function

```typescript
export function summarizeMonth(
  activities: Activity[],
  month: string,            // "2026-04"
  rideFilter: RideFilter = 'all'
): MonthlySummary
```

This function:
1. Filters activities to those with `start_date_local` in the given month
2. Filters by ride type
3. Applies the rideFilter (uses indoor/outdoor breakdowns for efficient per-filter computation)
4. Returns a `MonthlySummary` with `byType` breakdowns

**Important**: Always compute both `indoor` and `outdoor` breakdowns regardless of the requested filter — this allows switching filters without refetching. The top-level stats should match the requested filter.

### 1c: Update `computeStatsForPeriod` to accept date range

Change signature from:
```typescript
computeStatsForPeriod(activities: Activity[], period: string, rideFilter: RideFilter)
```
To:
```typescript
computeStatsForPeriod(activities: Activity[], startDate: string, endDate: string, rideFilter: RideFilter)
```

Keep `getDateRange(period: string)` as-is for generating start/end dates from presets. The function should filter activities by `startDate <= activity.start_date_local?.slice(0,10) <= endDate` instead of using the `period` string.

### 1d: Add `combineMonthlyStats` function

```typescript
export function combineMonthlyStats(
  summaries: MonthlySummary[],
  rideFilter: RideFilter
): PeriodStats
```

This function sums up the `MonthlySummary` entries for the given filter:
- When `rideFilter === 'all'`: uses the top-level aggregated stats
- When `rideFilter === 'indoor'`: uses `byType.indoor` values
- When `rideFilter === 'outdoor'`: uses `byType.outdoor` values

### 1e: Add helper to determine which months are partial vs complete

```typescript
export function getMonthBreakdown(
  startDate: string,   // "2026-01-15"
  endDate: string      // "2026-04-22"
): {
  firstPartial: string | null;   // "2026-01" if start doesn't fall on the 1st
  completeMonths: string[];      // ["2026-02", "2026-03"]
  lastPartial: string | null;   // "2026-04" if end doesn't fall on month end
}
```

If startDate is the 1st of its month, firstPartial is null (it's a complete month). If endDate is the last day of its month, lastPartial is null.

---

## Step 2: Update Cache Layer `src/lib/dashboard-cache.ts`

### 2a: Replace cache structures

**Remove**:
- `ActivitiesCache` (the YTD raw activities cache)
- The `MONTHLY_KEY_PREFIX` + related monthly cache functions (the old per-month cache)

**Keep** (unchanged):
- `WellnessCache` and its get/set functions

**Add**:

```typescript
export interface MonthlySummariesCache {
  byYear: Record<string, MonthlySummary[]>;  // e.g. { "2024": [Jan...Dec], "2025": [Jan...Dec] }
  latestActivityId: string;                   // for stale detection
  fetchedAt: number;                          // overall cache timestamp
}

export interface CurrentMonthCache {
  activities: Activity[];  // raw activities for current partial month
  latestActivityId: string;
  month: string;          // "2026-04"
  fetchedAt: number;
}

export interface PartialMonthCache {
  activities: Activity[];
  month: string;
  fetchedAt: number;
}
```

**Important**: `byYear` stores 12 entries per year (one per month, some may be null/empty if no data). Months are stored in calendar order (Jan=index 0, Dec=index 11). Missing years (not yet fetched) are simply absent from the dict — this is how we track what's cached vs not.

### 2b: KV keys

| Key | Value | TTL |
|-----|-------|-----|
| `dashboard:monthly_summaries` | `MonthlySummariesCache` (`byYear` dict) | 21600 (6 hr safety net) |
| `dashboard:current_month` | `CurrentMonthCache` | 3600 (1 hr safety net) |
| `dashboard:wellness` | `WellnessCache` | 21600 (6 hr, unchanged) |
| `dashboard:partial_month:YYYY-MM` | `PartialMonthCache` | 86400 (24 hr) |

### 2c: Add get/set/del functions for each cache type

```typescript
export async function getCachedMonthlySummaries(): Promise<MonthlySummariesCache | null>
export async function setCachedMonthlySummaries(data: MonthlySummariesCache): Promise<void>
export async function updateCachedYear(year: string, summaries: MonthlySummary[]): Promise<void>
  // Updates only one year in the byYear dict — read-modify-write
export async function getCachedCurrentMonth(): Promise<CurrentMonthCache | null>
export async function setCachedCurrentMonth(data: CurrentMonthCache): Promise<void>
export async function getCachedPartialMonth(month: string): Promise<PartialMonthCache | null>
export async function setCachedPartialMonth(month: string, data: PartialMonthCache): Promise<void>
export async function invalidateCache(): Promise<void>  // delete all keys
```

`invalidateCache()` clears all keys including any `dashboard:partial_month:*` entries.

---

## Step 3: Install `react-day-picker`

```bash
npm install react-day-picker
```

This is the date picker library for the custom date range selector UI.

---

## Step 4: Create `src/components/DateRangeContext.tsx`

### 4a: Define types

```typescript
export type DatePreset = 
  | 'today' 
  | 'week' 
  | 'month' 
  | 'year' 
  | 'last7' 
  | 'last30' 
  | 'last90' 
  | 'last12m' 
  | 'allTime' 
  | 'custom';

export interface DateRange {
  startDate: string;   // YYYY-MM-DD
  endDate: string;      // YYYY-MM-DD
  preset: DatePreset;
}
```

### 4b: Preset date computation

```typescript
export function getDateRangeForPreset(preset: DatePreset): DateRange
```

Logic:
- `today`: start = end = today
- `week`: start = Monday of current week, end = today
- `month`: start = 1st of current month, end = today
- `year`: start = Jan 1 of current year, end = today
- `last7`: start = 7 days ago, end = today
- `last30`: start = 30 days ago, end = today
- `last90`: start = 90 days ago, end = today
- `last12m`: start = 12 months ago (same date), end = today
- `allTime`: start = "2020-01-01" (reasonable earliest for intervals.icu data), end = today
- `custom`: not computed here — set by user via date picker

All dates in YYYY-MM-DD format. Use the same date formatting logic as the existing `getDateRange` in `activity-stats.ts`.

### 4c: React Context

```typescript
interface DateRangeContextType {
  dateRange: DateRange;
  setPreset: (preset: DatePreset) => void;
  setCustomRange: (start: string, end: string) => void;
}
```

- Default: `{ preset: 'week', startDate: <this week's Monday>, endDate: <today> }`
- Persist to `localStorage` under key `bike-dashboard-date-range`
- On mount, read from localStorage. If stored preset is 'custom', validate dates are still valid; otherwise recalculate preset dates fresh (they're relative to "today")
- On preset change, recalculate dates and store
- On custom range, validate start <= end and end <= today, then store

### 4d: Provider

```typescript
export function DateRangeProvider({ children }: { children: ReactNode })
```

Wrap in `src/app/providers.tsx` alongside existing providers.

---

## Step 5: Create `src/components/DateRangeSelector.tsx`

### 5a: Layout

```
┌─────────────────────────────────────────────────────────┐
│ [Today] [This Week] [This Month] [YTD] [Last 7d] ...  │
│ [Last 30d] [Last 90d] [12 Months] [All Time] [Custom] │
└─────────────────────────────────────────────────────────┘
```
(Responsive: horizontal scroll on mobile)

When "Custom" is selected, show a date range picker below:

```
┌─────────────────────────────────────────────────────────┐
│  From: [📅 2026-01-15]     To: [📅 2026-04-22]        │
└─────────────────────────────────────────────────────────┘
```

The date picker uses `react-day-picker` with a popover/inline calendar for each date input.

### 5b: Behavior

- Read `dateRange` from `DateRangeContext`
- On preset click, call `setPreset(preset)`
- On custom range selection, call `setCustomRange(start, end)`
- Active preset chip gets visual highlight (same style as current `TimePeriodTabs`)
- Custom chip is highlighted when `preset === 'custom'`
- Date inputs are only shown when `preset === 'custom'` or when the custom button is clicked

### 5c: Styling

- Match existing dashboard style (slate color palette, rounded buttons)
- Preset chips: same pill-button style as the existing `TimePeriodTabs` and ride filter buttons
- Date inputs: use native date inputs as fallback; `react-day-picker` for calendar popup
- The component should be placed in `page.tsx` where `TimePeriodTabs` currently sits, but shared across sections

---

## Step 6: Rewrite `src/app/api/dashboard/route.ts`

### 6a: New query parameters

```
GET /api/dashboard?startDate=2026-01-15&endDate=2026-04-22&filter=all&refresh=true
```

- `startDate` (required): YYYY-MM-DD
- `endDate` (required): YYYY-MM-DD
- `filter`: all | indoor | outdoor (default: all)
- `refresh`: true to force cache refresh

### 6b: Response shape

```typescript
{
  stats: PeriodStats,
  wellness: { ctl, atl, tsb } | null,
  wellnessAvailable: boolean,
  latestActivity: Activity | null,
  periodLabel: string   // "Jan 15 – Apr 22, 2026"
}
```

### 6c: Logic flow

```
1. Parse startDate, endDate, filter, refresh from query params

2. Load monthly_summaries (byYear dict) from cache
3. Load current_month from cache
4. Check staleness:
   - Fresh (<5 min): use cache as-is
   - Stale (5min-1hr): check latestActivityId (1 API call, limit:1)
     ├─ Same ID → bump fetchedAt timestamp, use cache (0 more calls)
     └─ New activity detected → see step 5

5. On cache miss, stale, or new activity detected:
   a. Determine which years in [startDate, endDate] are NOT in byYear
   b. For each missing year, fetch that year's activities (1 API call per year)
      - Use fetchActivitiesForYear() — see 6d below
      - Generate 12 MonthlySummary entries via summarizeMonth()
      - Store in byYear under that year
   c. For current month staleness (new activity detected):
      - Fetch current month's raw activities (1 API call, limit: 50)
      - Recompute only that month's MonthlySummary
      - Update byYear["currentYear"][monthIndex]
      - Update current_month cache
   d. Write updated byYear dict back to cache

6. Determine which months in [startDate, endDate] are complete vs partial:
   - Use getMonthBreakdown(startDate, endDate)
   - For complete months: look up from byYear[year][monthIndex]
   - For partial months that ARE the current month:
     i. Check current_month cache
     ii. Compute exact stats via computeStatsForPeriod(current_month.activities, startDate, endDate, filter)
   - For partial months that are HISTORICAL:
     i. Check partial_month cache for that month
     ii. Cache miss → fetch that month's activities (1 API call), compute stats, cache for 24hr
     iii. Cache hit → use cached activities, compute stats

7. Combine complete-month summaries + partial-month stats into final PeriodStats using combineMonthlyStats()

8. Wellness: only fetch/include if endDate >= today

9. Get latest activity from current_month cache (extract latest ride from raw activities)
   - For the hero card, we need full activity details beyond what's in MonthlySummary

10. Return response
```

### 6d: Fetching strategy for yearly summaries

Lazy per-year fetching — only fetch years not yet in `byYear`:

```typescript
async function fetchAndSummarizeYear(
  client: ReturnType<typeof createClient>,
  year: number
): Promise<MonthlySummary[]> {
  const result = await client.activities.listActivities({
    oldest: `${year}-01-01`,
    newest: `${year}-12-31`,
    limit: 300,
    fields: ['id', 'name', 'icu_zone_times', 'icu_hr_zone_times', 'icu_distance', 'distance',
            'total_elevation_gain', 'icu_training_load', 'moving_time', 'elapsed_time',
            'type', 'start_date_local', 'calories', 'icu_average_watts', 'icu_weighted_avg_watts'],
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
```

Each yearly fetch is at most 300 activities — well within the limit for all but the most active riders. If a year returns exactly 300, it's a TODO: consider fetching the remainder with a second call using `oldest` set to the last activity's date.

### 6e: Fetching historical partial months

```typescript
async function fetchActivitiesForMonth(
  client: ReturnType<typeof createClient>,
  month: string  // "2025-06"
): Promise<Activity[]> {
  const [year, mon] = month.split('-').map(Number);
  const nextMonth = mon === 12 
    ? `${year + 1}-01` 
    : `${year}-${String(mon + 1).padStart(2, '0')}`;
  const result = await client.activities.listActivities({
    oldest: `${month}-01`,
    newest: `${nextMonth}-01`,
    limit: 300,
    fields: [/* same fields */],
  });
  return (result ?? []).filter(isRide);
}
```

Cache the raw activities under `dashboard:partial_month:${month}` with 24-hour TTL. Compute exact partial-month stats from these activities using `computeStatsForPeriod(activities, startDate, endDate, filter)`.

### 6f: Partial month — also need one-month-ahead

For the end date, if "2026-04-22" is in month "2026-04", we need all April activities to filter by date. The `computeStatsForPeriod` function handles the date filtering — we just need all activities for that month.

---

## Step 7: Rewrite `src/app/api/trends/route.ts`

### 7a: New query parameters

```
GET /api/trends?startDate=2025-04-22&endDate=2026-04-22&filter=all&refresh=true
```

### 7b: Logic

1. Parse `startDate`, `endDate`, `filter`, `refresh` from query params
2. Load `monthly_summaries` from the shared cache (same `byYear` dict as dashboard)
3. Check staleness (same fresh/stale/latestActivityId logic as dashboard)
4. Determine which years are needed for the date range
5. For any year not in `byYear`:
   - Fetch that year's activities via `fetchAndSummarizeYear()`
   - Add to `byYear`, write back to cache
6. For partial months at boundaries:
   - Current month: use `current_month` activities
   - Historical partial months: use `partial_month` cache or fetch
7. Aggregate monthly summaries from `byYear` for the requested `[startDate, endDate]`
   - Use `combineMonthlyStats()` for complete months
   - Merge in exact partial-month stats for boundary months
8. Return array of monthly stats, one entry per month in the range

### 7c: Response shape

```typescript
{
  months: {
    month: string;      // "Apr 2026"
    distance: number;
    elevation: number;
    load: number;
    movingTime: number;
    activityCount: number;
  }[]
}
```

### 7d: Remove the existing trends-specific cache

Delete `TRENDS_CACHE_KEY`, `memoryCache` for trends, `getTrendsCache`, `setTrendsCache`, and `getMonthsBack`/`computeMonthlyStats`. The trends route now draws from the shared `dashboard:monthly_summaries` cache.

---

## Step 8: Update `src/app/page.tsx`

### 8a: Remove `TimePeriodTabs` import and usage

Replace with `DateRangeSelector`:

```tsx
import { DateRangeSelector } from '@/components/DateRangeSelector';
import { useDateRange } from '@/components/DateRangeContext';
```

### 8b: Replace period state

Remove:
```tsx
const [activePeriod, setActivePeriod] = useState('week');
```

Add:
```tsx
const { dateRange } = useDateRange();
```

### 8c: Update fetch URL

```tsx
const res = await fetch(
  `/api/dashboard?startDate=${dateRange.startDate}&endDate=${dateRange.endDate}&filter=${rideFilter}`,
  { signal: controller.signal }
);
```

### 8d: Update response handling

The response shape changes. Previously the client selected `data[activePeriod]` to get stats. Now the API returns stats for the requested range directly:

```tsx
const { stats, wellness, wellnessAvailable, latestActivity, periodLabel } = json;
```

### 8e: Use `periodLabel` in the UI

Display `periodLabel` (returned from the API) under the "Training Stats" heading, e.g., "Jan 15 – Apr 22, 2026".

### 8f: Conditionally show TrainingLoadCard

```tsx
{wellnessAvailable && (
  <TrainingLoadCard ctl={wellness.ctl} atl={wellness.atl} tsb={wellness.tsb} />
)}
```

### 8g: Pass dateRange to TrendsSection

```tsx
<TrendsSection 
  filter={rideFilter} 
  startDate={dateRange.startDate} 
  endDate={dateRange.endDate} 
/>
```

### 8h: Place DateRangeSelector

Place it where `TimePeriodTabs` currently sits, but make it span the full width above both the stats and trends sections (since it's shared). Keep the ride filter buttons in the header as they are now.

---

## Step 9: Update `src/components/TrendsSection.tsx`

### 9a: Accept `startDate` and `endDate` props

```tsx
interface TrendsSectionProps {
  filter?: string;
  startDate: string;
  endDate: string;
}
```

### 9b: Update fetch URL

```tsx
const res = await fetch(`/api/trends?filter=${filter}&startDate=${startDate}&endDate=${endDate}`, { ... });
```

### 9c: Update chart subtitle

Replace "Past 12 months" with dynamic text. For example:
- If `startDate` is 12 months ago and `endDate` is today: "Past 12 months"
- Otherwise: "{start label} – {end label}" or just the number of months

Use a helper that computes a human-readable label from the date range.

---

## Step 10: Update `src/app/providers.tsx`

Wrap existing providers with `DateRangeProvider`:

```tsx
import { DateRangeProvider } from '@/components/DateRangeContext';

// In the provider tree:
<DateRangeProvider>
  <SettingsProvider>
    {children}
  </SettingsProvider>
</DateRangeProvider>
```

---

## Step 11: Remove `src/components/TimePeriodTabs.tsx`

This file is fully replaced by `DateRangeSelector.tsx`. Delete it.

Keep `getDateRange()` in `activity-stats.ts` for now (used by the API route for preset computation), but it will only be called server-side to resolve preset strings to date ranges.

---

## Step 12: Update `src/components/SettingsContext.tsx`

No structural changes, but update `localStorage` key handling if needed. The date range will be stored under a separate localStorage key `bike-dashboard-date-range`.

---

## Implementation Order

1. **`src/lib/activity-stats.ts`** — Add `MonthlySummary` types, `summarizeMonth`, `combineMonthlyStats`, `getMonthBreakdown`, update `computeStatsForPeriod` signature
2. **`src/lib/dashboard-cache.ts`** — New cache structures, remove old ones, add get/set/del for each cache type
3. **`npm install react-day-picker`**
4. **`src/components/DateRangeContext.tsx`** — Context, presets, localStorage persistence
5. **`src/components/DateRangeSelector.tsx`** — UI component
6. **`src/app/api/dashboard/route.ts`** — Rewrite with new query params and cache logic
7. **`src/app/api/trends/route.ts`** — Rewrite to use shared cache, remove separate trends cache
8. **`src/app/page.tsx`** — Replace TimePeriodTabs with DateRangeSelector, update fetch logic, conditional wellness
9. **`src/components/TrendsSection.tsx`** — Accept date range props, update fetch and labels
10. **`src/app/providers.tsx`** — Add DateRangeProvider
11. **Delete `src/components/TimePeriodTabs.tsx`**

---

## Key Design Decisions

1. **Exact data for partial months**: When a selected range doesn't align to month boundaries, the API fetches raw activities for those boundary months from intervals.icu and computes exact stats. Results are cached for 24 hours under `dashboard:partial_month:YYYY-MM`.

2. **Monthly summaries include indoor/outdoor breakdowns**: This avoids refetching when the ride filter changes. Each summary stores `byType.indoor` and `byType.outdoor` alongside the combined totals.

3. **Wellness only for current ranges**: `wellnessAvailable` is `true` only when `endDate >= today`. The UI hides the TrainingLoadCard for historical ranges.

4. **Latest activity from current_month cache**: The hero card needs full activity details (name, distance, etc.) that aren't in monthly summaries. Extract from the `current_month` cache's activities.

5. **All-time range starts at 2020-01-01**: This is a reasonable floor for intervals.icu data. Users selecting "All Time" will get data from 2020 onward. If they have data before 2020, it won't be included — this is an acceptable limitation.

6. **Staleness detection uses `latestActivityId`**: Same pattern as the current cache — check the most recent activity's ID to determine if a full refresh is needed.

7. **Date range is persisted in localStorage**: On page reload, the previously selected range is restored. Preset ranges are recalculated relative to "today" so they stay fresh. Custom ranges are stored as-is.

8. **Trends and dashboard share the same monthly_summaries cache**: No more separate YTD and trends caches. Both endpoints draw from the same pre-computed data.

9. **The react-day-picker library** provides accessible, keyboard-navigable calendar UIs. It integrates with Tailwind CSS (which this project already uses via Tailwind v4).

---

## Testing Considerations

- Test that arbitrary date ranges return correct stats (compare against known activity totals)
- Test edge cases: single day range, range spanning year boundaries, range entirely in the past, range including today
- Test that partial months are fetched and cached correctly
- Test that switching ride filters doesn't trigger refetch (uses byType breakdowns)
- Test that wellness is hidden for historical ranges
- Test that preset buttons correctly compute date ranges (especially "This Week" with Monday start)
- Test that custom date picker validates start <= end and end <= today
- Test that the trends section updates when the date range changes
- Test the refresh button still forces a full cache refresh

---

## Risk Areas

1. **API rate limiting**: With lazy per-year fetching, worst case for a new year selection is 1 API call. When staleness is checked every 5 min and a new activity is detected, we make 1 extra API call to fetch the current month. Rate limiting should not be an issue with this approach.

2. **Partial month cache invalidation on refresh**: Historical partial months are cached for 24 hours. If a user manually syncs data from intervals.icu (via the refresh button), the partial month caches should be invalidated. The `invalidateCache()` function handles this by deleting all `dashboard:partial_month:*` keys. However, the monthly_summaries for that year may now be stale (missing the new activity). On `?refresh=true`, we should also delete all partial_month keys so the next request recomputes them exactly.

3. **Timezone handling**: `start_date_local` from intervals.icu is already in the athlete's local timezone. Date comparisons use the date portion only (YYYY-MM-DD slice), which is correct. But be careful when comparing "today" — use the server's notion of today (which may differ from the user's timezone). Consider using the client's timezone in the date range context and passing it to the API. For now, using server UTC is acceptable and matches the current behavior.

4. **React-day-picker styling**: Need to configure Tailwind-compatible styles. The library supports `classNames` prop for custom styling. Match the existing slate/dark palette.

5. **Write conflicts on `updateCachedYear`**: When multiple serverless instances call `updateCachedYear` concurrently (one fetching year A, one fetching year B), a read-modify-write on the same KV key could overwrite. Mitigate by using Vercel KV's optimistic locking (`kv.set` with `nx: true` only if not exists, retry on conflict), or accept that occasional overwrites are fine — the next request will repopulate. For in-memory fallback, a simple Map with no concurrent writes is safe.

6. **Year boundary edge case**: If the selected range spans Jan 1 of a new year and the new year hasn't been fetched yet, the API will fetch just that year on demand. This works correctly but means Jan 1 selections trigger a year fetch. Acceptable.

7. **`allTime` preset**: Uses "2020-01-01" as the floor. Users with data before 2020 won't see it. Consider detecting the actual earliest activity date after the first load and storing it in the cache to expand the window dynamically.