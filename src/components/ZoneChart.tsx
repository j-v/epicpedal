'use client';

import { ZONE_COLORS } from '@/helpers/zone-palette';
import { formatDuration } from '@/helpers/units';

interface ZoneChartProps {
  zoneTime: number[];
  title?: string;
}

export function ZoneChart({ zoneTime, title = 'Time in Zones' }: ZoneChartProps) {
  const totalSeconds = zoneTime.reduce((sum, t) => sum + t, 0);

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl p-6 shadow-sm border border-slate-200 dark:border-slate-700">
      <h3 className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-4">
        {title}
      </h3>
      <div className="flex gap-2 h-32">
        {zoneTime.map((time, i) => {
          const percentage = totalSeconds > 0 ? (time / totalSeconds) * 100 : 0;
          return (
            <div key={i} className="flex-1 flex flex-col justify-end items-center gap-1" style={{ height: '100%' }}>
              <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
                {formatDuration(time)}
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
        <span>Total: {formatDuration(totalSeconds)}</span>
      </div>
    </div>
  );
}
