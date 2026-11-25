'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

export type DatePreset = 
  | 'today' 
  | 'week' 
  | 'month' 
  | 'year' 
  | 'last7'
  | 'last30'
  | 'last90'
  | 'last12m'
  | 'allTime' 
  | 'custom';

export interface DateRange {
  startDate: string;
  endDate: string;
  preset: DatePreset;
}

interface DateRangeContextType {
  dateRange: DateRange;
  setPreset: (preset: DatePreset) => void;
  setCustomRange: (start: string, end: string) => void;
}

const STORAGE_KEY = 'bike-dashboard-date-range';

// Local date -> "YYYY-MM-DD" in the user's timezone. Shared with the
// ControlStrip so date strings are built in exactly one way.
export function toISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getStartOfWeek(date: Date): Date {
  const result = new Date(date);
  const dayOfWeek = result.getDay();
  const daysToMonday = (dayOfWeek + 6) % 7;
  result.setDate(result.getDate() - daysToMonday);
  return result;
}

function getStartOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

// Calendar-month subtraction with day clamping (Mar 31 - 1mo -> Feb 28/29).
function subtractMonths(date: Date, months: number): Date {
  const targetYear = date.getFullYear();
  const targetMonth = date.getMonth() - months;
  const lastDayOfTarget = new Date(targetYear, targetMonth + 1, 0).getDate();
  return new Date(targetYear, targetMonth, Math.min(date.getDate(), lastDayOfTarget));
}

export function getDateRangeForPreset(preset: DatePreset): DateRange {
  const now = new Date();
  const today = toISODate(now);
  const todayObj = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  switch (preset) {
    case 'today':
      return { startDate: today, endDate: today, preset };
    case 'week':
      return { startDate: toISODate(getStartOfWeek(todayObj)), endDate: today, preset };
    case 'month':
      return { startDate: toISODate(getStartOfMonth(todayObj)), endDate: today, preset };
    case 'year':
      return { startDate: `${now.getFullYear()}-01-01`, endDate: today, preset };
    // Rolling windows are inclusive: today plus the previous n-1 days.
    case 'last7':
      return { startDate: toISODate(addDays(todayObj, -6)), endDate: today, preset };
    case 'last30':
      return { startDate: toISODate(addDays(todayObj, -29)), endDate: today, preset };
    case 'last90':
      return { startDate: toISODate(addDays(todayObj, -89)), endDate: today, preset };
    case 'last12m':
      return { startDate: toISODate(subtractMonths(todayObj, 12)), endDate: today, preset };
    case 'allTime':
      return { startDate: '2020-01-01', endDate: today, preset };
    // Unknown values fall back to the app default: YTD.
    default:
      return { startDate: `${now.getFullYear()}-01-01`, endDate: today, preset: 'year' };
  }
}

// Reads localStorage during state initialization. Hydration-safe only
// because the dashboard renders a loading gate until its first fetch
// resolves — nothing below this provider consumes dateRange in the
// server-rendered HTML. If the loading gate is ever replaced with inline
// skeleton content, stored values must instead be applied post-mount.
function getInitialDateRange(): DateRange {
  if (typeof window === 'undefined') {
    return getDateRangeForPreset('year');
  }
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored) {
    try {
      const parsed = JSON.parse(stored) as DateRange;
      if (parsed.preset === 'custom') {
        const start = new Date(parsed.startDate + 'T00:00:00');
        const end = new Date(parsed.endDate + 'T00:00:00');
        const now = new Date();
        now.setHours(23, 59, 59, 999);
        if (start <= end && end <= now) {
          return parsed;
        }
      } else {
        return getDateRangeForPreset(parsed.preset);
      }
    } catch {
    }
  }
  // No stored range (or a corrupt one): YTD.
  return getDateRangeForPreset('year');
}

// The trends window: the selected range for allTime/custom, the trailing
// 12 months for every other preset (deliberate — the charts keep their
// context even when the stats range is narrow).
export function getTrendsRange(dateRange: DateRange) {
  if (dateRange.preset === 'allTime' || dateRange.preset === 'custom') {
    return { startDate: dateRange.startDate, endDate: dateRange.endDate };
  }
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(now.getFullYear(), now.getMonth() - 12, now.getDate());
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { startDate: iso(start), endDate: iso(end) };
}

const DateRangeContext = createContext<DateRangeContextType | null>(null);

export function DateRangeProvider({ children }: { children: ReactNode }) {
  const [dateRange, setDateRange] = useState<DateRange>(getInitialDateRange);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dateRange));
  }, [dateRange]);

  const setPreset = (preset: DatePreset) => {
    setDateRange(getDateRangeForPreset(preset));
  };

  const setCustomRange = (start: string, end: string) => {
    const startDate = new Date(start + 'T00:00:00');
    const endDate = new Date(end + 'T00:00:00');
    const now = new Date();
    now.setHours(23, 59, 59, 999);

    if (startDate <= endDate && endDate <= now) {
      setDateRange({ startDate: start, endDate: end, preset: 'custom' });
    }
  };

  return (
    <DateRangeContext.Provider value={{ dateRange, setPreset, setCustomRange }}>
      {children}
    </DateRangeContext.Provider>
  );
}

export function useDateRange(): DateRangeContextType {
  const context = useContext(DateRangeContext);
  if (!context) {
    throw new Error('useDateRange must be used within a DateRangeProvider');
  }
  return context;
}