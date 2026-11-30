# E.P.I.C.
## Enterprise Pedaling Intelligence Center

**MILLENNIAL EDITION**

A personal cycling training dashboard that reads ride history, power/HR zone
distributions, and daily training status (CTL/ATL/TSB) from
[intervals.icu](https://intervals.icu), aggregates them server-side, and
caches aggressively so page loads stay fast and the upstream API stays quiet.

Stack: Next.js 16 (App Router, Turbopack) · React 19 · Tailwind CSS v4 ·
recharts · react-day-picker · intervals-icu SDK · Upstash Redis.

## Quick start

```bash
npm install
cp .env.example .env.local    # fill in your intervals.icu API key
npm run dev                   # http://localhost:3000
```

API credentials: intervals.icu → Settings → Developer settings.

## Environment

| Variable | Required | Purpose |
|---|---|---|
| `INTERVALS_API_KEY` | yes | intervals.icu API key |
| `INTERVALS_ATHLETE_ID` | no | Athlete id; `0` means the athlete who owns the API key |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | prod | Upstash Redis. Without them the app falls back to a per-process in-memory cache (fine for dev) |

## Architecture

```
Browser                                                        Server
───────                                                        ──────
layout.tsx (fonts, shell)                                      src/lib/ (server-only — guarded
  └─ providers.tsx                                                with `import 'server-only'`)
      └─ DateRangeProvider  selected range → localStorage       intervals.ts        SDK client factory
      └─ SettingsProvider   units + ride filter → localStorage  activity-stats.ts   pure aggregation math
            └─ page.tsx                                        dashboard-cache.ts  Upstash Redis storage layer
                 │  GET /api/athlete?filter                    dashboard-data.ts   fetching + freshness
                 │  GET /api/range?start&end&trends&filter
                 ▼
   hero card + TrainingLoad  (always current; above the picker)
   stat cards + zone charts + trends  (bound to the selected range)
```

Two endpoints, split by data lifetime:

- **`/api/athlete`** — always-current wellness + latest ride. Fetched on
  mount, on ride-filter changes, and by the refresh button — never on date
  range changes.
- **`/api/range`** — everything bound to the selected range in one request:
  aggregate stats plus the monthly series for the trends window. The client
  decides that window (trailing 12 months for calendar presets, the selected
  range for all-time/custom).

### Caching model (`src/lib/dashboard-cache.ts`, `dashboard-data.ts`)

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

### Domain notes worth knowing

- Power zones are Z1–Z7. intervals.icu's raw `icu_zone_times` also carries an
  `"SS"` (sweet spot) bucket that double-counts time already in Z2/Z3 — it is
  deliberately excluded.
- The "Time in Zones" trend chart is a hybrid: power zones when a ride has
  power data, HR zones (padded to 7) otherwise.
- Zone data is only as good as the sensors on the day: trainer rides may have
  sparse power-zone seconds, outdoor rides may have neither power nor HR.
  The UI shows zeros rather than inventing numbers.

## Development

```bash
npm run lint        # eslint (flat config, next presets)
npx tsc --noEmit    # typecheck
npm run build       # production build
```

### Mock latest-ride presets (dev-only)

The most recent ride on intervals.icu is static, so the latest-ride card's
hide-empty-field logic is hard to exercise against real data. Add
`?mock=<preset>` to the page URL (or hit `/api/athlete?mock=<preset>`)
to serve a canned payload without touching upstream or cache. Presets are
gated on `NODE_ENV`: they resolve only under `next dev` — built deploys
(`next start`, Vercel preview and production) ignore the parameter and
serve real data, revealing nothing.

| Preset | Exercises |
|---|---|
| `full` | every field populated (incl. power, speed, TSS, calories) |
| `nopower` | outdoor ride without a power meter — Avg Power hidden |
| `nocal` | power present, calories missing — Calories hidden |
| `indoor` | trainer ride — Distance, Avg Speed, Elevation hidden |
| `zeros` | all metrics empty — the metrics grid disappears |
| `none` | no latest ride — the whole card is absent |

`http://localhost:3000/?mock=full` renders the dashboard with that ride;
the Sync.log terminal labels the athlete request `MOCK · preset <name>`.
Remove the param and reload to return to real data.

The dev cache is in-process (no Redis): restart the dev server or click the
refresh button to reset it. If styles ever look stale in the browser,
DevTools → Network → "Disable cache" is the standard dev setup.

To access the dev server from another machine (e.g. over Tailscale), set
`DEV_ALLOWED_ORIGINS` (comma-separated hostnames) in `.env.local`. This is
the one env value `next.config.ts` reads directly: Next evaluates the
config before loading env files, so the config loads `.env.local` itself
via Node's `process.loadEnvFile` first.

## Deploying

Deploys go through the Vercel CLI — there is no Git integration:

```bash
npx vercel link         # once per clone; writes .vercel/project.json
npx vercel deploy --prod
```

## Self-hosting

Prefer your own machine? The Docker image needs only your intervals.icu API
key — no Vercel account, no Redis:

```bash
cp .env.example .env    # paste your INTERVALS_API_KEY
docker compose up --build
```

The dashboard is at `http://localhost:3456`. Compose passes the env contract
(`INTERVALS_API_KEY`, optional `INTERVALS_ATHLETE_ID`, and optional
`KV_REST_API_URL` / `KV_REST_API_TOKEN`) into the container and restarts it
unless you stop it.

Without the `KV_*` values the app uses its per-process in-memory cache. That
is fine for personal use — Redis only starts to matter for serverless deploys,
where every invocation is a fresh process.

## License

EpicPedal is open source under the
[GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only). Do what you
like with it — including running your own copy — as long as you keep the same
license, including for a hosted version.

