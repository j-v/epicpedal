'use client';

import { useEffect, useState, type ReactNode } from 'react';

// The reveal cadence both consoles share: a short beat of dead screen,
// then one row every step — a full transcript lands in just over a
// second.
export const SCRIPT_START_MS = 150;
export const SCRIPT_STEP_MS = 125;

/** The dotted leaders — label, dots to a fixed column, then the value.
 *  Each console picks its own column. */
export function dotLeader(label: string, width: number): string {
  return (label + ' ').padEnd(width, '.');
}

/** The transcript writer: rows land as hidden .qr-line spans (the
 *  reveal CSS lives in globals.css) that `revealed` flips visible in
 *  order — the console builds its script with plain print() calls. */
export function makePrinter(lines: ReactNode[], revealed: number) {
  return (key: string, content: ReactNode) => {
    const index = lines.length;
    lines.push(
      <span
        key={key}
        className={['qr-line', index < revealed ? 'on' : ''].filter(Boolean).join(' ')}
      >
        {content}
        {'\n'}
      </span>
    );
  };
}

interface StagedPrintOptions {
  /** True while the run's data is in flight — only the head rows are
   *  schedulable; the work rows wait for the fetch. */
  busy: boolean;
  /** The pre-data head's row count — the schedulable ceiling while a
   *  flight is in progress. */
  headEnd: number;
  /** The full script's row count. */
  total: number;
  /** A value that changes when a flight lands without the row count
   *  moving (Bike.exe passes the ride count) — the wake signal. */
  wake?: number;
  /** Fires when the full script has printed; never while busy. */
  onComplete?: () => void;
}

/**
 * The staged print engine consoles run. Rows sit in the DOM
 * hidden and the reveal flips them visible one per beat, each beat
 * armed only after the previous row's frame ran — a rAF confirms the
 * frame, then the step counts from there. Chained, not wall-clock:
 * chained pacing  pauses and resumes one beat after frames flow again. 
 * Deliberately no CSS animation machinery either: mobile WebKit cancels
 * animation-delay staggers mid-run. No prefers-reduced-motion gate, 
 * deliberately: staged text is not motion — the page's real movement 
 * (matrix rain bubbles) stays gated in CSS.
 *
 */
export function useStagedPrint({ busy, headEnd, total, wake = 0, onComplete }: StagedPrintOptions) {
  const [revealed, setRevealed] = useState(0);

  // Scheduling only — the component's render-phase reset does the
  // clearing. In flight (busy), the head prints and the work rows
  // wait; on landing (busy false again, or a late section growing the
  // script), the rows not yet on screen resume at the same cadence.
  // Math.max keeps the count monotonic within a run should the script
  // ever grow and the effect re-fire.
  useEffect(() => {
    const from = busy ? Math.min(revealed, headEnd) : revealed;
    const until = busy ? headEnd : total;
    if (from >= until) return;
    // The opening beat on a fresh screen, the step beat when resuming.
    const first = from === 0 ? SCRIPT_START_MS : SCRIPT_STEP_MS;
    let shown = from;
    let raf = 0;
    let timer = 0;
    const reveal = () => {
      shown += 1;
      setRevealed((prev) => Math.max(prev, shown));
      if (!busy && shown === until) onComplete?.();
      if (shown < until) {
        raf = requestAnimationFrame(() => {
          timer = window.setTimeout(reveal, SCRIPT_STEP_MS);
        });
      }
    };
    // The opening beat waits for the first frame to run; resume beats
    // wait one step after the last revealed row.
    raf = requestAnimationFrame(() => {
      timer = window.setTimeout(reveal, first);
    });
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
    // `revealed` (the resume point), `headEnd`, and `total` are reads
    // of the render that re-ran this effect; as dependencies they
    // would cancel the print on every row. `onComplete` is only ever
    // the page's idempotent set-state. `wake` is the one extra signal
    // that a flight landed without the row count moving.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, headEnd, total, wake]);

  return { revealed, setRevealed };
}
