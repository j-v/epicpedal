import type { Activity } from 'intervals-icu';

// Base stats shape shared by everything: cached monthly summaries,
// per-type breakdowns, and the period stats returned by the API.
export interface ActivityStats {
  distance: number;            // km
  elevation: number;           // m
  load: number;                // TSS
  movingTime: number;          // seconds
  calories: number;
  activityCount: number;
  zoneTime: number[];          // 7 power zones (Z1–Z7), seconds
  hrZoneTime: number[];        // 7 HR zones (Z1–Z7), seconds
  combinedZoneTime: number[];  // 7 zones: power zones when available, HR zones otherwise
  avgPower: number | null;     // moving-time-weighted mean over rides that have power
  powerTimeSum: number;        // moving seconds on rides with power (avgPower denominator)
  weightedPowerSum: number;    // sum of icu_average_watts * moving_time (avgPower numerator)
}

export interface MonthlySummary extends ActivityStats {
  month: string; // "2026-04"
  byType: {
    indoor: ActivityStats;
    outdoor: ActivityStats;
  };
}

const INDOOR_TYPES = ['VirtualRide'];
const OUTDOOR_TYPES = ['Ride', 'GravelRide', 'MountainBikeRide', 'EBikeRide'];
const RIDE_TYPES = [...INDOOR_TYPES, ...OUTDOOR_TYPES];

export function isRide(activity: Activity): boolean {
  return RIDE_TYPES.includes(activity.type || '');
}

export function isIndoorRide(activity: Activity): boolean {
  return INDOOR_TYPES.includes(activity.type || '');
}

export function isOutdoorRide(activity: Activity): boolean {
  return OUTDOOR_TYPES.includes(activity.type || '');
}

export type RideFilter = 'all' | 'indoor' | 'outdoor';

export function filterRides(activities: Activity[], filter: RideFilter): Activity[] {
  if (filter === 'indoor') return activities.filter(isIndoorRide);
  if (filter === 'outdoor') return activities.filter(isOutdoorRide);
  return activities;
}

export function padTo7Zones(zoneData: number[]): number[] {
  const padded = Array(7).fill(0);
  for (let i = 0; i < Math.min(zoneData.length, 7); i++) {
    padded[i] = zoneData[i];
  }
  return padded;
}

// power zones: maps z => z.secs, normalized to 7 zones (Z1–Z7)
// icu_zone_times is ordered Z1..Z7 followed by an extra "SS" (sweet spot) bucket
// that double-counts time already in Z2/Z3 — the 7-zone cap deliberately excludes it.
export function calculatePowerZoneTime(activity: Activity): number[] {
  const zoneTimes = activity.icu_zone_times;
  if (zoneTimes && zoneTimes.length > 0) {
    return padTo7Zones(zoneTimes.map(z => z.secs || 0));
  }
  return [0, 0, 0, 0, 0, 0, 0];
}

// HR zones: NO mapping, normalized to 7 zones
// (icu_hr_zone_times is number[], unlike icu_zone_times which is ZoneTime[] — don't "harmonize" these)
export function calculateHRZoneTime(activity: Activity): number[] {
  const zoneTimes = activity.icu_hr_zone_times;
  if (zoneTimes && zoneTimes.length > 0) {
    return padTo7Zones(zoneTimes);
  }
  return [0, 0, 0, 0, 0, 0, 0];
}

// Hybrid zone distribution for the trends stacked chart: use the ride's power
// zones when it has power data, otherwise fall back to its HR zones padded to 7.
export function calculateCombinedZoneTime(activity: Activity): number[] {
  const powerZones = activity.icu_zone_times;
  if (powerZones && powerZones.length > 0) {
    return padTo7Zones(powerZones.map(z => z.secs || 0));
  }
  const hrZones = activity.icu_hr_zone_times;
  if (hrZones && hrZones.length > 0) {
    return padTo7Zones(hrZones);
  }
  return [0, 0, 0, 0, 0, 0, 0];
}

export function getLatestRideActivity(activities: Activity[], rideFilter: RideFilter = 'all'): Activity | null {
  const rides = filterRides(activities.filter(isRide), rideFilter);
  if (rides.length === 0) return null;

  return rides.reduce((latest, activity) => {
    if (!latest) return activity;
    if (!latest.start_date_local) return activity;
    if (!activity.start_date_local) return latest;
    return activity.start_date_local > latest.start_date_local ? activity : latest;
  }, null as Activity | null);
}

function accumulateZones(
  activities: Activity[],
  extract: (activity: Activity) => number[],
  zoneCount: number
): number[] {
  return activities.reduce((acc, activity) => {
    const zones = extract(activity);
    for (let i = 0; i < zoneCount; i++) {
      acc[i] += zones[i] || 0;
    }
    return acc;
  }, Array(zoneCount).fill(0) as number[]);
}

// Core roll-up over an already-filtered list of activities.
function computeStats(activities: Activity[]): ActivityStats {
  const totalDistance = activities.reduce(
    (sum, a) => sum + (a.icu_distance || a.distance || 0),
    0
  );
  const totalElevation = activities.reduce(
    (sum, a) => sum + (a.total_elevation_gain || 0),
    0
  );
  const totalLoad = activities.reduce(
    (sum, a) => sum + (a.icu_training_load || 0),
    0
  );
  const totalMovingTime = activities.reduce(
    (sum, a) => sum + (a.moving_time || 0),
    0
  );
  const totalCalories = activities.reduce(
    (sum, a) => sum + (a.calories ?? 0),
    0
  );

  // Power average, weighted by moving time, over rides that have power data.
  const activitiesWithPower = activities.filter(a => a.icu_average_watts != null);
  const powerTimeSum = activitiesWithPower.reduce(
    (sum, a) => sum + (a.moving_time || 0),
    0
  );
  const weightedPowerSum = activitiesWithPower.reduce(
    (sum, a) => sum + (a.icu_average_watts ?? 0) * (a.moving_time || 0),
    0
  );
  const avgPower = powerTimeSum > 0 ? Math.round(weightedPowerSum / powerTimeSum) : null;

  return {
    distance: Math.round(totalDistance / 1000 * 10) / 10,
    elevation: Math.round(totalElevation),
    load: Math.round(totalLoad),
    movingTime: Math.round(totalMovingTime),
    calories: Math.round(totalCalories),
    activityCount: activities.length,
    zoneTime: accumulateZones(activities, calculatePowerZoneTime, 7),
    hrZoneTime: accumulateZones(activities, calculateHRZoneTime, 7),
    combinedZoneTime: accumulateZones(activities, calculateCombinedZoneTime, 7),
    avgPower,
    powerTimeSum,
    weightedPowerSum,
  };
}

export function summarizeMonth(
  activities: Activity[],
  month: string
): MonthlySummary {
  const monthActivities = activities.filter(activity => {
    const date = activity.start_date_local?.slice(0, 7);
    return date === month;
  });

  const allStats = computeStats(monthActivities.filter(isRide));

  return {
    month,
    ...allStats,
    byType: {
      indoor: computeStats(monthActivities.filter(isIndoorRide)),
      outdoor: computeStats(monthActivities.filter(isOutdoorRide)),
    },
  };
}

export function computeStatsForPeriod(
  activities: Activity[],
  startDate: string,
  endDate: string,
  rideFilter: RideFilter = 'all'
): ActivityStats {
  const byDate = activities.filter(activity => {
    const date = activity.start_date_local?.slice(0, 10);
    return date && date >= startDate && date <= endDate;
  }).filter(isRide);

  return computeStats(filterRides(byDate, rideFilter));
}

export function combineMonthlyStats(
  summaries: MonthlySummary[],
  rideFilter: RideFilter
): ActivityStats {
  let distance = 0;
  let elevation = 0;
  let load = 0;
  let movingTime = 0;
  let calories = 0;
  let activityCount = 0;
  let powerTimeSum = 0;
  let weightedPowerSum = 0;
  const zoneTime = [0, 0, 0, 0, 0, 0, 0];
  const hrZoneTime = [0, 0, 0, 0, 0, 0, 0];
  const combinedZoneTime = [0, 0, 0, 0, 0, 0, 0];

  for (const summary of summaries) {
    const stats = rideFilter === 'indoor' ? summary.byType.indoor :
                  rideFilter === 'outdoor' ? summary.byType.outdoor :
                  summary;

    distance += stats.distance;
    elevation += stats.elevation;
    load += stats.load;
    movingTime += stats.movingTime;
    calories += stats.calories;
    activityCount += stats.activityCount;
    // ?? 0: older cached summaries may predate these fields or be 5-zones wide.
    powerTimeSum += stats.powerTimeSum ?? 0;
    weightedPowerSum += stats.weightedPowerSum ?? 0;
    for (let i = 0; i < 7; i++) {
      zoneTime[i] += stats.zoneTime[i] ?? 0;
      hrZoneTime[i] += stats.hrZoneTime[i] ?? 0;
      combinedZoneTime[i] += stats.combinedZoneTime[i] ?? 0;
    }
  }

  return {
    distance: Math.round(distance * 10) / 10,
    elevation: Math.round(elevation),
    load: Math.round(load),
    movingTime: Math.round(movingTime),
    activityCount,
    zoneTime: zoneTime.map(Math.round),
    hrZoneTime: hrZoneTime.map(Math.round),
    combinedZoneTime: combinedZoneTime.map(Math.round),
    calories: Math.round(calories),
    avgPower: powerTimeSum > 0 ? Math.round(weightedPowerSum / powerTimeSum) : null,
    powerTimeSum,
    weightedPowerSum,
  };
}

export function getMonthBreakdown(
  startDate: string,
  endDate: string
): {
  firstPartial: string | null;
  completeMonths: string[];
  lastPartial: string | null;
} {
  const start = new Date(startDate + 'T00:00:00');
  const end = new Date(endDate + 'T00:00:00');
  const startYear = start.getFullYear();
  const startMonth = start.getMonth();
  const endYear = end.getFullYear();
  const endMonth = end.getMonth();

  const firstDayOfStartMonth = new Date(startYear, startMonth, 1);
  const lastDayOfEndMonth = new Date(endYear, endMonth + 1, 0);

  const isFirstPartial = start.getTime() !== firstDayOfStartMonth.getTime();
  const isLastPartial = end.getTime() !== lastDayOfEndMonth.getTime();

  const firstPartial = isFirstPartial ? `${startYear}-${String(startMonth + 1).padStart(2, '0')}` : null;
  const lastPartial = isLastPartial ? `${endYear}-${String(endMonth + 1).padStart(2, '0')}` : null;

  const completeMonths: string[] = [];

  let year = startYear;
  let month = startMonth;

  while (year < endYear || (year === endYear && month <= endMonth)) {
    const isStartMonth = year === startYear && month === startMonth;
    const isEndMonth = year === endYear && month === endMonth;

    if (isFirstPartial && isStartMonth) {
      month++;
      if (month > 11) {
        month = 0;
        year++;
      }
      continue;
    }

    if (isLastPartial && isEndMonth) {
      break;
    }

    completeMonths.push(`${year}-${String(month + 1).padStart(2, '0')}`);

    month++;
    if (month > 11) {
      month = 0;
      year++;
    }
  }

  return { firstPartial, completeMonths, lastPartial };
}
