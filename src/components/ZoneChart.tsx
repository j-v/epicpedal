'use client';

import { useState } from 'react';
import { Panel } from './Panel';
import { formatDuration } from '@/helpers/units';

type ZoneMode = 'combined' | 'power' | 'hr';

const MODES: { id: ZoneMode; label: string }[] = [
  { id: 'combined', label: 'Combined' },
  { id: 'power', label: 'Power' },
  { id: 'hr', label: 'HR' },
];

interface ZoneChartProps {
  powerZoneTime: number[];
  hrZoneTime: number[];
  combinedZoneTime: number[];
  title?: string;
}

/**
 * Time-in-zones bars with a source switch. "Combined" sums power zones for
 * rides that have power and HR zones for rides that don't
 */
export function ZoneChart({
  powerZoneTime,
  hrZoneTime,
  combinedZoneTime,
  title = 'Time in Zones',
}: ZoneChartProps) {
  const [mode, setMode] = useState<ZoneMode>('combined');

  const zoneTime =
    mode === 'power' ? powerZoneTime :
    mode === 'hr' ? hrZoneTime :
    combinedZoneTime;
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
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
          <span>Total: {formatDuration(totalSeconds)}</span>
          <div className="seg" role="group" aria-label="Zone data source">
            {MODES.map(option => (
              <button
                key={option.id}
                type="button"
                className={`seg-btn whitespace-nowrap ${mode === option.id ? 'active' : ''}`}
                aria-pressed={mode === option.id}
                onClick={() => setMode(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Panel>
  );
}
