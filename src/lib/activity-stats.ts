import type { Activity } from 'intervals-icu';

export interface PeriodStats {
  period: string;
  distance: number;
  elevation: number;
  load: number;
  movingTime: number;
  activityCount: number;
  zoneTime: number[];
  hrZoneTime: number[];
  combinedZoneTime: number[];
  calories: number;
  avgPower: number | null;
}

export interface MonthlySummaryBase {
  distance: number;
  elevation: number;
  load: number;
  movingTime: number;
  calories: number;
  avgPower: number | null;
  activityCount: number;
  zoneTime: number[];
  hrZoneTime: number[];
  combinedZoneTime: number[];
}

export interface MonthlySummary extends MonthlySummaryBase {
  month: string;
  byType: {
    indoor: MonthlySummaryBase;
    outdoor: MonthlySummaryBase;
  };
}

const RIDE_TYPES = ['Ride', 'VirtualRide', 'GravelRide', 'MountainBikeRide', 'EBikeRide'];
const INDOOR_TYPES = ['VirtualRide'];
const OUTDOOR_TYPES = ['Ride', 'GravelRide', 'MountainBikeRide', 'EBikeRide'];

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

export function calculateZoneTime(activity: Activity): number[] {
  const zoneTimes = activity.icu_zone_times;
  if (zoneTimes && zoneTimes.length > 0) {
    return zoneTimes.slice(0, 5).map(z => z.secs || 0);
  }
  return [0, 0, 0, 0, 0];
}

export function calculateCombinedZoneTime(activity: Activity): number[] {
  const zoneTimes = activity.icu_zone_times;
  if (zoneTimes && zoneTimes.length > 0) {
    return padTo7Zones(zoneTimes.map(z => z.secs || 0));
  }
  return [0, 0, 0, 0, 0, 0, 0];
}

export function calculateHRZoneTime(activity: Activity): number[] {
  const zoneTimes = activity.icu_hr_zone_times;
  if (zoneTimes && zoneTimes.length > 0) {
    return zoneTimes.slice(0, 5);
  }
  return [0, 0, 0, 0, 0];
}

export function getDateRange(period: string): { oldest: string; newest: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const today = `${year}-${month}-${day}`;
  const tomorrow = new Date(now.getTime() + 86400000);
  const tomorrowStr = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;

  switch (period) {
    case 'day':
      return { oldest: today, newest: today };
    case 'week':
      const dayOfWeek = now.getDay();
      const daysToMonday = (dayOfWeek + 6) % 7;
      const monday = new Date(now);
      monday.setDate(monday.getDate() - daysToMonday);
      const mondayStr = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
      return { oldest: mondayStr, newest: today };
    case 'month':
      const monthStart = new Date(now);
      monthStart.setDate(1);
      const monthStartStr = `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, '0')}-${String(monthStart.getDate()).padStart(2, '0')}`;
      return { oldest: monthStartStr, newest: today };
    case 'year':
      const yearStart = `${year}-01-01`;
      return { oldest: yearStart, newest: today };
    default:
      return { oldest: today, newest: today };
  }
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

function computeStatsFromActivities(
  activities: Activity[],
  rideFilter: RideFilter
): Omit<MonthlySummaryBase, 'activityCount'> & { activityCount: number } {
  const filteredActivities = filterRides(activities, rideFilter);
  
  const totalDistance = filteredActivities.reduce(
    (sum, a) => sum + (a.icu_distance || a.distance || 0),
    0
  );
  const totalElevation = filteredActivities.reduce(
    (sum, a) => sum + (a.total_elevation_gain || 0),
    0
  );
  const totalLoad = filteredActivities.reduce(
    (sum, a) => sum + (a.icu_training_load || 0),
    0
  );
  const totalMovingTime = filteredActivities.reduce(
    (sum, a) => sum + (a.moving_time || 0),
    0
  );
  const totalCalories = filteredActivities.reduce(
    (sum, a) => sum + (a.calories ?? 0),
    0
  );

  const activitiesWithPower = filteredActivities.filter(a => a.icu_average_watts != null);
  const totalWeightedPower = activitiesWithPower.reduce(
    (sum, a) => sum + (a.icu_average_watts ?? 0) * (a.elapsed_time || a.moving_time || 0),
    0
  );
  const totalPowerTime = activitiesWithPower.reduce(
    (sum, a) => sum + (a.elapsed_time || a.moving_time || 0),
    0
  );
  const avgPower = totalPowerTime > 0 ? Math.round(totalWeightedPower / totalPowerTime) : null;

  const zoneTime = filteredActivities.reduce(
    (acc, a) => {
      const zones = calculateZoneTime(a);
      return [
        acc[0] + (zones[0] || 0),
        acc[1] + (zones[1] || 0),
        acc[2] + (zones[2] || 0),
        acc[3] + (zones[3] || 0),
        acc[4] + (zones[4] || 0),
      ];
    },
    [0, 0, 0, 0, 0]
  );

  const hrZoneTime = filteredActivities.reduce(
    (acc, a) => {
      const zones = calculateHRZoneTime(a);
      return [
        acc[0] + (zones[0] || 0),
        acc[1] + (zones[1] || 0),
        acc[2] + (zones[2] || 0),
        acc[3] + (zones[3] || 0),
        acc[4] + (zones[4] || 0),
      ];
    },
    [0, 0, 0, 0, 0]
  );

  const combinedZoneTime = filteredActivities.reduce(
    (acc, a) => {
      const zones = calculateCombinedZoneTime(a);
      return [
        acc[0] + (zones[0] || 0),
        acc[1] + (zones[1] || 0),
        acc[2] + (zones[2] || 0),
        acc[3] + (zones[3] || 0),
        acc[4] + (zones[4] || 0),
        acc[5] + (zones[5] || 0),
        acc[6] + (zones[6] || 0),
      ];
    },
    [0, 0, 0, 0, 0, 0, 0]
  );

  return {
    distance: Math.round(totalDistance / 1000 * 10) / 10,
    elevation: Math.round(totalElevation),
    load: Math.round(totalLoad),
    movingTime: Math.round(totalMovingTime),
    calories: Math.round(totalCalories),
    avgPower,
    activityCount: filteredActivities.length,
    zoneTime,
    hrZoneTime,
    combinedZoneTime,
  };
}

export function summarizeMonth(
  activities: Activity[],
  month: string,
  rideFilter: RideFilter = 'all'
): MonthlySummary {
  const monthActivities = activities.filter(activity => {
    const date = activity.start_date_local?.slice(0, 7);
    return date === month;
  });

  const indoorActivities = monthActivities.filter(isIndoorRide);
  const outdoorActivities = monthActivities.filter(isOutdoorRide);
  const allActivities = monthActivities.filter(isRide);

  const indoorStats = computeStatsFromActivities(indoorActivities, 'indoor');
  const outdoorStats = computeStatsFromActivities(outdoorActivities, 'outdoor');
  const combinedStats = computeStatsFromActivities(allActivities, rideFilter);

  return {
    month,
    distance: combinedStats.distance,
    elevation: combinedStats.elevation,
    load: combinedStats.load,
    movingTime: combinedStats.movingTime,
    calories: combinedStats.calories,
    avgPower: combinedStats.avgPower,
    activityCount: combinedStats.activityCount,
    zoneTime: combinedStats.zoneTime,
    hrZoneTime: combinedStats.hrZoneTime,
    combinedZoneTime: combinedStats.combinedZoneTime,
    byType: {
      indoor: indoorStats,
      outdoor: outdoorStats,
    },
  };
}

export function computeStatsForPeriod(
  activities: Activity[],
  startDate: string,
  endDate: string,
  rideFilter: RideFilter = 'all'
): PeriodStats {
  const byDate = activities.filter(activity => {
    const date = activity.start_date_local?.slice(0, 10);
    return date && date >= startDate && date <= endDate;
  }).filter(isRide);

  const filteredActivities = filterRides(byDate, rideFilter);

  const totalDistance = filteredActivities.reduce(
    (sum, a) => sum + (a.icu_distance || a.distance || 0),
    0
  );
  const totalElevation = filteredActivities.reduce(
    (sum, a) => sum + (a.total_elevation_gain || 0),
    0
  );
  const totalLoad = filteredActivities.reduce(
    (sum, a) => sum + (a.icu_training_load || 0),
    0
  );
  const totalMovingTime = filteredActivities.reduce(
    (sum, a) => sum + (a.moving_time || 0),
    0
  );
  const totalCalories = filteredActivities.reduce(
    (sum, a) => sum + (a.calories ?? 0),
    0
  );

  const activitiesWithPower = filteredActivities.filter(a => a.icu_average_watts != null);
  const totalWeightedPower = activitiesWithPower.reduce(
    (sum, a) => sum + (a.icu_average_watts ?? 0) * (a.elapsed_time || a.moving_time || 0),
    0
  );
  const totalPowerTime = activitiesWithPower.reduce(
    (sum, a) => sum + (a.elapsed_time || a.moving_time || 0),
    0
  );
  const avgPower = totalPowerTime > 0 ? Math.round(totalWeightedPower / totalPowerTime) : null;

  const zoneTime = filteredActivities.reduce(
    (acc, a) => {
      const zones = calculateZoneTime(a);
      return [
        acc[0] + (zones[0] || 0),
        acc[1] + (zones[1] || 0),
        acc[2] + (zones[2] || 0),
        acc[3] + (zones[3] || 0),
        acc[4] + (zones[4] || 0),
      ];
    },
    [0, 0, 0, 0, 0]
  );

  const hrZoneTime = filteredActivities.reduce(
    (acc, a) => {
      const zones = calculateHRZoneTime(a);
      return [
        acc[0] + (zones[0] || 0),
        acc[1] + (zones[1] || 0),
        acc[2] + (zones[2] || 0),
        acc[3] + (zones[3] || 0),
        acc[4] + (zones[4] || 0),
      ];
    },
    [0, 0, 0, 0, 0]
  );

  const combinedZoneTime = filteredActivities.reduce(
    (acc, a) => {
      const zones = calculateCombinedZoneTime(a);
      return [
        acc[0] + (zones[0] || 0),
        acc[1] + (zones[1] || 0),
        acc[2] + (zones[2] || 0),
        acc[3] + (zones[3] || 0),
        acc[4] + (zones[4] || 0),
        acc[5] + (zones[5] || 0),
        acc[6] + (zones[6] || 0),
      ];
    },
    [0, 0, 0, 0, 0, 0, 0]
  );

  return {
    period: `${startDate} to ${endDate}`,
    distance: Math.round(totalDistance / 1000 * 10) / 10,
    elevation: Math.round(totalElevation),
    load: Math.round(totalLoad),
    movingTime: Math.round(totalMovingTime),
    activityCount: filteredActivities.length,
    zoneTime,
    hrZoneTime,
    combinedZoneTime,
    calories: Math.round(totalCalories),
    avgPower,
  };
}

export function combineMonthlyStats(
  summaries: MonthlySummary[],
  rideFilter: RideFilter
): PeriodStats {
  let distance = 0;
  let elevation = 0;
  let load = 0;
  let movingTime = 0;
  let calories = 0;
  let activityCount = 0;
  let avgPowerSum = 0;
  let avgPowerCount = 0;
  const zoneTime = [0, 0, 0, 0, 0];
  const hrZoneTime = [0, 0, 0, 0, 0];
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
    if (stats.avgPower != null) {
      avgPowerSum += stats.avgPower * stats.activityCount;
      avgPowerCount += stats.activityCount;
    }
    for (let i = 0; i < 5; i++) {
      zoneTime[i] += stats.zoneTime[i];
      hrZoneTime[i] += stats.hrZoneTime[i];
    }
    for (let i = 0; i < 7; i++) {
      combinedZoneTime[i] += stats.combinedZoneTime[i];
    }
  }

  return {
    period: 'combined',
    distance: Math.round(distance * 10) / 10,
    elevation: Math.round(elevation),
    load: Math.round(load),
    movingTime: Math.round(movingTime),
    activityCount,
    zoneTime: zoneTime.map(Math.round),
    hrZoneTime: hrZoneTime.map(Math.round),
    combinedZoneTime: combinedZoneTime.map(Math.round),
    calories: Math.round(calories),
    avgPower: avgPowerCount > 0 ? Math.round(avgPowerSum / avgPowerCount) : null,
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