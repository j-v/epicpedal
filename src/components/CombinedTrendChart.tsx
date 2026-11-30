'use client';

import { memo, useCallback, useMemo, useState, type CSSProperties } from 'react';
import {
  CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer,
  XAxis, YAxis, type DotItemDotProps,
} from 'recharts';
import { Panel } from './Panel';
import { indexSeries } from '@/helpers/trend-index';

export interface TrendSeries {
  key: string;
  label: string;
  unit: string;
}

interface CombinedTrendChartProps {
  data: { month: string; [key: string]: string | number }[];
  series: TrendSeries[];
  /** Colors live outside `series`: a theme switch swaps this object without
   *  changing the series identity (and the index memo keyed on it). */
  colors: Record<string, string>;
  subtitle?: string;
  /** False until the page's gate opens — the console's opening print
   *  owns the main thread first. Until then show the CSS loading idiom. */
  build: boolean;
}

function formatNative(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

/** The readout shows native units; a missing or non-finite value is a gap,
 *  never the literal string "NaN". */
function formatReadout(value: string | number | null | undefined): string {
  if (value == null) return '—';
  const n = Number(value);
  return Number.isFinite(n) ? formatNative(n) : '—';
}

/** Tiny eye / eye-off glyph: a familiar affordance that the row is a
 *  visibility toggle, readable even in the console's mono type. */
function VisibilityGlyph({ off }: { off: boolean }) {
  return (
    <svg
      className="trend-row__eye"
      viewBox="0 0 16 16"
      width="12"
      height="12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      aria-hidden="true"
    >
      <path d="M1.5 8s2.5-4 6.5-4 6.5 4 6.5 4-2.5 4-6.5 4-6.5-4-6.5-4Z" />
      <circle cx="8" cy="8" r="1.7" />
      {off && <path d="M2 14 14 2" />}
    </svg>
  );
}

export const CombinedTrendChart = memo(function CombinedTrendChart({
  data, series, colors, subtitle, build,
}: CombinedTrendChartProps) {
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  // "Current" month starts at the first month of the series and is always
  // marked on the plot. Hovering the plot moves it; arrows step it; leaving
  // the plot keeps the last month selected so the readout stays legible.
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);

  const indexedData = useMemo(
    () => indexSeries(data, series.map(s => s.key)),
    [data, series],
  );

  // A missing/stale selection falls back to the first month, so the
  // readout and the plot marker always agree.
  const activeIndex = Math.max(0, data.findIndex(row => row.month === selectedMonth));
  const activeMonth = data[activeIndex]?.month ?? null;
  const activeRow = data[activeIndex];

  const stepMonth = (delta: number) => {
    const next = data[Math.min(data.length - 1, Math.max(0, activeIndex + delta))];
    if (next) setSelectedMonth(next.month);
  };

  // Mouse, finger tap and finger drag all drive the same selected month.
  // Stable across renders so Recharts does not get a new handler identity
  // on every internal state change.
  const selectFromChart = useCallback((label: string | number | undefined) => {
    if (label != null) setSelectedMonth(String(label));
  }, []);
  const handleChartActive = useCallback(
    (state: { activeLabel?: string | number }) => selectFromChart(state.activeLabel),
    [selectFromChart],
  );

  // One dot renderer for all lines: recharts passes each point's `dataKey`,
  // so color comes from the prop instead of a per-Line closure. It only
  // changes when the active month or the palette actually changes.
  const renderDot = useCallback((props: DotItemDotProps) => {
    const { cx, cy, payload } = props;
    if (cx == null || cy == null) return null;
    const color = colors[String(props.dataKey)];
    const isActive = payload?.month === activeMonth;
    return (
      <g>
        {isActive && (
          <circle cx={cx} cy={cy} r={9} fill={color} fillOpacity={0.2} />
        )}
        <circle cx={cx} cy={cy} r={isActive ? 5.5 : 3} fill={color} />
      </g>
    );
  }, [activeMonth, colors]);

  return (
    <Panel title="Trend Comparison">
      <div className="card-body">
        <div className="chart-sub mb-3">{subtitle || 'Past 12 months'}</div>
        <div className="plot p-2">
          <div className="epic-chart h-80" style={{ touchAction: 'pan-y' }}>
            {build && (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={indexedData}
                  margin={{ top: 5, right: 20, bottom: 5, left: 0 }}
                  onMouseMove={handleChartActive}
                  onTouchStart={handleChartActive}
                  onTouchMove={handleChartActive}
                >
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="month" tickLine={false} />
                  <YAxis hide domain={[0, 'auto']} />
                  <ReferenceLine y={100} stroke="#888888" strokeOpacity={0.45} strokeDasharray="4 4" />
                  {activeMonth && (
                    <ReferenceLine x={activeMonth} stroke="#888888" strokeOpacity={0.5} />
                  )}
                  {series.map(s => (
                    <Line
                      key={s.key}
                      type="monotone"
                      dataKey={s.key}
                      name={s.label}
                      hide={!!hidden[s.key]}
                      isAnimationActive={false}
                      stroke={colors[s.key]}
                      strokeWidth={2}
                      // Pin the hover-style dot to the active month so the
                      // readout, marker line, and highlighted points agree.
                      dot={renderDot}
                      activeDot={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Tooltip-to-readout: one month at a time, always visible. Each
            series gets its own row — name and unit left, value right — and
            the whole row toggles that line. */}
        <div className="trend-readout">
          <div className="trend-readout__nav">
            <button
              type="button"
              className="trend-readout__step"
              aria-label="Previous month"
              disabled={activeIndex <= 0}
              onClick={() => stepMonth(-1)}
            >
              ◀
            </button>
            <span className="trend-readout__month">{activeMonth ?? '—'}</span>
            <button
              type="button"
              className="trend-readout__step"
              aria-label="Next month"
              disabled={activeIndex >= data.length - 1}
              onClick={() => stepMonth(1)}
            >
              ▶
            </button>
          </div>
          <div className="trend-rows" aria-label="Toggle trend series">
            {series.map(s => {
              const isVisible = !hidden[s.key];
              // Gaps in the plot read as a dash, not a stale native number.
              const plotted = indexedData[activeIndex]?.[s.key];
              return (
                <button
                  key={s.key}
                  type="button"
                  className="trend-row"
                  aria-pressed={isVisible}
                  aria-label={`${isVisible ? 'Hide' : 'Show'} ${s.label}`}
                  title={`${isVisible ? 'Hide' : 'Show'} ${s.label}`}
                  onClick={() => setHidden(prev => ({ ...prev, [s.key]: isVisible }))}
                >
                  <span
                    className="trend-row__mark"
                    style={{ '--mark-color': colors[s.key] } as CSSProperties}
                  />
                  <span className="trend-row__label">{s.label}</span>
                  <span className="trend-row__unit">{s.unit}</span>
                  <span className="trend-row__value">
                    {plotted == null ? '—' : formatReadout(activeRow?.[s.key])}
                  </span>
                  <VisibilityGlyph off={!isVisible} />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Panel>
  );
});
