import { NextResponse } from 'next/server';
import { createClient } from '@/lib/intervals';
import type { Activity } from 'intervals-icu';

function getDateRange(period: string): { oldest: string; newest: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const today = `${year}-${month}-${day}`;
  const tomorrow = new Date(now.getTime() + 86400000);
  const tomorrowStr = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;

  switch (period) {
    case 'day':
      return { oldest: today, newest: tomorrowStr };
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

function isRide(activity: Activity): boolean {
  const rideTypes = ['Ride', 'VirtualRide', 'GravelRide', 'MountainBikeRide', 'EBikeRide'];
  return rideTypes.includes(activity.type || '');
}

function calculateZoneTime(activity: Activity): number[] {
  const zoneTimes = activity.icu_zone_times;
  if (zoneTimes && zoneTimes.length > 0) {
    return zoneTimes.slice(0, 5).map(z => z.secs || 0);
  }
  return [0, 0, 0, 0, 0];
}

function calculateHRZoneTime(activity: Activity): number[] {
  const zoneTimes = activity.icu_hr_zone_times;
  if (zoneTimes && zoneTimes.length > 0) {
    return zoneTimes.slice(0, 5);
  }
  return [0, 0, 0, 0, 0];
}

async function getStatsForPeriod(period: string) {
  const client = createClient();
  const { oldest, newest } = getDateRange(period);
  
  const activitiesResult = await client.activities.listActivities({
    oldest,
    newest,
    limit: 100,
    fields: ['icu_zone_times', 'icu_hr_zone_times', 'icu_distance', 'distance', 'total_elevation_gain', 'icu_training_load', 'moving_time', 'type'],
  });

  const activities = (activitiesResult ?? []).filter(isRide);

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
  
  const zoneTime = activities.reduce(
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

  const hrZoneTime = activities.reduce(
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

  return {
    period,
    distance: Math.round(totalDistance / 1000 * 10) / 10,
    elevation: Math.round(totalElevation),
    load: Math.round(totalLoad),
    movingTime: Math.round(totalMovingTime),
    zoneTime,
    hrZoneTime,
    activityCount: activities.length,
  };
}

export async function GET() {
  try {
    const client = createClient();
    const { newest } = getDateRange('day');
    
    const [allWellness, dayStats, weekStats, monthStats, yearStats] = await Promise.all([
      client.wellness.listWellness({ oldest: '2020-01-01', newest }),
      getStatsForPeriod('day'),
      getStatsForPeriod('week'),
      getStatsForPeriod('month'),
      getStatsForPeriod('year'),
    ]);
    
    const latestWellness = allWellness 
      ? allWellness.reduce((latest, entry) => 
          (!latest || new Date(entry.updated || 0) > new Date(latest.updated || 0) ? entry : latest), null as any)
      : null;
    console.log('wellness latest entry:', latestWellness ? { id: latestWellness.id, ctl: latestWellness.ctl, atl: latestWellness.atl, updated: latestWellness.updated } : 'none');
    
    const currentStats = {
      ctl: latestWellness?.ctl ? Math.round(latestWellness.ctl * 10) / 10 : null,
      atl: latestWellness?.atl ? Math.round(latestWellness.atl * 10) / 10 : null,
      tsb: (latestWellness?.ctl && latestWellness?.atl) 
        ? Math.round((latestWellness.ctl - latestWellness.atl) * 10) / 10 
        : null,
    };

    const recentActivityResult = await client.activities.listActivities({
      oldest: '2020-01-01',
      newest,
      limit: 1,
    });

    const latestActivity = recentActivityResult?.find(isRide) ?? null;

    return NextResponse.json({
      day: { ...dayStats, ...currentStats },
      week: { ...weekStats, ...currentStats },
      month: { ...monthStats, ...currentStats },
      year: { ...yearStats, ...currentStats },
      latestActivity: latestActivity ? {
        id: latestActivity.id,
        name: latestActivity.name,
        date: latestActivity.start_date_local,
        distance: (latestActivity.icu_distance ?? latestActivity.distance ?? 0) / 1000,
        movingTime: latestActivity.moving_time,
        elevation: latestActivity.total_elevation_gain,
        load: latestActivity.icu_training_load,
        type: latestActivity.type,
      } : null,
    });
  } catch (error) {
    console.error('Error fetching dashboard data:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to fetch dashboard data' },
      { status: 500 }
    );
  }
}
