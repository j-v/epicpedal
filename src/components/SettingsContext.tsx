'use client';

import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode,
} from 'react';
import type { RideFilter } from '@/lib/activity-stats';
import { SETTINGS_STORAGE_KEY } from '@/lib/settings-storage';

export type UnitSystem = 'metric' | 'imperial';

// 'auto' follows the OS color scheme; the other two force a theme.
export type ThemeMode = 'auto' | 'light' | 'dark';

const THEME_MODES: ThemeMode[] = ['auto', 'light', 'dark'];

function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode !== 'auto') return mode;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

interface SettingsContextType {
  unitSystem: UnitSystem;
  setUnitSystem: (system: UnitSystem) => void;
  rideFilter: RideFilter;
  setRideFilter: (filter: RideFilter) => void;
}

interface ThemeContextType {
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
}

// Data settings and theme are separate contexts on purpose. A theme switch
// must not invalidate the settings value, or every consumer of useSettings()
// (including the whole dashboard page and all its charts) re-renders just to
// repaint the background. The theme value only reaches the settings dialog.
const SettingsContext = createContext<SettingsContextType | undefined>(undefined);
const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function getStoredSettings() {
  const defaults = {
    unitSystem: 'imperial' as UnitSystem,
    rideFilter: 'all' as RideFilter,
    themeMode: 'auto' as ThemeMode,
  };
  if (typeof window === 'undefined') {
    return defaults;
  }
  const stored = localStorage.getItem(SETTINGS_STORAGE_KEY);
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      return {
        unitSystem: (parsed.unitSystem as UnitSystem) || 'imperial',
        rideFilter: (parsed.rideFilter as RideFilter) || 'all',
        themeMode: THEME_MODES.includes(parsed.themeMode) ? parsed.themeMode : 'auto',
      };
    } catch {
    }
  }
  return defaults;
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [unitSystem, setUnitSystemState] = useState<UnitSystem>(() => getStoredSettings().unitSystem);
  const [rideFilter, setRideFilterState] = useState<RideFilter>(() => getStoredSettings().rideFilter);
  const [themeMode, setThemeModeState] = useState<ThemeMode>(() => getStoredSettings().themeMode);

  // Read-modify-write of the stored settings, guarded: corrupted stored JSON
  // or unavailable storage must never crash a click handler.
  const persist = useCallback((next: { unitSystem?: UnitSystem; rideFilter?: RideFilter; themeMode?: ThemeMode }) => {
    let current: Record<string, unknown> = {};
    try {
      current = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}');
    } catch {
      // Corrupted stored settings: start fresh.
    }
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ ...current, ...next }));
    } catch {
      // Storage unavailable (private mode/quota): in-memory state still updates.
    }
  }, []);

  const setUnitSystem = useCallback((system: UnitSystem) => {
    setUnitSystemState(system);
    persist({ unitSystem: system });
  }, [persist]);

  const setRideFilter = useCallback((filter: RideFilter) => {
    setRideFilterState(filter);
    persist({ rideFilter: filter });
  }, [persist]);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    // Flip the attribute synchronously, in the click handler, so CSS reacts
    // in this frame instead of waiting for React's passive effect (which
    // runs after a paint). The effect below still handles Auto/system flips.
    document.documentElement.dataset.theme = resolveTheme(mode);
    setThemeModeState(mode);
    persist({ themeMode: mode });
  }, [persist]);

  // Resolve the stored mode onto <html data-theme> — the init script in the
  // root layout does this pre-paint; this effect keeps it true as the mode
  // changes and, in auto mode, as the system scheme flips.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.dataset.theme = themeMode === 'auto'
        ? (mq.matches ? 'dark' : 'light')
        : themeMode;
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [themeMode]);

  const settingsValue = useMemo(
    () => ({ unitSystem, setUnitSystem, rideFilter, setRideFilter }),
    [unitSystem, rideFilter, setUnitSystem, setRideFilter],
  );
  const themeValue = useMemo(() => ({ themeMode, setThemeMode }), [themeMode, setThemeMode]);

  return (
    <SettingsContext.Provider value={settingsValue}>
      <ThemeContext.Provider value={themeValue}>
        {children}
      </ThemeContext.Provider>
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

export function useThemeMode() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useThemeMode must be used within a SettingsProvider');
  }
  return context;
}

export const IMPERIAL = 'imperial' as const;
export const METRIC = 'metric' as const;
