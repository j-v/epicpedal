/**
 * Mock presets for /api/athlete?mock=<name>.
 *
 * The latest ride on intervals.icu is static — whatever was last uploaded —
 * so exercising the latest-ride card's hide-empty-field logic against real
 * data means waiting for rides with particular sensor configs. These canned
 * presets cover the field configurations that matter (all sensors, no
 * power, no calories, trainer ride with no distance/elevation, everything
 * empty, no ride at all) and are served without touching upstream.
 *
 * Type-only import from a client component is fine here: it is erased at
 * compile time, so no client boundary is crossed at runtime.
 */
import type { LatestActivity } from '@/components/LatestRideCard';
import type { SyncReport } from './sync-types';

const MOCK_WELLNESS = { ctl: 62.5, atl: 48.2, tsb: 14.3 };

// Preset field configs, keyed by the ?mock= name.
const PRESETS: Record<string, LatestActivity | null> = {
  // Everything populated: distance, speed, duration, elevation, power,
  // TSS, calories.
  full: {
    id: '1001',
    name: 'Saturday Group Ride — Full Sensors',
    date: '2026-11-21',
    distance: 48.3,
    movingTime: 8100,
    elevation: 580,
    load: 142,
    type: 'Ride',
    avgPower: 195,
    calories: 1180,
  },
  // Outdoor ride without a power meter: HR-based load and calories still
  // present, Avg Power drops out.
  nopower: {
    id: '1002',
    name: 'Cafe Spin — No Power Meter',
    date: '2026-11-19',
    distance: 36.2,
    movingTime: 7500,
    elevation: 420,
    load: 96,
    type: 'Ride',
    avgPower: null,
    calories: 950,
  },
  // Power present but the device recorded no calories.
  nocal: {
    id: '1003',
    name: 'Tempo Loop — Headunit Forgot Calories',
    date: '2026-11-18',
    distance: 52.1,
    movingTime: 9300,
    elevation: 750,
    load: 168,
    type: 'Ride',
    avgPower: 210,
    calories: null,
  },
  // Trainer ride: no elevation, no GPS distance — Distance, Avg Speed and
  // Elevation drop out; power, TSS and calories stay.
  indoor: {
    id: '1004',
    name: 'Zwift Race — Trainer, No GPS',
    date: '2026-11-17',
    distance: 0,
    movingTime: 5400,
    elevation: 0,
    load: 88,
    type: 'VirtualRide',
    avgPower: 178,
    calories: 640,
  },
  // Bare minimum: only name/date/type/duration survive, the metrics grid
  // disappears entirely.
  zeros: {
    id: '1005',
    name: 'Mystery Upload — Empty Fields',
    date: '2026-11-16',
    distance: 0,
    movingTime: 2700,
    elevation: 0,
    load: 0,
    type: 'Ride',
    avgPower: 0,
    calories: 0,
  },
  // No latest ride at all: the whole card (not just fields) is absent.
  none: null,
};

export function isMockPreset(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(PRESETS, name);
}

export function mockPresetNames(): string[] {
  return Object.keys(PRESETS);
}

/** The canned /api/athlete payload for a valid ?mock= preset. */
export function getMockAthleteResponse(presetName: string): {
  wellness: typeof MOCK_WELLNESS;
  latestActivity: LatestActivity | null;
  sync: SyncReport;
} {
  return {
    wellness: MOCK_WELLNESS,
    latestActivity: PRESETS[presetName] ?? null,
    sync: {
      backend: 'memory',
      generatedAt: Date.now(),
      upstreamCalls: 0,
      upstreamMs: 0,
      events: [
        {
          label: 'athlete',
          source: 'mock',
          note: `preset ${presetName}`,
        },
      ],
    },
  };
}
