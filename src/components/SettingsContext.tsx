'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import type { RideFilter } from '@/lib/activity-stats';

type UnitSystem = 'metric' | 'imperial';

interface SettingsContextType {
  unitSystem: UnitSystem;
  setUnitSystem: (system: UnitSystem) => void;
  rideFilter: RideFilter;
  setRideFilter: (filter: RideFilter) => void;
}

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

const STORAGE_KEY = 'bike-dashboard-settings';

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [unitSystem, setUnitSystemState] = useState<UnitSystem>('metric');
  const [rideFilter, setRideFilterState] = useState<RideFilter>('all');

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (parsed.unitSystem) {
          setUnitSystemState(parsed.unitSystem);
        }
        if (parsed.rideFilter) {
          setRideFilterState(parsed.rideFilter);
        }
      } catch {
        // ignore parse errors
      }
    }
  }, []);

  const setUnitSystem = (system: UnitSystem) => {
    setUnitSystemState(system);
    const stored = localStorage.getItem(STORAGE_KEY);
    const current = stored ? JSON.parse(stored) : {};
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, unitSystem: system }));
  };

  const setRideFilter = (filter: RideFilter) => {
    setRideFilterState(filter);
    const stored = localStorage.getItem(STORAGE_KEY);
    const current = stored ? JSON.parse(stored) : {};
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, rideFilter: filter }));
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