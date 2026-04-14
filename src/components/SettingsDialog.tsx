'use client';

import { useSettings, IMPERIAL, METRIC } from './SettingsContext';

interface SettingsDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SettingsDialog({ isOpen, onClose }: SettingsDialogProps) {
  const { unitSystem, setUnitSystem } = useSettings();

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
      />
      <div className="relative bg-white dark:bg-slate-800 rounded-xl shadow-xl p-6 w-full max-w-md mx-4">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-4">
          Settings
        </h2>
        
        <div className="mb-6">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
            Units
          </label>
          <div className="flex gap-2">
            <button
              onClick={() => setUnitSystem(METRIC)}
              className={`flex-1 py-2 px-4 rounded-lg border-2 transition-colors ${
                unitSystem === METRIC
                  ? 'border-orange-500 bg-orange-50 dark:bg-orange-900/20 text-orange-700 dark:text-orange-300'
                  : 'border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-500'
              }`}
            >
              <div className="font-medium">Metric</div>
              <div className="text-xs">km / m</div>
            </button>
            <button
              onClick={() => setUnitSystem(IMPERIAL)}
              className={`flex-1 py-2 px-4 rounded-lg border-2 transition-colors ${
                unitSystem === IMPERIAL
                  ? 'border-orange-500 bg-orange-50 dark:bg-orange-900/20 text-orange-700 dark:text-orange-300'
                  : 'border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-500'
              }`}
            >
              <div className="font-medium">Imperial</div>
              <div className="text-xs">mi / ft</div>
            </button>
          </div>
        </div>

        <button
          onClick={onClose}
          className="w-full py-2 px-4 bg-orange-500 hover:bg-orange-600 text-white rounded-lg font-medium transition-colors"
        >
          Done
        </button>
      </div>
    </div>
  );
}