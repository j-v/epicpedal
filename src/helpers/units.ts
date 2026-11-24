import type { UnitSystem } from '@/components/SettingsContext';

export const KM_PER_MILE = 0.621371;
export const METERS_PER_FOOT = 3.28084;

export function convertDistance(km: number, unitSystem: UnitSystem): number {
  return unitSystem === 'imperial' ? km * KM_PER_MILE : km;
}

export function convertElevation(meters: number, unitSystem: UnitSystem): number {
  return unitSystem === 'imperial' ? meters * METERS_PER_FOOT : meters;
}

export function distanceUnit(unitSystem: UnitSystem): 'km' | 'mi' {
  return unitSystem === 'imperial' ? 'mi' : 'km';
}

export function elevationUnit(unitSystem: UnitSystem): 'm' | 'ft' {
  return unitSystem === 'imperial' ? 'ft' : 'm';
}

export function speedUnit(unitSystem: UnitSystem): 'km/h' | 'mph' {
  return unitSystem === 'imperial' ? 'mph' : 'km/h';
}

export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}
