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

function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function subtractDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() - days);
  return result;
}

function subtractMonths(date: Date, months: number): Date {
  const result = new Date(date);
  result.setMonth(result.getMonth() - months);
  return result;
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

export function getDateRangeForPreset(preset: DatePreset): DateRange {
  const now = new Date();
  const today = formatDate(now);
  const todayObj = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  switch (preset) {
    case 'today':
      return { startDate: today, endDate: today, preset };
    case 'week':
      return { startDate: formatDate(getStartOfWeek(todayObj)), endDate: today, preset };
    case 'month':
      return { startDate: formatDate(getStartOfMonth(todayObj)), endDate: today, preset };
    case 'year':
      return { startDate: `${now.getFullYear()}-01-01`, endDate: today, preset };
    case 'last7':
      return { startDate: formatDate(subtractDays(todayObj, 6)), endDate: today, preset };
    case 'last30':
      return { startDate: formatDate(subtractDays(todayObj, 29)), endDate: today, preset };
    case 'last90':
      return { startDate: formatDate(subtractDays(todayObj, 89)), endDate: today, preset };
    case 'last12m':
      return { startDate: formatDate(subtractMonths(todayObj, 12)), endDate: today, preset };
    case 'allTime':
      return { startDate: '2020-01-01', endDate: today, preset };
    case 'custom':
      return { startDate: today, endDate: today, preset };
    default:
      return { startDate: formatDate(getStartOfWeek(todayObj)), endDate: today, preset: 'week' };
  }
}

const DateRangeContext = createContext<DateRangeContextType | null>(null);

export function DateRangeProvider({ children }: { children: ReactNode }) {
  const [dateRange, setDateRange] = useState<DateRange>(() => getDateRangeForPreset('week'));

  useEffect(() => {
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
            setDateRange(parsed);
            return;
          }
        } else {
          setDateRange(getDateRangeForPreset(parsed.preset));
          return;
        }
      } catch {
      }
    }
    setDateRange(getDateRangeForPreset('week'));
  }, []);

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