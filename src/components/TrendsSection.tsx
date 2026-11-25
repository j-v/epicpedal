'use client';

import { useMemo } from 'react';
import { TrendChart } from '@/components/TrendChart';
import { CombinedZoneTrendChart } from '@/components/CombinedZoneTrendChart';
import { useSettings } from '@/components/SettingsContext';
import { usePrefersDark } from '@/helpers/usePrefersDark';
import { convertDistance, convertElevation, distanceUnit, elevationUnit } from '@/helpers/units';
import { getTrendsRange, type DatePreset } from '@/components/DateRangeContext';

interface MonthlyStats {
  month: string;
  distance: number;
  elevation: number;
  load: number;
  movingTime: number;
  activityCount: number;
  combinedZoneTime: number[];
}

interface TrendsSectionProps {
  months: MonthlyStats[];
  preset: DatePreset;
  startDate: string;
  endDate: string;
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

// "Nov 2025 – Nov 2026" — month-level label for a trends window. The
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

export function TrendsSection({ months, preset, startDate, endDate }: TrendsSectionProps) {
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
      <div className="mb-6">
        <CombinedZoneTrendChart data={months} />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <TrendChart
          data={distanceData}
          dataKey="value"
          color={trendColors.distance}
          label="Distance"
          unit={distanceUnit(unitSystem)}
          subtitle={subtitle}
        />
        <TrendChart
          data={timeData}
          dataKey="value"
          color={trendColors.time}
          label="Riding Time"
          unit="hrs"
          subtitle={subtitle}
        />
        <TrendChart
          data={loadData}
          dataKey="value"
          color={trendColors.load}
          label="Training Load"
          unit="TSS"
          subtitle={subtitle}
        />
        <TrendChart
          data={elevationData}
          dataKey="value"
          color={trendColors.elevation}
          label="Elevation"
          unit={elevationUnit(unitSystem)}
          subtitle={subtitle}
        />
        <TrendChart
          data={ridesData}
          dataKey="value"
          color={trendColors.rides}
          label="Rides"
          unit="rides"
          subtitle={subtitle}
        />
      </div>
    </section>
  );
}
