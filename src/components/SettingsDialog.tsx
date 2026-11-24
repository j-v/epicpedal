'use client';

import { useEffect, useRef } from 'react';
import { Panel } from './Panel';
import { useSettings, useThemeMode, IMPERIAL, METRIC, type ThemeMode } from './SettingsContext';

interface SettingsDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

const THEME_OPTIONS: { mode: ThemeMode; label: string; sub: string }[] = [
  { mode: 'light', label: 'Daylight', sub: 'light mode' },
  { mode: 'dark', label: 'Phosphor', sub: 'dark mode' },
  { mode: 'auto', label: 'Auto', sub: 'follow system' },
];

export function SettingsDialog({ isOpen, onClose }: SettingsDialogProps) {
  const { unitSystem, setUnitSystem } = useSettings();
  const { themeMode, setThemeMode } = useThemeMode();
  const dialogRef = useRef<HTMLDivElement>(null);

  // The dialog mounts only while open (the host guards the portal), so
  // mount-time is open-time: take focus so keyboard users land inside,
  // and let Escape close.
  useEffect(() => {
    dialogRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!isOpen) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      tabIndex={-1}
      className="fixed inset-0 z-50 flex items-center justify-center"
    >
      <div
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
      />
      <Panel title="Settings" collapsible={false} className="relative w-full max-w-md mx-4">
        <div className="p-6">
          <div className="m-label mb-2">Theme</div>
          <div className="flex gap-2 mb-6">
            {THEME_OPTIONS.map(option => (
              <button
                key={option.mode}
                onClick={() => setThemeMode(option.mode)}
                className={`chunk flex-1 leading-snug ${themeMode === option.mode ? 'on' : ''}`}
              >
                <span className="block">{option.label}</span>
                <span className="block text-[12px] font-normal tracking-normal">{option.sub}</span>
              </button>
            ))}
          </div>

          <div className="m-label mb-2">Units</div>
          <div className="flex gap-2 mb-6">
            <button
              onClick={() => setUnitSystem(METRIC)}
              className={`chunk flex-1 leading-snug ${unitSystem === METRIC ? 'on' : ''}`}
            >
              <span className="block">Metric</span>
              <span className="block text-[12px] font-normal tracking-normal">km / m</span>
            </button>
            <button
              onClick={() => setUnitSystem(IMPERIAL)}
              className={`chunk flex-1 leading-snug ${unitSystem === IMPERIAL ? 'on' : ''}`}
            >
              <span className="block">Imperial</span>
              <span className="block text-[12px] font-normal tracking-normal">mi / ft</span>
            </button>
          </div>

          <button onClick={onClose} className="aqua-btn w-full">
            Done
          </button>
        </div>
      </Panel>
    </div>
  );
}
