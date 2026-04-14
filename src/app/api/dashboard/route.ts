import { NextResponse } from 'next/server';
import { client } from '@/lib/intervals';
import type { Activity, Wellness } from 'intervals-icu';

function getDateRange(period: string): { oldest: string; newest: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const today = `${year}-${month}-${day}`;

  switch (period) {
    case 'day':
      return { oldest: today, newest: today };
    case 'week':
      const weekAgo = new Date(now);
      weekAgo.setDate(weekAgo.getDate() - 7);
      const weekAgoStr = `${weekAgo.getFullYear()}-${String(weekAgo.getMonth() + 1).padStart(2, '0')}-${String(weekAgo.getDate()).padStart(2, '0')}`;
      return { oldest: weekAgoStr, newest: today };
    case 'month':
      const monthAgo = new Date(now);
      monthAgo.setDate(monthAgo.getDate() - 30);
      const monthAgoStr = `${monthAgo.getFullYear()}-${String(monthAgo.getMonth() + 1).padStart(2, '0')}-${String(monthAgo.getDate()).padStart(2, '0')}`;
      return { oldest: monthAgoStr, newest: today };
    case 'year':
      const yearStart = `${year}-01-01`;
      return { oldest: yearStart, newest: today };
    default:
      return { oldest: today, newest: today };
  }
}

function calculateZoneTime(
  activity: Activity,
  sportSettings: { ftp?: number; power_zones?: number[] }
): number[] {
  const zones = sportSettings.power_zones || [0, 150, 250, 350, 450, 550];
  const avgWatts = activity.icu_weighted_avg_watts || 0;
  const movingTime = activity.moving_time || 0;
  
  const zoneTime = zones.slice(1).map((threshold, i) => {
    const prevThreshold = i === 0 ? 0 : zones[i];
    if (avgWatts >= threshold) return movingTime;
    if (avgWatts > prevThreshold) {
      return Math.round((movingTime * (avgWatts - prevThreshold)) / (threshold - prevThreshold));
    }
    return 0;
  });

  if (avgWatts > zones[zones.length - 1]) {
    zoneTime[zoneTime.length - 1] = movingTime;
  }

  return zoneTime;
}

async function getStatsForPeriod(period: string) {
  const { oldest, newest } = getDateRange(period);
  
  const [activities, wellness, sportSettings] = await Promise.all([
    client.activities.listActivities({
      oldest,
      newest,
      limit: 100,
    }),
    client.wellness.listWellness({ oldest, newest }),
    client.sportSettings.list(),
  ]);

  const cyclingSettings = sportSettings.find((s) => 
    s.types?.includes('Ride') || s.types?.includes('GravelRide')
  );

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

  const latestWellness = wellness[wellness.length - 1];
  
  const zoneTime = activities.reduce(
    (acc, a) => {
      const zones = calculateZoneTime(a, cyclingSettings || {});
      return acc.map((t, i) => t + (zones[i] || 0));
    },
    [0, 0, 0, 0, 0]
  );

  return {
    period,
    distance: Math.round(totalDistance / 1000 * 10) / 10,
    elevation: Math.round(totalElevation),
    load: Math.round(totalLoad),
    movingTime: Math.round(totalMovingTime),
    ctl: latestWellness?.ctl ? Math.round(latestWellness.ctl * 10) / 10 : null,
    atl: latestWellness?.atl ? Math.round(latestWellness.atl * 10) / 10 : null,
    tsb: latestWellness?.ctl && latestWellness?.atl 
      ? Math.round((latestWellness.ctl - latestWellness.atl) * 10) / 10 
      : null,
    zoneTime,
    activityCount: activities.length,
  };
}

export async function GET() {
  try {
    const [dayStats, weekStats, monthStats, yearStats] = await Promise.all([
      getStatsForPeriod('day'),
      getStatsForPeriod('week'),
      getStatsForPeriod('month'),
      getStatsForPeriod('year'),
    ]);

    const { newest } = getDateRange('day');
    const recentActivity = await client.activities.listActivities({
      oldest: '2020-01-01',
      newest,
      limit: 1,
    });

    const latestActivity = recentActivity[0];

    return NextResponse.json({
      day: dayStats,
      week: weekStats,
      month: monthStats,
      year: yearStats,
      latestActivity: latestActivity ? {
        id: latestActivity.id,
        name: latestActivity.name,
        date: latestActivity.start_date_local,
        distance: latestActivity.icu_distance || latestActivity.distance,
        movingTime: latestActivity.moving_time,
        elevation: latestActivity.total_elevation_gain,
        load: latestActivity.icu_training_load,
        type: latestActivity.type,
      } : null,
    });
  } catch (error) {
    console.error('Error fetching dashboard data:', error);
    return NextResponse.json(
      { error: 'Failed to fetch dashboard data' },
      { status: 500 }
    );
  }
}
