'use client';

import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Panel } from './Panel';

interface TrendChartProps {
  data: { month: string; [key: string]: string | number }[];
  dataKey: string;
  color: string;
  label: string;
  unit: string;
  subtitle?: string;
  /** False until the page's gate opens — the console's opening print
   *  owns the main thread first. Until then the frame shows the CSS
   *  loading idiom (globals.css, .epic-chart:not(:has(svg))). */
  build: boolean;
}

export function TrendChart({ data, dataKey, color, label, unit, subtitle, build }: TrendChartProps) {
  return (
    <Panel title={label}>
      <div className="card-body">
        <div className="chart-sub mb-3">
          {subtitle || 'Past 12 months'}
        </div>
        <div className="plot p-2">
          <div className="epic-chart h-64">
            {build && (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis
                    dataKey="month"
                    tickLine={false}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={50}
                  />
                  <Tooltip
                    contentStyle={{
                      background: 'var(--panel-bg-top)',
                      border: '1px solid var(--panel-border)',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: 'var(--text-primary)',
                    }}
                    labelStyle={{ fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)' }}
                    formatter={(value) => [`${Number(value).toLocaleString()} ${unit}`, label]}
                  />
                  <Line
                    type="monotone"
                    dataKey={dataKey}
                    isAnimationActive={false}
                    stroke={color}
                    strokeWidth={2}
                    dot={{ fill: color, strokeWidth: 0, r: 4 }}
                    activeDot={{ r: 6, fill: color }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </Panel>
  );
}
