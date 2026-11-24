'use client';

import { Panel } from './Panel';
import { formatDuration } from '@/helpers/units';

interface ZoneChartProps {
  zoneTime: number[];
  title?: string;
}

export function ZoneChart({ zoneTime, title = 'Time in Zones' }: ZoneChartProps) {
  const totalSeconds = zoneTime.reduce((sum, t) => sum + t, 0);

  return (
    <Panel title={title}>
      <div className="card-body">
        <div className="plot p-4">
          <div className="flex gap-3 h-36">
            {zoneTime.map((time, i) => {
              const percentage = totalSeconds > 0 ? (time / totalSeconds) * 100 : 0;
              return (
                <div
                  key={i}
                  className="flex-1 min-w-0 flex flex-col justify-end items-center gap-1"
                  style={{ height: '100%' }}
                >
                  <div className="text-[11px] font-medium text-ink-2">
                    {formatDuration(time)}
                  </div>
                  <div
                    className={`z${(i % 7) + 1} w-full rounded-t-[6px] transition-all`}
                    style={{ height: `${Math.max(percentage, 2)}%`, minHeight: '2px' }}
                  />
                  <span className="legend-item">{`Z${i + 1}`}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="mt-3 flex justify-between text-xs text-ink-muted">
          <span>Total: {formatDuration(totalSeconds)}</span>
        </div>
      </div>
    </Panel>
  );
}
