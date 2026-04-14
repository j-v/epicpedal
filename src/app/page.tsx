'use client';

import { useState, useEffect } from 'react';
import { TimePeriodTabs } from '@/components/TimePeriodTabs';
import { DashboardCard, TrainingLoadCard, ZoneChart } from '@/components/DashboardCard';

interface DashboardData {
  day: PeriodStats;
  week: PeriodStats;
  month: PeriodStats;
  year: PeriodStats;
  latestActivity: Activity | null;
}

interface PeriodStats {
  period: string;
  distance: number;
  elevation: number;
  load: number;
  movingTime: number;
  ctl: number | null;
  atl: number | null;
  tsb: number | null;
  zoneTime: number[];
  activityCount: number;
}

interface Activity {
  id: string;
  name: string;
  date: string;
  distance: number;
  movingTime: number;
  elevation: number;
  load: number;
  type: string;
}

function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function formatDistance(meters: number): string {
  return (meters / 1000).toFixed(1);
}

export default function Dashboard() {
  const [activePeriod, setActivePeriod] = useState('week');
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    async function fetchData() {
      try {
        setLoading(true);
        const res = await fetch('/api/dashboard', {
          signal: controller.signal,
          cache: 'no-store',
        });
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error(`HTTP ${res.status}: Failed to fetch data`);
        const json = await res.json();
        setData(json);
        setError(null);
      } catch (err) {
        clearTimeout(timeoutId);
        if (err instanceof Error && err.name === 'AbortError') {
          setError('Request timed out. Please try again.');
        } else {
          setError(err instanceof Error ? err.message : 'Unknown error');
        }
      } finally {
        setLoading(false);
      }
    }
    fetchData();

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
        <div className="text-slate-500 dark:text-slate-400">Loading...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
        <div className="text-red-500">Error: {error}</div>
      </div>
    );
  }

  if (!data) return null;

  const stats = data[activePeriod as keyof DashboardData] as PeriodStats;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
      <div className="max-w-6xl mx-auto px-4 py-8">
        <header className="mb-8">
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white mb-2">
            Bike Dashboard
          </h1>
          <p className="text-slate-500 dark:text-slate-400">
            Your training stats from intervals.icu
          </p>
        </header>

        {data.latestActivity && (
          <section className="mb-8">
            <h2 className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-3 uppercase tracking-wide">
              Most Recent Ride
            </h2>
              <a
                href={`https://intervals.icu/activities/${data.latestActivity.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="block bg-gradient-to-r from-orange-500 to-red-500 rounded-xl p-6 text-white hover:opacity-90 transition-opacity"
              >
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div>
                    <h3 className="text-xl font-bold mb-1">
                      {data.latestActivity.name}
                    </h3>
                    <p className="text-white/80">
                      {formatDate(data.latestActivity.date)} • {data.latestActivity.type}
                    </p>
                  </div>
                  <div className="flex gap-6">
                    <div>
                      <div className="text-2xl font-bold">
                        {formatDistance(data.latestActivity.distance)} km
                      </div>
                      <div className="text-sm text-white/80">Distance</div>
                    </div>
                    <div>
                      <div className="text-2xl font-bold">
                        {formatDuration(data.latestActivity.movingTime)}
                      </div>
                      <div className="text-sm text-white/80">Duration</div>
                    </div>
                    <div>
                      <div className="text-2xl font-bold">
                        {Math.round(data.latestActivity.elevation)} m
                      </div>
                      <div className="text-sm text-white/80">Elevation</div>
                    </div>
                  </div>
                </div>
              </a>
            </section>
          )}

          <section className="mb-8">
            <TrainingLoadCard
              ctl={stats.ctl}
              atl={stats.atl}
              tsb={stats.tsb}
            />
          </section>

          <section className="mb-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-3 uppercase tracking-wide">
                Training Stats
              </h2>
              <TimePeriodTabs
                activePeriod={activePeriod}
                onPeriodChange={setActivePeriod}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              <DashboardCard
                title="Distance"
                value={stats.distance}
                unit="km"
                subtitle={`${stats.activityCount} activities`}
              />
              <DashboardCard
                title="Elevation"
                value={stats.elevation}
                unit="m"
              />
              <DashboardCard
                title="Training Load"
                value={stats.load}
                unit="tss"
              />
              <DashboardCard
                title="Avg Speed"
                value={
                  stats.distance && stats.movingTime
                    ? (stats.distance / (stats.movingTime / 3600)).toFixed(1)
                    : null
                }
                unit="km/h"
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-1 gap-6">
              <ZoneChart zoneTime={stats.zoneTime} />
            </div>
          </section>

        <section className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-8">
          <div className="text-center p-4 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
            <div className="text-2xl font-bold text-slate-900 dark:text-white">
              {data.day.distance}
            </div>
            <div className="text-sm text-slate-500 dark:text-slate-400">Today (km)</div>
          </div>
          <div className="text-center p-4 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
            <div className="text-2xl font-bold text-slate-900 dark:text-white">
              {data.week.distance}
            </div>
            <div className="text-sm text-slate-500 dark:text-slate-400">This Week (km)</div>
          </div>
          <div className="text-center p-4 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
            <div className="text-2xl font-bold text-slate-900 dark:text-white">
              {data.month.distance}
            </div>
            <div className="text-sm text-slate-500 dark:text-slate-400">This Month (km)</div>
          </div>
          <div className="text-center p-4 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
            <div className="text-2xl font-bold text-slate-900 dark:text-white">
              {data.year.distance}
            </div>
            <div className="text-sm text-slate-500 dark:text-slate-400">YTD (km)</div>
          </div>
        </section>
      </div>
    </div>
  );
}
