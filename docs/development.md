
# Development

## Build and verification

```bash
npm run lint        # eslint (flat config, next presets)
npx tsc --noEmit    # typecheck
npm run build       # production build
```

## Data mocks (dev-only)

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
