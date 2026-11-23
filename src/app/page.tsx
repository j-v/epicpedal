'use client';

import { useState, useEffect } from 'react';
import { DateRangeSelector } from '@/components/DateRangeSelector';
import { DashboardCard, TrainingLoadCard, ZoneChart } from '@/components/DashboardCard';
import { TrendsSection } from '@/components/TrendsSection';
import { useSettings } from '@/components/SettingsContext';
import { useDateRange, type DateRange } from '@/components/DateRangeContext';
import { SettingsDialog } from '@/components/SettingsDialog';
import type { RideFilter } from '@/lib/activity-stats';

interface LatestActivity {
  id: string;
  name: string;
  date: string;
  distance: number;
  movingTime: number;
  elevation: number;
  load: number;
  type: string;
}

// Always-current athlete data, independent of the selected date range.
interface AthleteData {
  wellness: { ctl: number | null; atl: number | null; tsb: number | null } | null;
  latestActivity: LatestActivity | null;
}

interface PeriodStats {
  distance: number;
  elevation: number;
  load: number;
  movingTime: number;
  activityCount: number;
  zoneTime: number[];
  hrZoneTime: number[];
  calories: number;
  avgPower: number | null;
}

export interface MonthEntry {
  month: string;
  distance: number;
  elevation: number;
  load: number;
  movingTime: number;
  activityCount: number;
  combinedZoneTime: number[];
}

interface RangeData {
  stats: PeriodStats;
  months: MonthEntry[];
  periodLabel: string;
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

// The trends window: the selected range for allTime/custom, the trailing
// 12 months for every other preset (deliberate — the charts keep their
// context even when the stats range is narrow).
function getTrendsRange(dateRange: DateRange) {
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

function rangeUrl(dateRange: DateRange, rideFilter: RideFilter, refresh = false) {
  const trends = getTrendsRange(dateRange);
  const params = new URLSearchParams({
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
    trendsStartDate: trends.startDate,
    trendsEndDate: trends.endDate,
    filter: rideFilter,
  });
  if (refresh) params.set('refresh', 'true');
  return `/api/range?${params.toString()}`;
}

export default function Dashboard() {
  const { dateRange } = useDateRange();
  const { unitSystem, rideFilter, setRideFilter } = useSettings();

  const [athlete, setAthlete] = useState<AthleteData | null>(null);
  const [data, setData] = useState<RangeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Athlete data: fetched on mount and when the ride filter changes; never
  // on date range changes (range-independent by design).
  useEffect(() => {
    let mounted = true;
    async function fetchAthlete() {
      try {
        const res = await fetch(`/api/athlete?filter=${rideFilter}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (mounted) setAthlete(json);
      } catch {
        // Keep whatever athlete data we already have.
      }
    }
    fetchAthlete();
    return () => {
      mounted = false;
    };
  }, [rideFilter]);

  // Range data: stats + trend months for the selected range.
  useEffect(() => {
    let mounted = true;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    async function fetchData() {
      try {
        const res = await fetch(rangeUrl(dateRange, rideFilter), { signal: controller.signal });
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error(`HTTP ${res.status}: Failed to fetch data`);
        const json = await res.json();
        if (mounted) {
          setData(json);
          setError(null);
        }
      } catch (err) {
        clearTimeout(timeoutId);
        if (!mounted || (err instanceof Error && err.name === 'AbortError')) return;
        setError(err instanceof Error ? err.message : 'Unknown error');
      } finally {
        if (mounted) setLoading(false);
      }
    }
    setLoading(true);
    fetchData();

    return () => {
      mounted = false;
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [dateRange, rideFilter]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      const [athleteRes, rangeRes] = await Promise.all([
        fetch(`/api/athlete?filter=${rideFilter}&refresh=true`),
        fetch(rangeUrl(dateRange, rideFilter, true)),
      ]);
      if (athleteRes.ok) setAthlete(await athleteRes.json());
      if (rangeRes.ok) {
        setData(await rangeRes.json());
        setError(null);
      }
    } catch {
    } finally {
      setRefreshing(false);
    }
  }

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

  const stats = data.stats;
  const latest = athlete?.latestActivity;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 overflow-x-hidden">
      <div className="max-w-6xl mx-auto px-4 py-8">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold text-slate-900 dark:text-white mb-2">
              Cyclepoop
            </h1>
            <p className="text-slate-500 dark:text-slate-400">
              Your training stats from intervals.icu
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg mr-2">
              {(['all', 'indoor', 'outdoor'] as RideFilter[]).map((filter) => (
                <button
                  key={filter}
                  onClick={() => setRideFilter(filter)}
                  className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                    rideFilter === filter
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {filter.charAt(0).toUpperCase() + filter.slice(1)}
                </button>
              ))}
            </div>
            <button
              onClick={() => setSettingsOpen(true)}
              className="p-2 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
              aria-label="Settings"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </button>
            <button
              onClick={handleRefresh}
              disabled={loading || refreshing}
              className="p-2 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 transition-colors disabled:opacity-50"
              aria-label="Refresh"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className={`h-6 w-6 ${refreshing ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
            </button>
          </div>
        </header>

        {latest && (
          <section className="mb-8">
            <h2 className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-3 uppercase tracking-wide">
              Most Recent Ride
            </h2>
              <a
                href={`https://intervals.icu/activities/${latest.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="block bg-gradient-to-r from-orange-500 to-red-500 rounded-xl p-6 text-white hover:opacity-90 transition-opacity"
              >
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div>
                    <h3 className="text-xl font-bold mb-1">
                      {latest.name}
                    </h3>
                    <p className="text-white/80">
                      {formatDate(latest.date)} • {latest.type}
                    </p>
                  </div>
                  <div className="flex gap-6">
                    <div>
                      <div className="text-2xl font-bold">
                        {(unitSystem === 'imperial' ? latest.distance * 0.621371 : latest.distance).toFixed(1)} {unitSystem === 'imperial' ? 'mi' : 'km'}
                      </div>
                      <div className="text-sm text-white/80">Distance</div>
                    </div>
                    <div>
                      <div className="text-2xl font-bold">
                        {formatDuration(latest.movingTime)}
                      </div>
                      <div className="text-sm text-white/80">Duration</div>
                    </div>
                    <div>
                      <div className="text-2xl font-bold">
                        {unitSystem === 'imperial' ? Math.round(latest.elevation * 3.28084) : Math.round(latest.elevation)} {unitSystem === 'imperial' ? 'ft' : 'm'}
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
            ctl={athlete?.wellness?.ctl ?? null}
            atl={athlete?.wellness?.atl ?? null}
            tsb={athlete?.wellness?.tsb ?? null}
          />
        </section>

        <section className="mb-8">
          <DateRangeSelector />
        </section>

        <section className="mb-8">
          <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-3 uppercase tracking-wide">
                  Training Stats
                </h2>
                <p className="text-sm text-slate-400 dark:text-slate-500">
                  {data.periodLabel}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              {(() => {
                const isImperial = unitSystem === 'imperial';
                const distanceUnit = isImperial ? 'mi' : 'km';
                const elevationUnit = isImperial ? 'ft' : 'm';
                const speedUnit = isImperial ? 'mph' : 'km/h';
                const displayDistance = isImperial
                  ? stats.distance * 0.621371
                  : stats.distance;
                const displayElevation = isImperial
                  ? stats.elevation * 3.28084
                  : stats.elevation;
                const avgSpeedMPS =
                  stats.distance && stats.movingTime
                    ? stats.distance / (stats.movingTime / 3600)
                    : null;
                const avgSpeedKPHR = (avgSpeedMPS ?? 0);
                const displaySpeed = isImperial
                  ? avgSpeedKPHR * 0.621371
                  : avgSpeedKPHR;

                return (
                  <>
                    <DashboardCard
                      title="Distance"
                      value={displayDistance.toFixed(1)}
                      unit={distanceUnit}
                      subtitle={`${stats.activityCount} activities`}
                    />
                    <DashboardCard
                      title="Elevation"
                      value={displayElevation.toFixed(0)}
                      unit={elevationUnit}
                    />
                    <DashboardCard
                      title="Training Load"
                      value={stats.load}
                      unit="tss"
                    />
                    <DashboardCard
                      title="Avg Speed"
                      value={avgSpeedMPS ? displaySpeed.toFixed(1) : null}
                      unit={speedUnit}
                    />
                    <DashboardCard
                      title="Total riding time"
                      value={formatDuration(stats.movingTime)}
                    />
                    <DashboardCard
                      title="Calories"
                      value={stats.calories > 0 ? stats.calories.toLocaleString() : null}
                      unit="kcal"
                    />
                    <DashboardCard
                      title="Avg Power"
                      value={stats.avgPower?.toString() ?? null}
                      unit="w"
                    />
                  </>
                );
              })()}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ZoneChart zoneTime={stats.zoneTime} title="Power Zones" />
              <ZoneChart zoneTime={stats.hrZoneTime} title="Heart Rate Zones" />
            </div>
          </section>

          <TrendsSection
            months={data.months}
            preset={dateRange.preset}
            startDate={dateRange.startDate}
            endDate={dateRange.endDate}
          />
        </div>

      <SettingsDialog isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
