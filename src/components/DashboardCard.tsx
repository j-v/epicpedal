'use client';

interface DashboardCardProps {
  title: string;
  value: string | number | null;
  unit?: string;
  subtitle?: string;
}

export function DashboardCard({
  title,
  value,
  unit,
  subtitle,
}: DashboardCardProps) {
  const displayValue = value ?? '—';

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl p-6 shadow-sm border border-slate-200 dark:border-slate-700">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
          {title}
        </span>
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
    </div>
  );
}
