'use client';

import { memo, useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { Panel } from './Panel';
import { usePrefersDark } from '@/helpers/usePrefersDark';
import { LIGHT_ZONE_COLORS, DARK_ZONE_COLORS } from '@/helpers/zone-palette';

const ZONE_LABELS = [
  'Z1 Active Recovery',
  'Z2 Endurance',
  'Z3 Tempo',
  'Z4 Threshold',
  'Z5 VO2max',
  'Z6 Anaerobic',
  'Z7 Neuromuscular',
];

interface CombinedZoneTrendChartProps {
  data: {
    month: string;
    combinedZoneTime: number[];
  }[];
  /** False until the page's gate opens — the console's opening print
   *  owns the main thread first. Until then show loading message */
  build: boolean;
}

function toHours(seconds: number): number {
  return Math.round(seconds / 3600 * 10) / 10;
}

export const CombinedZoneTrendChart = memo(function CombinedZoneTrendChart({ data, build }: CombinedZoneTrendChartProps) {
  const isDark = usePrefersDark();
  const zoneColors = isDark ? DARK_ZONE_COLORS : LIGHT_ZONE_COLORS;

  const chartData = useMemo(() => data.map(d => {
    const point: Record<string, number | string> = { month: d.month };
    for (let i = 0; i < 7; i++) {
      point[`zone${i + 1}`] = toHours(d.combinedZoneTime[i] || 0);
    }
    return point;
  }), [data]);

  return (
    <Panel title="Time in Zones">
      <div className="card-body">
        <div className="plot p-2">
          <div className="epic-chart h-64">
            {build && (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis
                    dataKey="month"
                    tickLine={false}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={50}
                    tickFormatter={(v: number) => `${v}h`}
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--grid-line)' }}
                    contentStyle={{
                      background: 'var(--panel-bg-top)',
                      border: '1px solid var(--panel-border)',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: 'var(--text-primary)',
                    }}
                    labelStyle={{ fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)' }}
                    formatter={(value, name) => {
                      const zoneIndex = parseInt(String(name).replace('zone', '')) - 1;
                      const zoneLabel = ZONE_LABELS[zoneIndex] || String(name);
                      return [`${Number(value).toFixed(1)}h`, zoneLabel];
                    }}
                  />
                  {zoneColors.map((color, i) => (
                    <Bar
                      key={i}
                      dataKey={`zone${i + 1}`}
                      stackId="zones"
                      isAnimationActive={false}
                      fill={color}
                      stroke="none"
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1.5">
          {ZONE_LABELS.map((label, i) => (
            <div key={i} className="legend-item">
              <span className={`legend-swatch z${i + 1}`} />
              {label}
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
});
