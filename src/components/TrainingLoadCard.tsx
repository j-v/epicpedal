'use client';

import { Panel } from './Panel';

interface TrainingLoadCardProps {
  ctl: number | null;
  atl: number | null;
  tsb: number | null;
}

// TSB (Form) interpretation thresholds.
const TSB_LABELS: [number, string][] = [
  [20, 'Transition'],
  [5, 'Fresh'],
  [-10, 'Neutral'],
  [-30, 'Optimal'],
];
const TSB_LABEL_DEFAULT = 'High Risk';

// Theme band classes per TSB range, mirroring the labels above.
// The classes carry era hues in light mode and CGA-16 hues in dark.
const TSB_CLASSES: [number, string][] = [
  [20, 'tsb-trans'],
  [5, 'tsb-fresh'],
  [-10, 'tsb-neutral'],
  [-30, 'tsb-optimal'],
];
const TSB_CLASS_DEFAULT = 'tsb-risk';

export function TrainingLoadCard({ ctl, atl, tsb }: TrainingLoadCardProps) {
  const labelFor = (tsb: number | null) => {
    if (tsb === null) return '—';
    for (const [threshold, label] of TSB_LABELS) {
      if (tsb > threshold) return label;
    }
    return TSB_LABEL_DEFAULT;
  };

  const classFor = (tsb: number | null) => {
    if (tsb === null) return 'tsb-neutral';
    for (const [threshold, className] of TSB_CLASSES) {
      if (tsb > threshold) return className;
    }
    return TSB_CLASS_DEFAULT;
  };

  // These wellness values are current-day; the title carries today's date
  // so "current" is stated, not implied.
  const today = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <Panel title={`Training Load — ${today}`}>
      <div className="card-body grid grid-cols-3 gap-3">
        <div className="min-w-0">
          <div className="m-label">CTL (Fitness)</div>
          <div className="plot m-field">
            <span className="m-value">{ctl != null ? ctl.toLocaleString() : '—'}</span>
          </div>
        </div>
        <div className="min-w-0">
          <div className="m-label">ATL (Fatigue)</div>
          <div className="plot m-field">
            <span className="m-value">{atl != null ? atl.toLocaleString() : '—'}</span>
          </div>
        </div>
        <div className="min-w-0">
          <div className="m-label">TSB ({labelFor(tsb)})</div>
          <div className="plot m-field">
            <span className={`m-value ${classFor(tsb)}`}>{tsb != null ? tsb.toLocaleString() : '—'}</span>
          </div>
        </div>
      </div>
    </Panel>
  );
}
