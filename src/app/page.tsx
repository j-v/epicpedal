'use client';

import { useState, useEffect, useDeferredValue } from 'react';
import Image from 'next/image';
import { ControlStrip } from '@/components/ControlStrip';
import { DateRangePicker } from '@/components/DateRangePicker';
import { DashboardCard } from '@/components/DashboardCard';
import { DocumentGroup } from '@/components/DocumentGroup';
import { TrainingLoadCard, formLabel } from '@/components/TrainingLoadCard';
import { ZoneChart } from '@/components/ZoneChart';
import { LatestRideCard, type LatestActivity } from '@/components/LatestRideCard';
import { TrendsSection } from '@/components/TrendsSection';
import { SyncLog, type SyncSection } from '@/components/SyncLog';
import { ReportConsole, type ReportLine } from '@/components/ReportConsole';
import type { SyncReport } from '@/lib/sync-types';
import { useSettings } from '@/components/SettingsContext';
import { useDateRange, getTrendsRange, type DateRange } from '@/components/DateRangeContext';
import { SettingsDialogHost } from '@/components/SettingsDialogHost';
import { TopbarActions } from '@/components/TopbarActions';
import MatrixRain from '@/components/MatrixRain';
import { APP_VERSION } from '@/lib/version';
import {
  convertDistance,
  convertElevation,
  distanceUnit,
  elevationUnit,
  speedUnit,
  formatDuration,
} from '@/helpers/units';
import type { RideFilter } from '@/lib/activity-stats';

// Always-current athlete data, independent of the selected date range.
interface AthleteData {
  wellness: { ctl: number | null; atl: number | null; tsb: number | null } | null;
  latestActivity: LatestActivity | null;
  sync?: SyncReport;
}

interface PeriodStats {
  distance: number;
  elevation: number;
  load: number;
  movingTime: number;
  activityCount: number;
  garminCount: number;
  zoneTime: number[];
  hrZoneTime: number[];
  combinedZoneTime: number[];
  calories: number;
  avgPower: number | null;
}

export interface MonthEntry {
  month: string;
  distance: number;
  elevation: number;
  load: number;
  movingTime: number;
  activityCount: number;
  combinedZoneTime: number[];
}

interface RangeData {
  stats: PeriodStats;
  months: MonthEntry[];
  periodLabel: string;
  sync?: SyncReport;
}

function rangeUrl(dateRange: DateRange, rideFilter: RideFilter, refresh = false) {
  const trends = getTrendsRange(dateRange);
  const params = new URLSearchParams({
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
    trendsStartDate: trends.startDate,
    trendsEndDate: trends.endDate,
    filter: rideFilter,
  });
  if (refresh) params.set('refresh', 'true');
  return `/api/range?${params.toString()}`;
}

// ?mock=<preset> on the page URL is forwarded to /api/athlete so the
// latest-ride card can be exercised against canned field configurations
// (the real latest ride is static on intervals.icu). Read at fetch time,
// so adding/removing the param needs only a reload. Dev-only: NODE_ENV is
// inlined at build time, so production bundles drop this branch — and the
// server silently ignores the param in production (see the athlete route).
function athleteUrl(rideFilter: RideFilter, refresh = false): string {
  const params = new URLSearchParams({ filter: rideFilter });
  if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'production') {
    const mock = new URLSearchParams(window.location.search).get('mock');
    if (mock) params.set('mock', mock);
  }
  if (refresh) params.set('refresh', 'true');
  return `/api/athlete?${params.toString()}`;
}

// The quarterly title, e.g. "Q4 FY2026 Report". Calendar quarters — Q1
// is Jan–Mar, Q4 is Oct–Dec — and the fiscal year is the calendar
// year, so November 2026 reads "Q4 FY2026 Report". The top
// console prints it as the run's product line.
function quarterStamp(now: Date): string {
  const quarter = Math.floor(now.getMonth() / 3) + 1;
  return `Q${quarter} FY${now.getFullYear()} Report`;
}

// The console command's /range argument — the selected range as full
// dotted dates, "2026.01.01-2026.11.25". Both years keep their four
// digits; on a phone the command line wraps rather than the dates
// squeezing for width.
function consoleDateArg(startDate: string, endDate: string): string {
  const dotted = (iso: string) => iso.replaceAll('-', '.');
  return `${dotted(startDate)}-${dotted(endDate)}`;
}

// The form band's terminal color, keyed by the label formLabel()
// returns: fresh teal, transition amber, grey dim, optimal green, high
// risk red — the load card's hues, CGA-ized for the console screen.
const FORM_TONE: Record<string, ReportLine['tone']> = {
  Transition: 'yellow',
  Fresh: 'cyan',
  'Grey Zone': 'dim',
  Optimal: 'ok',
  'High Risk': 'err',
};

// One fetch, two outcomes: the endpoint's payload plus the SyncSection the
// terminal shows — the server's diagnostics report with client-measured
// duration and status. Error responses carry a report too.
async function fetchWithSyncSection<T extends { sync?: SyncReport }>(
  url: string,
  init?: RequestInit
): Promise<{ res: Response; json: T | null; section: SyncSection }> {
  const startedAt = performance.now();
  const res = await fetch(url, init);
  const json = await res.json().catch(() => null) as T | null;
  const section: SyncSection = {
    report: json?.sync ?? null,
    durationMs: Math.round(performance.now() - startedAt),
    completedAt: Date.now(),
    ok: res.ok && json != null,
    note: res.ok ? undefined : `HTTP ${res.status}`,
  };
  return { res, json, section };
}

// Decorative rising bubbles for the light theme (dark mode uses MatrixRain).
const BUBBLES = [
  { left: '8%', width: 14, height: 14, duration: '19s', delay: '-4s', opacity: 0.75 },
  { left: '19%', width: 10, height: 10, duration: '23s', delay: '-15s', opacity: 0.65 },
  { left: '33%', width: 18, height: 18, duration: '27s', delay: '-9s', opacity: 0.7 },
  { left: '44%', width: 22, height: 22, duration: '31s', delay: '-7s', opacity: 0.8 },
  { left: '58%', width: 9, height: 9, duration: '21s', delay: '-13s', opacity: 0.7 },
  { left: '70%', width: 15, height: 15, duration: '25s', delay: '-3s', opacity: 0.75 },
  { left: '81%', width: 17, height: 17, duration: '28s', delay: '-2s', opacity: 0.7 },
  { left: '92%', width: 8, height: 8, duration: '24s', delay: '-9s', opacity: 0.85 },
];

export default function Dashboard() {
  const { dateRange } = useDateRange();
  const { unitSystem, rideFilter, setRideFilter } = useSettings();

  const [athlete, setAthlete] = useState<AthleteData | null>(null);
  const [data, setData] = useState<RangeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [athleteSync, setAthleteSync] = useState<SyncSection | null>(null);
  const [rangeSync, setRangeSync] = useState<SyncSection | null>(null);
  // The console owns the floor first: this flips once its opening
  // print completes, releasing the charts below — on slow machines a
  // chart build landing mid-print steals the main thread and stutters
  // the console's cadence, so the prologue gets priority.
  const [consolePrinted, setConsolePrinted] = useState(false);

  // The charts' copy of the range data, one urgency step behind: a
  // refresh or range change reprints the console while the landed data
  // would re-render six mounted recharts trees mid-cadence. Deferring
  // the trend months lets the console print first
  const deferredData = useDeferredValue(data);

  // Athlete data: fetched on mount and when the ride filter changes; never
  // on date range changes (range-independent by design).
  useEffect(() => {
    let mounted = true;
    async function fetchAthlete() {
      try {
        const { res, json, section } = await fetchWithSyncSection<AthleteData>(
          athleteUrl(rideFilter)
        );
        if (!mounted) return;
        setAthleteSync(section);
        if (!res.ok || !json) throw new Error(`HTTP ${res.status}`);
        setAthlete(json);
      } catch {
        // Keep whatever athlete data we already have; the sync section
        // (already recorded above when the response arrived) covers the
        // failure for the terminal — this is the network-error fallback.
        if (mounted) {
          setAthleteSync((prev) => prev ?? {
            report: null,
            durationMs: null,
            completedAt: Date.now(),
            ok: false,
            note: 'network error',
          });
        }
      }
    }
    fetchAthlete();
    return () => {
      mounted = false;
    };
  }, [rideFilter]);

  // Range data: stats + trend months for the selected range.
  useEffect(() => {
    let mounted = true;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    async function fetchData() {
      try {
        const { res, json, section } = await fetchWithSyncSection<RangeData>(
          rangeUrl(dateRange, rideFilter),
          { signal: controller.signal }
        );
        clearTimeout(timeoutId);
        if (!mounted) return;
        setRangeSync(section);
        if (!res.ok || !json) throw new Error(`HTTP ${res.status}: Failed to fetch data`);
        setData(json);
        setError(null);
      } catch (err) {
        clearTimeout(timeoutId);
        if (err instanceof Error && err.name === 'AbortError') {
          // The 30s timeout aborted a still-mounted request: record it.
          if (mounted && controller.signal.aborted) {
            setRangeSync({
              report: null,
              durationMs: null,
              completedAt: Date.now(),
              ok: false,
              note: 'timeout (30s)',
            });
          }
          return;
        }
        if (!mounted) return;
        setError(err instanceof Error ? err.message : 'Unknown error');
        setRangeSync((prev) => prev ?? {
          report: null,
          durationMs: null,
          completedAt: Date.now(),
          ok: false,
          note: 'network error',
        });
      } finally {
        if (mounted) setLoading(false);
      }
    }
    setLoading(true);
    fetchData();

    return () => {
      mounted = false;
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [dateRange, rideFilter]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      const [athleteResult, rangeResult] = await Promise.all([
        fetchWithSyncSection<AthleteData>(athleteUrl(rideFilter, true)),
        fetchWithSyncSection<RangeData>(rangeUrl(dateRange, rideFilter, true)),
      ]);
      setAthleteSync(athleteResult.section);
      setRangeSync(rangeResult.section);
      if (athleteResult.res.ok && athleteResult.json) setAthlete(athleteResult.json);
      if (rangeResult.res.ok && rangeResult.json) {
        setData(rangeResult.json);
        setError(null);
      }
    } catch {
      const failed: SyncSection = {
        report: null,
        durationMs: null,
        completedAt: Date.now(),
        ok: false,
        note: 'network error',
      };
      setAthleteSync(failed);
      setRangeSync({ ...failed });
    } finally {
      setRefreshing(false);
    }
  }

  // First load only: once data exists, later syncs keep the dashboard
  // mounted (stats stay briefly stale) so the Sync.log terminal can show
  // each sync as it happens.
  if (loading && !data) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-ink-2">Loading...</div>
      </div>
    );
  }

  // With data on screen, a failed resync keeps the dashboard mounted and
  // reports through the terminal instead of replacing the page.
  if (error && !data) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="ink-danger">Error: {error}</div>
      </div>
    );
  }

  if (!data) return null;

  const stats = data.stats;
  const latest = athlete?.latestActivity;
  // The run's product line — the console's "Writing ..." step prints it.
  const reportTitle = quarterStamp(new Date());

  // Terminal content: the range punchline and the fitness readout.
  const punchline = `${stats.activityCount} rides · ${convertDistance(stats.distance, unitSystem).toFixed(1)} ${distanceUnit(unitSystem)} · ${Math.round(stats.load).toLocaleString()} tss`;
  const wellness = athlete?.wellness;
  const fmtWellness = (v: number | null) => (v == null ? '—' : String(v));
  const fitnessLine = wellness
    ? `fitness ctl ${fmtWellness(wellness.ctl)} · atl ${fmtWellness(wellness.atl)} · tsb ${wellness.tsb != null && wellness.tsb > 0 ? '+' : ''}${fmtWellness(wellness.tsb)}`
    : null;
  const rangeArg = dateRange.preset === 'custom'
    ? `${dateRange.startDate}..${dateRange.endDate}`
    : dateRange.preset;

  const tsb = wellness?.tsb ?? null;
  const consoleStats: ReportLine[] = [
    { label: 'Reading ride log', value: `${stats.activityCount} activities`, tone: 'yellow' },
    {
      label: 'Fitness/fatigue',
      value: `ctl ${fmtWellness(wellness?.ctl ?? null)} · atl ${fmtWellness(wellness?.atl ?? null)}`,
      tone: wellness ? 'yellow' : 'dim',
    },
    {
      label: 'Form',
      value: tsb == null ? '—' : `${tsb > 0 ? '+' : ''}${tsb}:`,
      tone: tsb == null ? 'dim' : 'yellow',
      tail: tsb == null ? undefined : { text: formLabel(tsb), tone: FORM_TONE[formLabel(tsb)] },
    },
  ];

  return (
    <div className="min-h-screen overflow-x-hidden">
      <MatrixRain />
      {BUBBLES.map((b, i) => (
        <div
          key={i}
          className="bubble"
          style={{
            left: b.left,
            width: b.width,
            height: b.height,
            animationDuration: b.duration,
            animationDelay: b.delay,
            opacity: b.opacity,
          }}
        />
      ))}
      <div className="relative z-[1] max-w-6xl mx-auto px-4 py-8">
        <header className="mb-8">
          <div className="panel topbar">
            {/* Dark theme color for the logo below: an <img>'s pixels can't
                be recolored from CSS alone, so the wash is an SVG filter
                defined here and applied as url(#logo-phosphor) from
                globals.css. The flood paints var(--phos-hue) — the master
                phosphor lever — so the logo moves with the whole theme;
                the flood-color attribute doubles as the fallback if a
                browser can't style filter primitives. Zero-size and
                off-flow: invisible. */}
            <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
              <filter id="logo-phosphor" colorInterpolationFilters="sRGB">
                {/* Flood fills with the lever color; composite-in keeps the
                    silhouette's alpha, so shape and anti-aliasing stay
                    exact. */}
                <feFlood floodColor="#39ff14" style={{ floodColor: 'var(--phos-hue)' }} result="tint" />
                <feComposite in="tint" in2="SourceGraphic" operator="in" />
              </filter>
            </svg>
            <div className="logo-stack">
              <Image
                src="/epic-logo.svg"
                alt="EPIC logo"
                width={64}
                height={64}
                className="logo"
                loading="eager"
              />
              <p className="brand">EpicPedal</p>
            </div>
            <h1>
              <span>Enterprise</span>
              <span>Pedaling</span>
              <span>Intelligence</span>
              <span>Console</span>
            </h1>
            <div className="title-side">
              <p className="edition-script">Millennial Edition</p>
              <p className="edition-tag">Cyclist <span className="whitespace-nowrap">Reporting Hub</span></p>
            </div>
            <TopbarActions />
          </div>
          <p className="mt-1.5 mr-5 text-right font-mono text-[12px] font-bold tracking-[0.2em] uppercase text-ink-2 whitespace-nowrap">
            SERVICE PACK {APP_VERSION}
          </p>
          <div className="dither" />

          {/* Control strip: the page-level tools under the title banner */}
          <ControlStrip className="mb-3">
            <SettingsDialogHost />
            <button
              onClick={() => window.print()}
              className="tool-btn"
              aria-label="Print report"
              data-tip="Print report"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
              </svg>
            </button>
            <span className="tb-sep" />
            <div className="seg" role="group" aria-label="Ride filter">
              {(['all', 'indoor', 'outdoor'] as RideFilter[]).map((filter) => (
                <button
                  key={filter}
                  onClick={() => setRideFilter(filter)}
                  className={`seg-btn whitespace-nowrap ${rideFilter === filter ? 'active' : ''}`}
                >
                  {filter.charAt(0).toUpperCase() + filter.slice(1)}
                </button>
              ))}
            </div>
          </ControlStrip>

          {/* Date range strip: the range presets ride under the tools,
              above the report windows they feed */}
          <DateRangePicker />
        </header>

        {/* The prologue: the report command "runs", and the windows below
            are its output — the fake console that frames the quarterly report. */}
        <ReportConsole
          reportTitle={reportTitle}
          dateArg={consoleDateArg(dateRange.startDate, dateRange.endDate)}
          busy={loading || refreshing}
          rideCount={stats.activityCount}
          rideFilter={rideFilter}
          durationMs={rangeSync?.durationMs ?? null}
          stats={consoleStats}
          onPrinted={() => setConsolePrinted(true)}
          className="mb-8"
        />

        {/* Range-bound data under one MDI parent */}
        <DocumentGroup title="ANALYSIS.DAT" className="mb-8">
          <section className="mb-8">
          <div className="section-head">
            <h2>Aggregates — {data.periodLabel}</h2>
          </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              {(() => {
                const displayDistance = convertDistance(stats.distance, unitSystem);
                const displayElevation = convertElevation(stats.elevation, unitSystem);
                // stats.distance is km and movingTime is seconds, so this is km/h;
                // convertDistance applies the same factor for mph.
                const avgSpeed =
                  stats.distance && stats.movingTime
                    ? stats.distance / (stats.movingTime / 3600)
                    : null;
                const displaySpeed = avgSpeed != null ? convertDistance(avgSpeed, unitSystem) : null;

                return (
                  <>
                    <DashboardCard
                      title="Distance"
                      value={displayDistance.toFixed(1)}
                      unit={distanceUnit(unitSystem)}
                      subtitle={`${stats.activityCount} activities`}
                    />
                    <DashboardCard
                      title="Elevation"
                      value={Math.round(displayElevation).toLocaleString()}
                      unit={elevationUnit(unitSystem)}
                    />
                    <DashboardCard
                      title="Training Load"
                      value={stats.load.toLocaleString()}
                      unit="tss"
                    />
                    <DashboardCard
                      title="Avg Speed"
                      value={displaySpeed != null ? displaySpeed.toFixed(1) : null}
                      unit={speedUnit(unitSystem)}
                    />
                    <DashboardCard
                      title="Total riding time"
                      value={formatDuration(stats.movingTime)}
                    />
                    <DashboardCard
                      title="Calories"
                      value={stats.calories > 0 ? stats.calories.toLocaleString() : null}
                      unit="kcal"
                    />
                    <DashboardCard
                      title="Avg Power"
                      value={stats.avgPower?.toString() ?? null}
                      unit="w"
                    />
                  </>
                );
              })()}
            </div>

            <ZoneChart
              powerZoneTime={stats.zoneTime}
              hrZoneTime={stats.hrZoneTime}
              combinedZoneTime={stats.combinedZoneTime}
            />
            
            {stats.garminCount > 0 && (
              <p className="font-mono text-[11px] text-ink-2 mt-4">
                DATA SOURCE · {stats.garminCount} of {stats.activityCount} rides
                recorded on Garmin devices. Includes data from Garmin.
              </p>
            )}
          </section>

          <TrendsSection
            months={deferredData?.months ?? []}
            preset={dateRange.preset}
            startDate={dateRange.startDate}
            endDate={dateRange.endDate}
            gateOpen={consolePrinted}
          />
        </DocumentGroup>

        <DocumentGroup title="STATUS.DAT">
          <div className={`grid grid-cols-1 gap-6 ${latest ? 'lg:grid-cols-2' : ''}`}>
            {latest && <LatestRideCard latest={latest} />}

            <TrainingLoadCard
              ctl={athlete?.wellness?.ctl ?? null}
              atl={athlete?.wellness?.atl ?? null}
              tsb={athlete?.wellness?.tsb ?? null}
            />
          </div>
        </DocumentGroup>

        <SyncLog
          rangeSync={rangeSync}
          athleteSync={athleteSync}
          rangeArg={rangeArg}
          rideFilter={rideFilter}
          busy={loading || refreshing}
          onRefresh={handleRefresh}
          refreshing={refreshing}
          punchline={punchline}
          fitnessLine={fitnessLine}
          className="mt-8"
        />

        {/* Blanket attribution: covers every Garmin-sourced series on the
            page (latest ride, trends, wellness) even when the range's ride
            provenance count is zero. Prints with the report. */}
        <p className="font-mono text-[11px] text-ink-2 mt-4 text-center">
          charts may include data from Garmin devices · epicpedal is an
          independent open-source project, not affiliated with Garmin or
          intervals.icu
        </p>
        </div>
    </div>
  );
}
