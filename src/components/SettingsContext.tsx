'use client';

import { createContext, useContext, useState, ReactNode } from 'react';
import type { RideFilter } from '@/lib/activity-stats';

export type UnitSystem = 'metric' | 'imperial';

interface SettingsContextType {
  unitSystem: UnitSystem;
  setUnitSystem: (system: UnitSystem) => void;
  rideFilter: RideFilter;
  setRideFilter: (filter: RideFilter) => void;
}

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

const STORAGE_KEY = 'bike-dashboard-settings';

function getStoredSettings() {
  if (typeof window === 'undefined') {
    return { unitSystem: 'metric' as UnitSystem, rideFilter: 'all' as RideFilter };
  }
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      return {
        unitSystem: (parsed.unitSystem as UnitSystem) || 'metric',
        rideFilter: (parsed.rideFilter as RideFilter) || 'all',
      };
    } catch {
    }
  }
  return { unitSystem: 'metric' as UnitSystem, rideFilter: 'all' as RideFilter };
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [unitSystem, setUnitSystemState] = useState<UnitSystem>(() => getStoredSettings().unitSystem);
  const [rideFilter, setRideFilterState] = useState<RideFilter>(() => getStoredSettings().rideFilter);

  // Read-modify-write of the stored settings, guarded: corrupted stored JSON
  // or unavailable storage must never crash a click handler.
  const persist = (next: { unitSystem?: UnitSystem; rideFilter?: RideFilter }) => {
    let current: Record<string, unknown> = {};
    try {
      current = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    } catch {
      // Corrupted stored settings: start fresh.
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, ...next }));
    } catch {
      // Storage unavailable (private mode/quota): in-memory state still updates.
    }
  };

  const setUnitSystem = (system: UnitSystem) => {
    setUnitSystemState(system);
    persist({ unitSystem: system });
  };

  const setRideFilter = (filter: RideFilter) => {
    setRideFilterState(filter);
    persist({ rideFilter: filter });
  };

  return (
    <SettingsContext.Provider value={{ unitSystem, setUnitSystem, rideFilter, setRideFilter }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
}

export const IMPERIAL = 'imperial' as const;
export const METRIC = 'metric' as const;