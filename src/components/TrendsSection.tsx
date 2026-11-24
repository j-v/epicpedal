'use client';

import { TrendChart } from '@/components/TrendChart';
import { CombinedZoneTrendChart } from '@/components/CombinedZoneTrendChart';
import { useSettings } from '@/components/SettingsContext';
import { convertDistance, convertElevation, distanceUnit, elevationUnit } from '@/helpers/units';
import type { DatePreset } from '@/components/DateRangeContext';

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

function formatHours(seconds: number): number {
  return Math.round(seconds / 3600 * 10) / 10;
}

function getTrendsSubtitle(preset: DatePreset, startDate: string, endDate: string): string {
  if (preset === 'allTime' || preset === 'custom') {
    const start = new Date(startDate + 'T00:00:00');
    const end = new Date(endDate + 'T00:00:00');
    const startLabel = start.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    const endLabel = end.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    return `${startLabel} – ${endLabel}`;
  }

  return 'Past 12 months';
}

export function TrendsSection({ months, preset, startDate, endDate }: TrendsSectionProps) {
  const { unitSystem } = useSettings();

  const distanceData = months.map(m => ({
    month: m.month,
    value: Math.round(convertDistance(m.distance, unitSystem) * 10) / 10,
  }));
  const timeData = months.map(m => ({
    month: m.month,
    value: formatHours(m.movingTime),
  }));
  const loadData = months.map(m => ({
    month: m.month,
    value: m.load,
  }));
  const elevationData = months.map(m => ({
    month: m.month,
    value: Math.round(convertElevation(m.elevation, unitSystem)),
  }));
  const ridesData = months.map(m => ({
    month: m.month,
    value: m.activityCount,
  }));

  const subtitle = getTrendsSubtitle(preset, startDate, endDate);

  return (
    <section className="mb-8">
      <h2 className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-3 uppercase tracking-wide">
        Trends
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <TrendChart
          data={distanceData}
          dataKey="value"
          color="#f97316"
          label="Distance"
          unit={distanceUnit(unitSystem)}
          subtitle={subtitle}
        />
        <TrendChart
          data={timeData}
          dataKey="value"
          color="#22c55e"
          label="Riding Time"
          unit="hrs"
          subtitle={subtitle}
        />
        <TrendChart
          data={loadData}
          dataKey="value"
          color="#a855f7"
          label="Training Load"
          unit="TSS"
          subtitle={subtitle}
        />
        <TrendChart
          data={elevationData}
          dataKey="value"
          color="#0ea5e9"
          label="Elevation"
          unit={elevationUnit(unitSystem)}
          subtitle={subtitle}
        />
        <TrendChart
          data={ridesData}
          dataKey="value"
          color="#f43f5e"
          label="Rides"
          unit="rides"
          subtitle={subtitle}
        />
      </div>
      <div className="mt-6">
        <CombinedZoneTrendChart data={months} />
      </div>
    </section>
  );
}
