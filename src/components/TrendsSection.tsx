'use client';

import { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { TrendChart } from '@/components/TrendChart';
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

interface TrendChartSpec {
  data: { month: string; value: number }[];
  color: string;
  label: string;
  unit: string;
}

export function TrendsSection({ months, preset, startDate, endDate, gateOpen }: TrendsSectionProps) {
  const { unitSystem } = useSettings();
  const isDark = usePrefersDark();
  const trendColors = isDark ? TREND_COLORS.dark : TREND_COLORS.light;

  // Stable identities: a theme switch only changes isDark, so the chart data
  // (and the recharts work keyed on it) should not be rebuilt.
  const { distanceData, timeData, loadData, elevationData, ridesData } = useMemo(() => ({
    distanceData: months.map(m => ({
      month: m.month,
      value: Math.round(convertDistance(m.distance, unitSystem) * 10) / 10,
    })),
    timeData: months.map(m => ({
      month: m.month,
      value: formatHours(m.movingTime),
    })),
    loadData: months.map(m => ({
      month: m.month,
      value: m.load,
    })),
    elevationData: months.map(m => ({
      month: m.month,
      value: Math.round(convertElevation(m.elevation, unitSystem)),
    })),
    ridesData: months.map(m => ({
      month: m.month,
      value: m.activityCount,
    })),
  }), [months, unitSystem]);

  // The five trend charts in mount order, after the zone chart. 
  const trendCharts: TrendChartSpec[] = [
    { data: distanceData, color: trendColors.distance, label: 'Distance', unit: distanceUnit(unitSystem) },
    { data: timeData, color: trendColors.time, label: 'Riding Time', unit: 'hrs' },
    { data: loadData, color: trendColors.load, label: 'Training Load', unit: 'TSS' },
    { data: elevationData, color: trendColors.elevation, label: 'Elevation', unit: elevationUnit(unitSystem) },
    { data: ridesData, color: trendColors.rides, label: 'Rides', unit: 'rides' },
  ];

  // The gate: the console's opening print owns the main thread first —
  // a chart mount landing mid-print steals it and stutters the print's
  // cadence, badly on slow boxes — so nothing mounts until the gate
  // opens. Then the charts mount one per beat in list order, so no
  // commit block is ever larger than a single chart; the count derives
  // from the list, so the beats keep up with edits to it.
  const total = 1 + trendCharts.length; // the zone chart leads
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
      {/* Charts 2..n: trend chart i mounts when released reaches i + 2. */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {trendCharts.map((chart, i) => (
          <TrendChart
            key={chart.label}
            data={chart.data}
            dataKey="value"
            color={chart.color}
            label={chart.label}
            unit={chart.unit}
            subtitle={subtitle}
            build={released >= i + 2}
          />
        ))}
      </div>
    </section>
  );
}
