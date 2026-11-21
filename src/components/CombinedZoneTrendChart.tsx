'use client';

import { useEffect, useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';

const ZONE_COLORS = [
  '#9ca3af', // Z1 Active Recovery
  '#3b82f6', // Z2 Endurance
  '#22c55e', // Z3 Tempo
  '#eab308', // Z4 Threshold
  '#f97316', // Z5 VO2max
  '#ef4444', // Z6 Anaerobic Capacity
  '#991b1b', // Z7 Neuromuscular Power
];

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
}

function toHours(seconds: number): number {
  return Math.round(seconds / 3600 * 10) / 10;
}

export function CombinedZoneTrendChart({ data }: CombinedZoneTrendChartProps) {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    setIsDark(mediaQuery.matches);
    const handler = (e: MediaQueryListEvent) => setIsDark(e.matches);
    mediaQuery.addEventListener('change', handler);
    return () => mediaQuery.removeEventListener('change', handler);
  }, []);

  const gridColor = isDark ? '#334155' : '#e2e8f0';
  const textColor = isDark ? '#94a3b8' : '#94a3b8';

  const chartData = data.map(d => {
    const point: Record<string, number | string> = { month: d.month };
    for (let i = 0; i < 7; i++) {
      point[`zone${i + 1}`] = toHours(d.combinedZoneTime[i] || 0);
    }
    return point;
  });

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl p-6 shadow-sm border border-slate-200 dark:border-slate-700">
      <h3 className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-4">
        Time in Zones
      </h3>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
            <XAxis
              dataKey="month"
              tick={{ fontSize: 12, fill: textColor }}
              tickLine={false}
              axisLine={{ stroke: gridColor }}
            />
            <YAxis
              tick={{ fontSize: 12, fill: textColor }}
              tickLine={false}
              axisLine={false}
              width={50}
              tickFormatter={(v: number) => `${v}h`}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: isDark ? '#1e293b' : '#f8fafc',
                border: `1px solid ${gridColor}`,
                borderRadius: '8px',
                fontSize: '12px',
                color: isDark ? '#e2e8f0' : '#1e293b',
              }}
              labelStyle={{ fontWeight: 600, marginBottom: '4px' }}
              formatter={(value, name) => {
                const zoneIndex = parseInt(String(name).replace('zone', '')) - 1;
                const zoneLabel = ZONE_LABELS[zoneIndex] || String(name);
                return [`${Number(value).toFixed(1)}h`, zoneLabel];
              }}
            />
            {ZONE_COLORS.map((color, i) => (
              <Bar
                key={i}
                dataKey={`zone${i + 1}`}
                stackId="zones"
                fill={color}
                stroke="none"
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1">
        {ZONE_LABELS.map((label, i) => (
          <div key={i} className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span
              className="inline-block w-3 h-3 rounded-sm"
              style={{ backgroundColor: ZONE_COLORS[i] }}
            />
            {label}
          </div>
        ))}
      </div>
    </div>
  );
}
