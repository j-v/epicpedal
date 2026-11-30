'use client';

import { Panel } from './Panel';

interface TrainingLoadCardProps {
  ctl: number | null;
  atl: number | null;
  tsb: number | null;
}

// Form (TSB) interpretation thresholds.
const FORM_LABELS: [number, string][] = [
  [20, 'Transition'],
  [5, 'Fresh'],
  [-10, 'Grey Zone'],
  [-30, 'Optimal'],
];
const FORM_LABEL_DEFAULT = 'High Risk';

// Theme band classes per Form range, mirroring the labels above.
// The classes carry era hues in light mode and CGA-16 hues in dark.
const FORM_CLASSES: [number, string][] = [
  [20, 'tsb-trans'],
  [5, 'tsb-fresh'],
  [-10, 'tsb-grey'],
  [-30, 'tsb-optimal'],
];
const FORM_CLASS_DEFAULT = 'tsb-risk';

/** The form band's label for a TSB value — "> 20 Transition" down to
 *  High Risk, '—' when unknown. */
export function formLabel(tsb: number | null): string {
  if (tsb === null) return '—';
  for (const [threshold, label] of FORM_LABELS) {
    if (tsb > threshold) return label;
  }
  return FORM_LABEL_DEFAULT;
}

export function TrainingLoadCard({ ctl, atl, tsb }: TrainingLoadCardProps) {
  const classFor = (tsb: number | null) => {
    if (tsb === null) return 'tsb-grey';
    for (const [threshold, className] of FORM_CLASSES) {
      if (tsb > threshold) return className;
    }
    return FORM_CLASS_DEFAULT;
  };

  // These wellness values are current-day; the title carries today's date
  // so "current" is stated, not implied.
  const today = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <Panel className="panel-fill" title={`Training Load — ${today}`}>
      <div className="card-body metric-grid">
        <div className="metric-cell">
          <div className="m-label">Fitness</div>
          <div className="plot m-field">
            <span className="m-value">{ctl != null ? ctl.toLocaleString() : '—'}</span>
          </div>
        </div>
        <div className="metric-cell">
          <div className="m-label">Fatigue</div>
          <div className="plot m-field">
            <span className="m-value">{atl != null ? atl.toLocaleString() : '—'}</span>
          </div>
        </div>
        <div className="metric-cell">
          <div className="m-label">Form ({formLabel(tsb)})</div>
          <div className="plot m-field">
            <span className={`m-value ${classFor(tsb)}`}>{tsb != null ? tsb.toLocaleString() : '—'}</span>
          </div>
        </div>
      </div>
    </Panel>
  );
}
