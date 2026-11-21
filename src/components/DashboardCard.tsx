'use client';

import { ReactNode } from 'react';

interface DashboardCardProps {
  title: string;
  value: string | number | null;
  unit?: string;
  subtitle?: string;
  icon?: ReactNode;
  trend?: 'up' | 'down' | 'neutral';
  trendValue?: string;
}

export function DashboardCard({
  title,
  value,
  unit,
  subtitle,
  icon,
  trend,
  trendValue,
}: DashboardCardProps) {
  const displayValue = value ?? '—';

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl p-6 shadow-sm border border-slate-200 dark:border-slate-700">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
          {title}
        </span>
        {icon && <span className="text-slate-400">{icon}</span>}
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-3xl font-bold text-slate-900 dark:text-white">
          {displayValue}
        </span>
        {unit && (
          <span className="text-lg text-slate-500 dark:text-slate-400">{unit}</span>
        )}
      </div>
      {subtitle && (
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          {subtitle}
        </p>
      )}
      {trend && trendValue && (
        <div className="flex items-center gap-1 mt-2">
          <span
            className={`text-sm font-medium ${
              trend === 'up'
                ? 'text-green-600 dark:text-green-400'
                : trend === 'down'
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-500'
            }`}
          >
            {trend === 'up' ? '↑' : trend === 'down' ? '↓' : '→'}{' '}
            {trendValue}
          </span>
        </div>
      )}
    </div>
  );
}

interface TrainingLoadCardProps {
  ctl: number | null;
  atl: number | null;
  tsb: number | null;
}

export function TrainingLoadCard({ ctl, atl, tsb }: TrainingLoadCardProps) {
  const getTsgLabel = (tsb: number | null) => {
    if (tsb === null) return '—';
    if (tsb > 20) return 'Transition'; // Updated
    if (tsb > 5) return 'Fresh'; // Updated
    if (tsb > -10) return 'Neutral'; // Updated (Grey zone)
    if (tsb > -30) return 'Optimal'; // Updated
    return 'High Risk'; // Updated
  };

  const getTsgColor = (tsb: number | null) => {
    if (tsb === null) return 'text-slate-500';
    if (tsb > 20) return 'text-yellow-600 dark:text-yellow-400';
    if (tsb > 5) return 'text-blue-600 dark:text-blue-400';
    if (tsb > -10) return 'text-orange-600 dark:text-orange-400'; 
    if (tsb > -30) return 'text-green-600 dark:text-green-400';
    return 'text-red-600 dark:text-red-400';
  };

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl p-6 shadow-sm border border-slate-200 dark:border-slate-700">
      <h3 className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-4">
        Training Load
      </h3>
      <div className="grid grid-cols-3 gap-4">
        <div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white">
            {ctl ?? '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">CTL (Fitness)</div>
        </div>
        <div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white">
            {atl ?? '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">ATL (Fatigue)</div>
        </div>
        <div>
          <div className={`text-2xl font-bold ${getTsgColor(tsb)}`}>
            {tsb ?? '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            TSB ({getTsgLabel(tsb)})
          </div>
        </div>
      </div>
    </div>
  );
}

interface ZoneChartProps {
  zoneTime: number[];
  title?: string;
}

const ZONE_COLORS = [
  '#9ca3af', // Z1
  '#3b82f6', // Z2
  '#22c55e', // Z3
  '#eab308', // Z4
  '#f97316', // Z5
  '#ef4444', // Z6
  '#991b1b', // Z7
];

export function ZoneChart({ zoneTime, title = 'Time in Zones' }: ZoneChartProps) {
  const totalSeconds = zoneTime.reduce((sum, t) => sum + t, 0);

  const formatTime = (seconds: number) => {
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    if (hours > 0) return `${hours}h ${mins}m`;
    return `${mins}m`;
  };

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl p-6 shadow-sm border border-slate-200 dark:border-slate-700">
      <h3 className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-4">
        {title}
      </h3>
      <div className="flex items-end gap-2 h-32" style={{ minHeight: '128px' }}>
        {zoneTime.map((time, i) => {
          const percentage = totalSeconds > 0 ? (time / totalSeconds) * 100 : 0;
          return (
            <div key={i} className="flex-1 flex flex-col justify-end items-center gap-1" style={{ height: '100%' }}>
              <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
                {formatTime(time)}
              </div>
              <div
                className="w-full rounded-t transition-all"
                style={{ height: `${Math.max(percentage, 2)}%`, minHeight: '2px', backgroundColor: ZONE_COLORS[i % ZONE_COLORS.length] }}
              />
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {`Z${i + 1}`}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-4 flex justify-between text-xs text-slate-500 dark:text-slate-400">
        <span>Total: {formatTime(totalSeconds)}</span>
      </div>
    </div>
  );
}
