'use client';

interface TimePeriodTabsProps {
  activePeriod: string;
  onPeriodChange: (period: string) => void;
}

const periods = [
  { id: 'day', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'year', label: 'Year to Date' },
];

export function TimePeriodTabs({
  activePeriod,
  onPeriodChange,
}: TimePeriodTabsProps) {
  return (
    <div className="flex gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
      {periods.map((period) => (
        <button
          key={period.id}
          onClick={() => onPeriodChange(period.id)}
          className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
            activePeriod === period.id
              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          {period.label}
        </button>
      ))}
    </div>
  );
}
