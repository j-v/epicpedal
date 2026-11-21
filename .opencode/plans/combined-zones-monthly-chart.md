# Combined Zones Month-to-Month Chart

## Summary

Add a stacked bar chart to the Trends section showing time in combined zones (Z1-Z7) month-to-month. Uses `icu_zone_times` from the intervals.icu API, which already applies the "power where available, HR as fallback" logic per the athlete's TIZ order setting.

## Design Decisions

| # | Decision | Choice | Rationale |
|---|----------|--------|-----------|
| 1 | Data source | Use `icu_zone_times` directly | intervals.icu already combines power/HR zones; no need to compute ourselves |
| 2 | Data pipeline | Extend existing trends pipeline (`activity-stats.ts`) | Fits existing `Activity[]` → `MonthlySummary[]` → `TrendChart` flow; cached already |
| 3 | Zone count | Hardcode 7 zones, pad missing with zeros | Stable chart layout for month-to-month visual comparison |
| 4 | Visualization | Stacked bar chart (Recharts `BarChart`) | Best for comparing zone distribution shifts over time |
| 5 | Placement | Trends section (alongside 5 existing line charts) | Conceptually a monthly trend; visually consistent with neighboring Recharts charts |
| 6 | Chart library | Recharts | Visual consistency with the 5 line charts in the same section; built-in stacked bar support |
| 7 | Color scheme | Conventional cycling colors (Z1-Z7: gray→blue→green→yellow→orange→red→maroon) | Cycling standard; familiar to athletes; matches TrainingPeaks/Garmin conventions |
| 8 | Time display | Absolute hours on axis, percentage in tooltip | Preserves volume story on the chart; adds distribution clarity on hover |
| 9 | Monthly range | All available months (respects date range picker, defaults to 12 months) | Consistent with existing trend chart behavior |
| 10 | Ride filter | Respect the ride filter (All/Indoor/Outdoor) | Consistency with the rest of the dashboard |
| 11 | Existing ZoneChart pair | Keep unchanged | Separate concerns: aggregate stats vs. monthly trends |

## Implementation Plan

### 1. `src/lib/activity-stats.ts` — Data pipeline

- Change internal accumulators from `[0,0,0,0,0]` to `Array(7).fill(0)` for zone time
- Replace `zoneTimes.slice(0, 5)` with a 7-padded version in `calculateZoneTime()`
- Add `combinedZoneTime: number[]` (7-element) to `MonthlySummary` and `StatsResult` interfaces
- Aggregate `combinedZoneTime` in:
  - `summarizeMonth()` — sum `icu_zone_times` across activities in the month
  - `combineMonthlyStats()` — merge partial-month stats
  - `computeStatsForPeriod()` and related reducer blocks
  - `calculateAveragePowerFromActivities()` — zone accumulators
- Add a helper function `padTo7Zones(zoneData: number[]): number[]` that takes any-length zone array and returns a 7-element array, padding with zeros

### 2. `src/app/api/trends/route.ts` — API endpoint

- Include `combinedZoneTime` in each month object of the JSON response
- No new API calls needed — `icu_zone_times` is already in the requested activity fields (line 25)

### 3. `src/components/CombinedZoneTrendChart.tsx` — New component

- Recharts `BarChart` with 7 stacked `<Bar>` components, one per zone
- Colors (conventional cycling):
  - Z1 (Active Recovery): `#9ca3af` (gray)
  - Z2 (Endurance): `#3b82f6` (blue)
  - Z3 (Tempo): `#22c55e` (green)
  - Z4 (Threshold): `#eab308` (yellow)
  - Z5 (VO2max): `#f97316` (orange)
  - Z6 (Anaerobic Capacity): `#ef4444` (red)
  - Z7 (Neuromuscular Power): `#991b1b` (maroon)
- Y-axis: absolute hours (computed from seconds)
- Tooltip: shows zone label, absolute hours, and percentage of that month's total combined zone time
- Responsive: `<ResponsiveContainer>` with `h-64` height
- Dark/light mode: adapt axis/tick/tooltip colors via `matchMedia('prefers-color-scheme: dark')`
- Legend: 7-item legend below or to the right of the chart
- X-axis: month labels (e.g., "Jan 2026", "Feb 2026")
- Handle months with zero zone time gracefully (empty bar)

### 4. `src/components/TrendsSection.tsx` — Placement

- Add `CombinedZoneTrendChart` to the trend chart grid
- Pass the `months` array from the trends API response
- The chart renders below the 5 existing line charts
- May need to adjust the grid layout (currently 2-column grid) — consider making it a full-width chart above or below the line charts, or a dedicated section

### 5. `src/components/DashboardCard.tsx` — Existing ZoneChart

- No changes needed. The existing side-by-side power/HR zone bar charts (Z1-Z5, single date range aggregate) remain in the stats section.

### 6. `src/app/api/dashboard/route.ts` — Side effects

- Zone accumulation in the dashboard route uses fixed `[0,0,0,0,0]` arrays (lines 277, 307, 339, 369). These need to be updated to support 7 zones if the dashboard API response includes `combinedZoneTime`. Confirm whether the dashboard stats endpoint should also return 7-zone data, or remain at 5 zones and the 7-zone expansion applies only to the trends endpoint.

## Files to Create

- `src/components/CombinedZoneTrendChart.tsx`

## Files to Modify

- `src/lib/activity-stats.ts`
- `src/app/api/trends/route.ts`
- `src/components/TrendsSection.tsx`
- `src/app/api/dashboard/route.ts` (zone accumulators — if dashboard stats should also go to 7 zones)

## Open Question

- Should the dashboard stats endpoint (`/api/dashboard`) also be expanded to support 7 zones, or should the 7-zone expansion be limited to the trends endpoint? The existing ZoneChart pair (power/HR) renders in 5-zone format — expanding the dashboard stats would also expand those charts.
