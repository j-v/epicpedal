'use client';

import { useState, useEffect } from 'react';
import { TrendChart } from '@/components/TrendChart';
import { useSettings } from '@/components/SettingsContext';

interface MonthlyStats {
  month: string;
  distance: number;
  elevation: number;
  load: number;
  movingTime: number;
  activityCount: number;
}

interface TrendsData {
  months: MonthlyStats[];
}

interface TrendsSectionProps {
  filter?: string;
}

interface ChartDataPoint {
  month: string;
  value: number;
}

function formatHours(seconds: number): number {
  return Math.round(seconds / 3600 * 10) / 10;
}

export function TrendsSection({ filter = 'all' }: TrendsSectionProps) {
  const [data, setData] = useState<TrendsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { unitSystem } = useSettings();
  const isImperial = unitSystem === 'imperial';

  useEffect(() => {
    let mounted = true;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    async function fetchTrends() {
      try {
        const res = await fetch(`/api/trends?filter=${filter}`, { signal: controller.signal });
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (mounted) {
          setData(json);
        }
      } catch (err) {
        clearTimeout(timeoutId);
        if (mounted && err instanceof Error && err.name !== 'AbortError') {
          setError(err instanceof Error ? err.message : 'Failed to load trends');
        }
        if (mounted) {
          setLoading(false);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }
    fetchTrends();

    return () => {
      mounted = false;
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [filter]);

  if (loading) {
    return (
      <section className="mb-8">
        <h2 className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-3 uppercase tracking-wide">
          12-Month Trends
        </h2>
        <div className="flex items-center justify-center h-48 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
          <div className="text-slate-500 dark:text-slate-400">Loading trends...</div>
        </div>
      </section>
    );
  }

  if (error || !data) {
    return (
      <section className="mb-8">
        <h2 className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-3 uppercase tracking-wide">
          12-Month Trends
        </h2>
        <div className="flex items-center justify-center h-48 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
          <div className="text-red-500">Error: {error || 'No data'}</div>
        </div>
      </section>
    );
  }

  const distanceData = data.months.map(m => ({
    month: m.month,
    value: isImperial ? Math.round(m.distance * 0.621371 * 10) / 10 : m.distance,
  }));
  const timeData = data.months.map(m => ({
    month: m.month,
    value: formatHours(m.movingTime),
  }));
  const loadData = data.months.map(m => ({
    month: m.month,
    value: m.load,
  }));
  const elevationData = data.months.map(m => ({
    month: m.month,
    value: isImperial ? Math.round(m.elevation * 3.28084) : m.elevation,
  }));

  return (
    <section className="mb-8">
      <h2 className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-3 uppercase tracking-wide">
        12-Month Trends
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <TrendChart
          data={distanceData}
          dataKey="value"
          color="#f97316"
          label="Distance"
          unit={isImperial ? 'mi' : 'km'}
        />
        <TrendChart
          data={timeData}
          dataKey="value"
          color="#22c55e"
          label="Riding Time"
          unit="hrs"
        />
        <TrendChart
          data={loadData}
          dataKey="value"
          color="#a855f7"
          label="Training Load"
          unit="TSS"
        />
        <TrendChart
          data={elevationData}
          dataKey="value"
          color="#0ea5e9"
          label="Elevation"
          unit={isImperial ? 'ft' : 'm'}
        />
      </div>
    </section>
  );
}