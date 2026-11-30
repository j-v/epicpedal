# Architecture

## Stack
Next.js 16 (App Router, Turbopack) · React 19 · Tailwind CSS v4 ·
recharts · react-day-picker · intervals-icu SDK · Upstash Redis.

## API

Two endpoints, split by data lifetime:

- **`/api/athlete`** — always-current wellness + latest ride. Fetched on
  mount, on ride-filter changes, and by the refresh button — never on date
  range changes.
- **`/api/range`** — everything bound to the selected range in one request:
  aggregate stats plus the monthly series for the trends window. The client
  decides that window (trailing 12 months for calendar presets, the selected
  range for all-time/custom).

## Caching model (`src/lib/dashboard-cache.ts`, `dashboard-data.ts`)

- **Per-year summaries** (`dashboard:yearly:YYYY`, 24h TTL): pre-aggregated
  per month with indoor/outdoor breakdowns, loaded lazily and in parallel for
  the years a request touches.
- **Current month, stored twice by design**: raw activities (for partial
  ranges and the latest-ride card) and its summarized form (for whole-month
  queries).
- **Partial historical months** (`dashboard:partial_month:YYYY-MM`, 24h TTL):
  raw activities fetched on demand so mid-month range edges compute exactly.
- **New-activity probe**: when the current-month cache is >5 min old, one
  lightweight call checks for a newer ride; the month refetches only when one
  appears.
- **No time-based full refresh**: edits or backfills of old activities
  surface via the 24h TTLs, or the refresh button (`?refresh=true`), which
  wipes all keys.
- Complete-month summaries and exact partial months combine through
  `addStats`, so averages (notably time-weighted power) stay exact regardless
  of which path served the request.