'use client';

import { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { CombinedTrendChart, type TrendSeries } from '@/components/CombinedTrendChart';
import { CombinedZoneTrendChart } from '@/components/CombinedZoneTrendChart';
import { useSettings } from '@/components/SettingsContext';
import { usePrefersDark } from '@/helpers/usePrefersDark';
import { convertDistance, convertElevation, distanceUnit, elevationUnit } from '@/helpers/units';
import { getTrendsRange, type DatePreset } from '@/components/DateRangeContext';

import type { MonthEntry } from '@/app/page';

interface TrendsSectionProps {
  months: MonthEntry[];
  preset: DatePreset;
  startDate: string;
  endDate: string;
  /** The page's chart gate: chart mounts wait for this — the console print
   *  owns the main thread first, the charts build after it. */
  gateOpen: boolean;
}

// Trend line strokes: era hues by day, phosphor-night hues by night.
// SVG stroke attributes cannot consume CSS variables, so the pair is
// selected in JS with the usePrefersDark hook — keep `time` in step
// with --phos-hue (globals.css) by hand; the warm series stay muted
// so the five lines remain distinguishable.
const TREND_COLORS = {
  light: {
    distance: '#ef7d22',
    time: '#3fa14e',
    load: '#e8b32e',
    elevation: '#2b9fd8',
    rides: '#dd4038',
  },
  dark: {
    distance: '#c7a28c', // terracotta
    time: '#4fe07a', // phosphor green — echoes --phos-hue
    load: '#aab494', // olive
    elevation: '#66c4a6', // teal pulled toward the phosphor family
    rides: '#c4b78b', // muted amber
  },
} as const;

function formatHours(seconds: number): number {
  return Math.round(seconds / 3600 * 10) / 10;
}

// "Nov 2025 – Nov 2026" — month-level label. The
// charts bucket by month, so day precision would overstate it. A window
// inside one month collapses to its single label.
function formatMonthRange(startDate: string, endDate: string): string {
  const start = new Date(startDate + 'T00:00:00');
  const end = new Date(endDate + 'T00:00:00');
  const startLabel = start.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  const endLabel = end.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  return startLabel === endLabel ? startLabel : `${startLabel} – ${endLabel}`;
}

function getTrendsSubtitle(preset: DatePreset, startDate: string, endDate: string): string {
  if (preset === 'allTime' || preset === 'custom') {
    return formatMonthRange(startDate, endDate);
  }

  return 'Past 12 months';
}

interface CombinedPoint {
  [key: string]: string | number;
  month: string;
  distance: number;
  time: number;
  load: number;
  elevation: number;
  rides: number;
}

export function TrendsSection({ months, preset, startDate, endDate, gateOpen }: TrendsSectionProps) {
  const { unitSystem } = useSettings();
  const isDark = usePrefersDark();
  const trendColors = isDark ? TREND_COLORS.dark : TREND_COLORS.light;

  // One row per month holds every series in its own native unit. The chart
  // rebases each to an index internally; native values stay in the readout.
  // Stable identities: a theme switch only swaps the `colors` prop, so the
  // data and series arrays — and the chart's index memo keyed on them —
  // survive it unchanged.
  const combinedData = useMemo<CombinedPoint[]>(() => months.map(m => ({
    month: m.month,
    distance: Math.round(convertDistance(m.distance, unitSystem) * 10) / 10,
    time: formatHours(m.movingTime),
    load: m.load,
    elevation: Math.round(convertElevation(m.elevation, unitSystem)),
    rides: m.activityCount,
  })), [months, unitSystem]);

  const series = useMemo<TrendSeries[]>(() => [
    { key: 'distance', label: 'Distance', unit: distanceUnit(unitSystem) },
    { key: 'time', label: 'Riding Time', unit: 'hrs' },
    { key: 'load', label: 'Training Load', unit: 'TSS' },
    { key: 'elevation', label: 'Elevation', unit: elevationUnit(unitSystem) },
    { key: 'rides', label: 'Rides', unit: 'rides' },
  ], [unitSystem]);

  // The gate: the console's opening print owns the main thread first —
  // a chart mount landing mid-print steals it and stutters the print's
  // cadence, badly on slow boxes — so nothing mounts until the gate
  // opens. Then each chart mounts on its own beat; two charts, two beats.
  const total = 2; // zone chart leads, combined trend chart follows
  const [released, setReleased] = useState(0);
  useEffect(() => {
    if (!gateOpen) return;
    let n = 0;
    let timer = 0;
    const step = () => {
      n += 1;
      setReleased(Math.min(n, total));
      if (n < total) timer = window.setTimeout(step, 50);
    };
    step();
    return () => window.clearTimeout(timer);
  }, [gateOpen, total]);

  // Paper can't scroll: build every remaining chart before the print
  // snapshot. recharts measures synchronously in its mount effect, so
  // the flushed mount produces built charts inside the snapshot.
  useEffect(() => {
    const handleBeforePrint = () => flushSync(() => setReleased(total));
    window.addEventListener('beforeprint', handleBeforePrint);
    return () => window.removeEventListener('beforeprint', handleBeforePrint);
  }, [total]);

  const subtitle = getTrendsSubtitle(preset, startDate, endDate);

  // The section title carries the actual trends window (trailing 12
  // months for calendar presets, the selected range otherwise) — not the
  // selected stats range, which may be much narrower.
  const trendsWindow = getTrendsRange({ startDate, endDate, preset });
  const titleRange = formatMonthRange(trendsWindow.startDate, trendsWindow.endDate);

  return (
    <section className="mb-8">
      <div className="section-head">
        <h2>Monthly Trends — {titleRange}</h2>
      </div>
      {/* Chart 1: the stacked bars, the heaviest tree — released first. */}
      <div className="mb-6">
        <CombinedZoneTrendChart
          data={months}
          build={released >= 1}
        />
      </div>
      {/* Chart 2: all five trends share one indexed plot, with clickable
          legend chips to toggle each series. */}
      <CombinedTrendChart
        data={combinedData}
        series={series}
        colors={trendColors}
        subtitle={subtitle}
        build={released >= 2}
      />
    </section>
  );
}
