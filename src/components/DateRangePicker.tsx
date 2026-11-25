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

// "MAY 1 – MAY 30, 2026" — the selected range as a DOS date chip.
function formatRangeChip(startDate: string, endDate: string): string {
  const start = new Date(startDate + 'T00:00:00');
  const end = new Date(endDate + 'T00:00:00');
  const sameYear = start.getFullYear() === end.getFullYear();
  const startLabel = start.toLocaleDateString('en-US', sameYear
    ? { month: 'short', day: 'numeric' }
    : { month: 'short', day: 'numeric', year: 'numeric' });
  const endLabel = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return `${startLabel} – ${endLabel}`.toUpperCase();
}

/**
 * The date-range picker: preset chips plus the range indicator in one
 * 3.1 chassis, with the rolling-window submenu and custom date inputs as
 * expandable chassis rows below. Bound to the DateRangeContext, so it
 * renders wherever the range it controls is displayed — inside the
 * Period Analytics window, above the Aggregates it feeds.
 */
export function DateRangePicker({ className }: { className?: string }) {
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
    <div className={['space-y-3', className].filter(Boolean).join(' ')}>
      <div className="ctrl bevel-out">
        {presets.map((preset) => (
          <button
            key={preset.id}
            onClick={() => handlePresetClick(preset.id)}
            className={`chunk whitespace-nowrap ${isChipActive(preset.id, dateRange.preset) ? 'on' : ''}`}
          >
            {preset.label}
          </button>
        ))}
        <span className="date-chip">
          {formatRangeChip(dateRange.startDate, dateRange.endDate)}
        </span>
      </div>

      {showRollingOptions && (
        <div className="ctrl bevel-out">
          {ROLLING_PRESETS.map(preset => (
            <button
              key={preset.id}
              onClick={() => handleRollingSelect(preset.id)}
              className={`chunk whitespace-nowrap ${dateRange.preset === preset.id ? 'on' : ''}`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      )}

      {showCustomInputs && (
        <div className="ctrl bevel-out">
          <div className="relative">
            <label className="m-label mb-1 block">From</label>
            <button
              onClick={() => {
                setShowStartPicker(!showStartPicker);
                setShowEndPicker(false);
              }}
              className="date-chip"
            >
              {customStart}
            </button>
            {showStartPicker && (
              <div
                ref={startPickerRef}
                className="panel absolute top-full left-0 z-10 mt-1"
              >
                <DayPicker
                  mode="single"
                  selected={new Date(customStart + 'T00:00:00')}
                  onSelect={handleStartSelect}
                  defaultMonth={new Date(customStart + 'T00:00:00')}
                  captionLayout="dropdown"
                  navLayout="around"
                />
              </div>
            )}
          </div>

          <div className="relative">
            <label className="m-label mb-1 block">To</label>
            <button
              onClick={() => {
                setShowEndPicker(!showEndPicker);
                setShowStartPicker(false);
              }}
              className="date-chip"
            >
              {customEnd}
            </button>
            {showEndPicker && (
              <div
                ref={endPickerRef}
                className="panel absolute top-full left-0 z-10 mt-1"
              >
                <DayPicker
                  mode="single"
                  selected={new Date(customEnd + 'T00:00:00')}
                  onSelect={handleEndSelect}
                  defaultMonth={new Date(customEnd + 'T00:00:00')}
                  captionLayout="dropdown"
                  navLayout="around"
                />
              </div>
            )}
          </div>

          <button
            onClick={handleCustomRangeApply}
            disabled={!isValidCustomRange}
            className="aqua-btn self-end"
          >
            Apply
          </button>
        </div>
      )}
    </div>
  );
}
