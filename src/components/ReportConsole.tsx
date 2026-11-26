'use client';

import { useState, type ReactNode } from 'react';
import { MiniTitleBar } from './MiniTitleBar';
import { dotLeader, makePrinter, useStagedPrint } from './staged-print';
import { APP_VERSION } from '@/lib/version';

/** The terminal colors the console's screen knows, its c-* classes.
 *  `dim` is for placeholder values ("—"), the dashboard's empty-value
 *  idiom. */
export type ReportTone = 'cyan' | 'yellow' | 'ok' | 'err' | 'dim';

/** One dotted-leader line of the script's stats block. page.tsx owns
 *  the content — units, locale, the form's sign — and picks the
 *  colors; the console only prints. `tail` is an optional second
 *  colored run after the value, for the form's band label. */
export interface ReportLine {
  label: string;
  value: string;
  tone: ReportTone;
  tail?: { text: string; tone: ReportTone };
}

interface ReportConsoleProps {
  /** "Q4 FY2026 Report" — quarterStamp()'s output; the script's product. */
  reportTitle: string;
  /** The selected range as the command's /range argument — full dotted
   *  dates ("2026.01.01-2026.11.25"), built by page.tsx
   *  (consoleDateArg). */
  dateArg: string;
  /** True while a run's data is in flight — a new selection (filter
   *  flip, range move) or a refresh click — until it lands. The screen
   *  clears when the flight starts, prints the pre-data head while it
   *  runs, and resumes the work lines on arrival. */
  busy: boolean;
  /** The range's live ride count; a change mid-flight is the run
   *  completing (kept, resumed), and one with no flight at all — if it
   *  ever slips past the busy flags — replays from the top. */
  rideCount: number;
  /** The active ride filter, echoed as the command's /filter flag. */
  rideFilter: string;
  /** The generating fetch's client-measured duration, in ms — the
   *  run's generation time, printed after the OK. Null hides it. */
  durationMs: number | null;
  /** The stats block: the period's live training numbers, one line
   *  each, in the order the script "computes" them. Constant length —
   *  the page passes "—" placeholders rather than dropping lines, so
   *  the reveal timers keep their targets. */
  stats: ReportLine[];
  /** Fires when a full transcript print completes. The page uses it to
   *  open the chart gate — the console is the prologue, and the heavy
   *  charts mount after it rather than overlap it. */
  onPrinted?: () => void;
  className?: string;
}

const TONE_CLASS: Record<ReportTone, string> = {
  cyan: 'c-cyan',
  yellow: 'c-yel',
  ok: 'c-ok',
  err: 'c-err',
  dim: 'c-dim',
};

// The mock's dotted leaders. Sync.log pads to the 26th column; this
// console stops at 23 so its longest line ("fitness", 46 mono columns)
// fits a phone screen without wrapping — a few fewer dots is a fair
// trade for a transcript that never wraps mid-value.
const LEADER_WIDTH = 23;

// The pre-data head — command, banner, buffers — prints while the
// selection's data is still in flight; the work lines wait for the
// fetch and continue from wherever the head stopped.
const HEAD_LINES = 3;

/**
 * Bike.exe — the fake build console above ANALYSIS.DAT. The window
 * carries the app's own name; the transcript it hosts is the report
 * "run": the command with its filter and range flags, the startup
 * gag, the period's training stats color-coded line by line, the
 * product title, an OK with the run's generation time in ms. Same
 * .terminal furniture as the Sync.log panel, a step larger type.
 * Pure theatre — no such program exists — but every number is the
 * loaded range's, so the script never disagrees with the dashboard
 * it frames.
 *
 * The printing machinery is shared with Sync.log (staged-print.tsx);
 * what this component owns is the script and the clearing: a new
 * selection (filter flip, range move) or a refresh click resets the
 * reveal during render — one paint ahead of the busy flag, so the
 * fresh command never flashes over the old transcript — the pre-data
 * head prints while the data is in flight, and the work lines resume
 * where the head stopped when the flight lands.
 */
export function ReportConsole({ reportTitle, dateArg, busy, rideCount, rideFilter, durationMs, stats, onPrinted, className }: ReportConsoleProps) {
  const [collapsed, setCollapsed] = useState(false);
  const handleToggle = () => setCollapsed((value) => !value);

  const [selection, setSelection] = useState({ dateArg, rideFilter, rideCount, busy });

  // The staged print (staged-print.tsx owns the cadence): the head is
  // the three pre-data lines, the full script adds the stats block and
  // the write/done/prompt tail, and the ride count is the wake signal
  // — a flight can land without the row count moving. onPrinted hands
  // the floor back, and the page opens the chart gate on it.
  const { revealed, setRevealed } = useStagedPrint({
    busy,
    headEnd: HEAD_LINES,
    total: stats.length + HEAD_LINES + 3, // + write + done + prompt
    wake: rideCount,
    onComplete: onPrinted,
  });

  // Clear BEFORE the new selection registers: the busy flag lands a
  // render late, so the selection's own props (the /date and /filter
  // flags, the ride count) reset the reveal here, during render — the
  // sanctioned adjust-state-on-prop-change pattern. The paint that
  // first shows the new selection is already cleared. Two more cases
  // clear here: a flight STARTING (a refresh click sets its flag
  // synchronously, so this is the refresh's first paint; a selection
  // already cleared a render earlier, a no-op), and a flightless count
  // change (defensive). A ride count that moves while a flight was in
  // progress is the run COMPLETING — the data landing — so it keeps
  // the printed head and the engine below continues the transcript.
  const headChanged = selection.dateArg !== dateArg || selection.rideFilter !== rideFilter;
  const countChanged = selection.rideCount !== rideCount;
  const flightStarting = busy && !selection.busy;
  if (headChanged || countChanged || selection.busy !== busy) {
    setSelection({ dateArg, rideFilter, rideCount, busy });
    if (headChanged || flightStarting || (countChanged && !selection.busy)) setRevealed(0);
  }

  // The script, in Sync.log's register: cyan prompt, yellow command,
  // dim leaders, colored stats, cyan product, green OK.
  const lines: ReactNode[] = [];
  const print = makePrinter(lines, revealed);

  // The invocation carries the selection itself, in Sync.log's flag
  // voice: the filter and the full dotted range on one line — both
  // dates keep their four-digit years, and a phone simply wraps.
  print('cmd', <>
    <span className="c-cyan">C:\&gt;</span>
    {' '}
    <span className="c-yel">report /range:{dateArg} /filter:{rideFilter}</span>
  </>);
  print('banner', <span className="c-cyan">{`EpicPedal v${APP_VERSION} · Enterprise Report Generator`}</span>);
  print('buffers', <>
  {/* LEADER_WIDTH +1 as 2 fs condense to one glyph on vt323 font */}
    <span className="c-dim">{'   '}{dotLeader('Intelligence buffers', LEADER_WIDTH + 1)  }</span> 
    {' '}
    <span className="c-dim">ALLOCATED</span>
  </>);
  stats.forEach((stat, i) => {
    print(`stat-${i}`, <>
      <span className="c-dim">{'   '}{dotLeader(stat.label, LEADER_WIDTH)}</span>
      {' '}
      <span className={TONE_CLASS[stat.tone]}>{stat.value}</span>
      {stat.tail && <>
        {' '}
        <span className={TONE_CLASS[stat.tail.tone]}>{stat.tail.text}</span>
      </>}
    </>);
  });
  print('write', <>
    <span className="c-dim">{'   '}{dotLeader('Writing', LEADER_WIDTH)}</span>
    {' '}
    <span className="c-cyan">{reportTitle}</span>
  </>);
  // The completion line, in Sync.log's register — OK plus the run's
  // generation time: the fetch's client-measured duration, raw ms.
  print('done', <>
    <span className="c-dim">{'   '}{dotLeader('Report generated', LEADER_WIDTH)}</span>
    {' '}
    <span className="c-ok">{`OK${durationMs != null ? ` · ${Math.round(durationMs)}ms` : ''}`}</span>
  </>);
  print('prompt', <>
    <span className="c-cyan">C:\&gt;</span>
    {' '}
    <span className="cursor" />
  </>);

  return (
    <div className={['terminal', className].filter(Boolean).join(' ')}>
      <MiniTitleBar title="Bike.exe" collapsed={collapsed} onToggle={handleToggle} variant="gray" />
      {!collapsed && (
        <div className="screen qr-screen" aria-label="Quarterly report build">
          <pre>{lines}</pre>
        </div>
      )}
    </div>
  );
}
