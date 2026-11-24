'use client';

interface TrainingLoadCardProps {
  ctl: number | null;
  atl: number | null;
  tsb: number | null;
}

// TSB (Form) interpretation thresholds.
const TSB_LABELS: [number, string][] = [
  [20, 'Transition'],
  [5, 'Fresh'],
  [-10, 'Neutral'],
  [-30, 'Optimal'],
];
const TSB_LABEL_DEFAULT = 'High Risk';

// Tailwind classes per TSB band, mirroring the labels above.
const TSB_COLORS: [number, string][] = [
  [20, 'text-yellow-600 dark:text-yellow-400'],
  [5, 'text-blue-600 dark:text-blue-400'],
  [-10, 'text-orange-600 dark:text-orange-400'],
  [-30, 'text-green-600 dark:text-green-400'],
];
const TSB_COLOR_DEFAULT = 'text-red-600 dark:text-red-400';

export function TrainingLoadCard({ ctl, atl, tsb }: TrainingLoadCardProps) {
  const labelFor = (tsb: number | null) => {
    if (tsb === null) return '—';
    for (const [threshold, label] of TSB_LABELS) {
      if (tsb > threshold) return label;
    }
    return TSB_LABEL_DEFAULT;
  };

  const colorFor = (tsb: number | null) => {
    if (tsb === null) return 'text-slate-500';
    for (const [threshold, color] of TSB_COLORS) {
      if (tsb > threshold) return color;
    }
    return TSB_COLOR_DEFAULT;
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
          <div className={`text-2xl font-bold ${colorFor(tsb)}`}>
            {tsb ?? '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            TSB ({labelFor(tsb)})
          </div>
        </div>
      </div>
    </div>
  );
}
