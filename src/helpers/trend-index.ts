/** One month of native values; `month` is the shared X-axis category. */
export interface TrendSourceRow {
  month: string;
  [key: string]: string | number;
}

export type IndexedTrendRow = Record<string, string | number | null>;

/**
 * Rebase each series to 100 at its first active month. Zero months
 * (partial months, no rides yet) cannot be a denominator, so they are
 * skipped as a baseline and kept as gaps until activity starts.
 *
 * Pure and free of chart/theme concerns so the baseline and gap rules
 * can be tested on their own.
 */
export function indexSeries(
  data: readonly TrendSourceRow[],
  keys: readonly string[],
): IndexedTrendRow[] {
  const baselines = new Map<string, number>();
  for (const key of keys) {
    const firstActive = data.find(row => Number(row[key]) > 0);
    baselines.set(key, firstActive ? Number(firstActive[key]) : 0);
  }

  return data.map(row => {
    const point: IndexedTrendRow = { month: row.month };
    for (const key of keys) {
      const base = baselines.get(key) ?? 0;
      const value = Number(row[key]);
      point[key] = base > 0 && Number.isFinite(value)
        ? Math.round(value / base * 1000) / 10
        : null;
    }
    return point;
  });
}
