'use client';

import { Panel } from './Panel';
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
      <Panel title="Most Recent Ride">
        <div className="ride-body">
          <h3 className="ride-title">
            {/* The ride title is the outbound link — an old-web hyperlink,
                Netscape trio and all. Not the whole card. */}
            <a
              className="ride-link"
              href={`https://intervals.icu/activities/${latest.id}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {latest.name}
            </a>
          </h3>
          <p className="ride-date">
            {formatDate(latest.date)} • {latest.type}
          </p>
          <div className="ride-metrics">
            <div className="min-w-0">
              <div className="m-label">Distance</div>
              <div className="plot m-field">
                <span className="m-value">
                  {convertDistance(latest.distance, unitSystem).toFixed(1)}
                </span>
                <span className="m-unit">{distanceUnit(unitSystem)}</span>
              </div>
            </div>
            <div className="min-w-0">
              <div className="m-label">Duration</div>
              <div className="plot m-field">
                <span className="m-value">{formatDuration(latest.movingTime)}</span>
              </div>
            </div>
            <div className="min-w-0">
              <div className="m-label">Elevation</div>
              <div className="plot m-field">
                <span className="m-value">
                  {Math.round(convertElevation(latest.elevation, unitSystem)).toLocaleString()}
                </span>
                <span className="m-unit">{elevationUnit(unitSystem)}</span>
              </div>
            </div>
          </div>
        </div>
      </Panel>
    </section>
  );
}
