'use client';

import { Panel } from './Panel';
import { useSettings, type UnitSystem } from './SettingsContext';
import {
  convertDistance,
  convertElevation,
  distanceUnit,
  elevationUnit,
  speedUnit,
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
  avgPower?: number | null;
  calories?: number | null;
}

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

interface RideMetric {
  label: string;
  value: string;
  unit?: string;
}

// Every metric self-reports whether it carries real data: sensors differ
// per ride (trainer rides have no elevation, some rides lack power or
// calories), so empty or 0-value fields drop out instead of showing a
// sunken field full of nothing.
function buildMetrics(
  latest: LatestActivity,
  unitSystem: UnitSystem
): RideMetric[] {
  const metrics: (RideMetric | null)[] = [
    latest.distance > 0 ? {
      label: 'Distance',
      value: convertDistance(latest.distance, unitSystem).toFixed(1),
      unit: distanceUnit(unitSystem),
    } : null,
    // Average moving speed, from the same km / moving-seconds math the
    // period Avg Speed card uses (convertDistance applies the mph factor).
    latest.distance > 0 && latest.movingTime > 0 ? {
      label: 'Avg Speed',
      value: convertDistance(
        latest.distance / (latest.movingTime / 3600),
        unitSystem
      ).toFixed(1),
      unit: speedUnit(unitSystem),
    } : null,
    latest.movingTime > 0 ? {
      label: 'Duration',
      value: formatDuration(latest.movingTime),
    } : null,
    latest.elevation > 0 ? {
      label: 'Elevation',
      value: Math.round(convertElevation(latest.elevation, unitSystem)).toLocaleString(),
      unit: elevationUnit(unitSystem),
    } : null,
    latest.avgPower != null && latest.avgPower > 0 ? {
      label: 'Avg Power',
      value: Math.round(latest.avgPower).toLocaleString(),
      unit: 'w',
    } : null,
    latest.load > 0 ? {
      label: 'TSS',
      value: Math.round(latest.load).toLocaleString(),
      unit: 'tss',
    } : null,
    latest.calories != null && latest.calories > 0 ? {
      label: 'Calories',
      value: Math.round(latest.calories).toLocaleString(),
      unit: 'kcal',
    } : null,
  ];
  return metrics.filter((m): m is RideMetric => m != null);
}

export function LatestRideCard({ latest }: { latest: LatestActivity }) {
  const { unitSystem } = useSettings();
  const metrics = buildMetrics(latest, unitSystem);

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
          {metrics.length > 0 && (
            <div className="ride-metrics">
              {metrics.map(metric => (
                <div key={metric.label} className="min-w-0">
                  <div className="m-label">{metric.label}</div>
                  <div className="plot m-field">
                    <span className="m-value">{metric.value}</span>
                    {metric.unit && <span className="m-unit">{metric.unit}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Panel>
    </section>
  );
}
