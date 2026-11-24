'use client';

import { useSettings } from './SettingsContext';
import {
  convertDistance,
  convertElevation,
  distanceUnit,
  elevationUnit,
  formatDuration,
} from '@/helpers/units';

export interface LatestActivity {
  id: string;
  name: string;
  date: string;
  distance: number;
  movingTime: number;
  elevation: number;
  load: number;
  type: string;
}

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function LatestRideCard({ latest }: { latest: LatestActivity }) {
  const { unitSystem } = useSettings();

  return (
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
                {convertDistance(latest.distance, unitSystem).toFixed(1)} {distanceUnit(unitSystem)}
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
                {Math.round(convertElevation(latest.elevation, unitSystem))} {elevationUnit(unitSystem)}
              </div>
              <div className="text-sm text-white/80">Elevation</div>
            </div>
          </div>
        </div>
      </a>
    </section>
  );
}
