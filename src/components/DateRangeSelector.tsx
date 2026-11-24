'use client';

import { useState, useRef, useLayoutEffect, useCallback } from 'react';
import { DayPicker } from 'react-day-picker';
import { useDateRange, DatePreset, toISODate } from './DateRangeContext';
import 'react-day-picker/style.css';

// Chip buttons: most select a preset directly; two are UI-only expanders —
// 'rollingMenu' opens the trailing-window submenu, 'customPicker' opens the
// date inputs. Neither ever becomes the stored preset.
type ChipAction = DatePreset | 'rollingMenu' | 'customPicker';

const presets: { id: ChipAction; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'year', label: 'YTD' },
  { id: 'rollingMenu', label: 'Rolling' },
  { id: 'allTime', label: 'All Time' },
  { id: 'customPicker', label: 'Custom' },
];

const ROLLING_PRESETS: { id: DatePreset; label: string }[] = [
  { id: 'last7', label: '7d' },
  { id: 'last30', label: '30d' },
  { id: 'last90', label: '90d' },
  { id: 'last12m', label: '12mo' },
];

const isRollingPreset = (preset: DatePreset) =>
  preset === 'last7' || preset === 'last30' || preset === 'last90' || preset === 'last12m';

const isChipActive = (chip: ChipAction, preset: DatePreset) =>
  chip === preset ||
  (chip === 'rollingMenu' && isRollingPreset(preset)) ||
  (chip === 'customPicker' && preset === 'custom');

export function DateRangeSelector() {
  const { dateRange, setPreset, setCustomRange } = useDateRange();
  const [showCustomInputs, setShowCustomInputs] = useState(false);
  const [showRollingOptions, setShowRollingOptions] = useState(false);
  const [customStart, setCustomStart] = useState(dateRange.startDate);
  const [customEnd, setCustomEnd] = useState(dateRange.endDate);
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);
  const startPickerRef = useRef<HTMLDivElement>(null);
  const endPickerRef = useRef<HTMLDivElement>(null);

  const applyOffset = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const overflow = rect.right - window.innerWidth + 16;
    el.style.transform = overflow > 0 ? `translateX(${-overflow}px)` : '';
  }, []);

  useLayoutEffect(() => {
    if (showStartPicker && startPickerRef.current) {
      applyOffset(startPickerRef.current);
    }
  }, [showStartPicker, applyOffset]);

  useLayoutEffect(() => {
    if (showEndPicker && endPickerRef.current) {
      applyOffset(endPickerRef.current);
    }
  }, [showEndPicker, applyOffset]);

  const handlePresetClick = (preset: ChipAction) => {
    if (preset === 'rollingMenu') {
      setShowCustomInputs(false);
      setShowRollingOptions(prev => !prev);
    } else if (preset === 'customPicker') {
      setShowRollingOptions(false);
      setCustomStart(dateRange.startDate);
      setCustomEnd(dateRange.endDate);
      setShowCustomInputs(true);
    } else {
      setShowCustomInputs(false);
      setShowRollingOptions(false);
      setPreset(preset);
    }
  };

  const handleRollingSelect = (preset: DatePreset) => {
    setShowRollingOptions(false);
    setPreset(preset);
  };

  const handleCustomRangeApply = () => {
    if (customStart && customEnd) {
      setCustomRange(customStart, customEnd);
      setShowCustomInputs(false);
    }
  };

  const handleStartSelect = (date: Date | undefined) => {
    if (date) {
      setCustomStart(toISODate(date));
      setShowStartPicker(false);
    }
  };

  const handleEndSelect = (date: Date | undefined) => {
    if (date) {
      setCustomEnd(toISODate(date));
      setShowEndPicker(false);
    }
  };

  // Mirrors setCustomRange's validation: start <= end <= today. Without the
  // end check, Apply on a future end date was silently rejected with no
  // feedback.
  const today = toISODate(new Date());
  const isValidCustomRange = Boolean(
    customStart && customEnd && customStart <= customEnd && customEnd <= today
  );

  return (
    <div className="space-y-3">
      <div className="flex gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto scrollbar-hide">
        {presets.map((preset) => (
          <button
            key={preset.id}
            onClick={() => handlePresetClick(preset.id)}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
              isChipActive(preset.id, dateRange.preset)
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {showRollingOptions && (
        <div className="flex gap-2 p-3 bg-slate-50 dark:bg-slate-800 rounded-lg">
          {ROLLING_PRESETS.map(preset => (
            <button
              key={preset.id}
              onClick={() => handleRollingSelect(preset.id)}
              className={`px-4 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                dateRange.preset === preset.id
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      )}

      {showCustomInputs && (
        <div className="flex items-center gap-4 p-3 bg-slate-50 dark:bg-slate-800 rounded-lg">
          <div className="relative">
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">From</label>
            <button
              onClick={() => {
                setShowStartPicker(!showStartPicker);
                setShowEndPicker(false);
              }}
              className="px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-md bg-white dark:bg-slate-700 text-slate-900 dark:text-white"
            >
              {customStart}
            </button>
            {showStartPicker && (
              <div
                ref={startPickerRef}
                className="absolute top-full left-0 z-10 mt-1 bg-white dark:bg-slate-800 rounded-lg shadow-lg border border-slate-200 dark:border-slate-700"
              >
                <DayPicker
                  mode="single"
                  selected={new Date(customStart + 'T00:00:00')}
                  onSelect={handleStartSelect}
                  defaultMonth={new Date(customStart + 'T00:00:00')}
                  captionLayout="dropdown"
                  navLayout="around"
                  classNames={{
                    caption: 'text-sm font-medium text-slate-900 dark:text-white',
                    day: 'text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md',
                    selected: 'bg-blue-500 text-white rounded-md',
                    today: 'font-bold',
                    head_cell: 'text-slate-500 dark:text-slate-400 text-xs',
                    nav: 'text-slate-600 dark:text-slate-300',
                  }}
                />
              </div>
            )}
          </div>

          <div className="relative">
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">To</label>
            <button
              onClick={() => {
                setShowEndPicker(!showEndPicker);
                setShowStartPicker(false);
              }}
              className="px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-md bg-white dark:bg-slate-700 text-slate-900 dark:text-white"
            >
              {customEnd}
            </button>
            {showEndPicker && (
              <div
                ref={endPickerRef}
                className="absolute top-full left-0 z-10 mt-1 bg-white dark:bg-slate-800 rounded-lg shadow-lg border border-slate-200 dark:border-slate-700"
              >
                <DayPicker
                  mode="single"
                  selected={new Date(customEnd + 'T00:00:00')}
                  onSelect={handleEndSelect}
                  defaultMonth={new Date(customEnd + 'T00:00:00')}
                  captionLayout="dropdown"
                  navLayout="around"
                  classNames={{
                    caption: 'text-sm font-medium text-slate-900 dark:text-white',
                    day: 'text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md',
                    selected: 'bg-blue-500 text-white rounded-md',
                    today: 'font-bold',
                    head_cell: 'text-slate-500 dark:text-slate-400 text-xs',
                    nav: 'text-slate-600 dark:text-slate-300',
                  }}
                />
              </div>
            )}
          </div>

          <button
            onClick={handleCustomRangeApply}
            disabled={!isValidCustomRange}
            className="px-4 py-2 text-sm font-medium bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed self-end"
          >
            Apply
          </button>
        </div>
      )}
    </div>
  );
}