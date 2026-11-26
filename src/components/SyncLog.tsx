'use client';

import { useState, type ReactNode } from 'react';
import { MiniTitleBar } from './MiniTitleBar';
import { dotLeader, makePrinter, useStagedPrint } from './staged-print';
import type { SyncEvent, SyncReport } from '@/lib/sync-types';
import { APP_VERSION } from '@/lib/version';

/**
 * The sync result of one client request: the server's diagnostics report
 * plus client-side timing. Built by page.tsx on every fetch.
 */
export interface SyncSection {
  report: SyncReport | null;
  durationMs: number | null;
  completedAt: number | null;
  ok: boolean;
  note?: string;
}

interface SyncLogProps {
  rangeSync: SyncSection | null;
  athleteSync: SyncSection | null;
  /** Range argument for the sync command, e.g. "last30" or "2026-05-01..2026-05-30". */
  rangeArg: string;
  rideFilter: string;
  /** True while a sync request is in flight. */
  busy: boolean;
  /** Fires the forced resync of both endpoints — the button below the console. */
  onRefresh: () => void;
  /** True only while that forced resync runs (the button spins; busy
   *  also covers selection loads, which disable without spinning). */
  refreshing: boolean;
  /** "21 rides · 412.8 km · 1204 tss" — the range section's payoff line. */
  punchline: string | null;
  /** "fitness ctl 62.1 · atl 48.3 · tsb +13.8" — shown with the athlete report. */
  fitnessLine: string | null;
  className?: string;
}

function fmtAge(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours >= 48 ? `${Math.floor(hours / 24)}d` : `${hours}h ${minutes % 60}m`;
}

function fmtDuration(ms: number): string {
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}

function fmtClock(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-US', { hour12: false });
}

// The mock's dotted leaders: label, dots to a fixed column, then the value.
const LEADER_WIDTH = 26;

function eventValue(event: SyncEvent): string {
  switch (event.source) {
    case 'cache':
      return [
        'CACHE',
        event.ageMs != null ? `age ${fmtAge(event.ageMs)}` : null,
        event.note,
      ].filter(Boolean).join(' · ');
    case 'upstream':
      return [
        'FETCH',
        event.ms != null ? fmtDuration(event.ms) : null,
        event.count != null ? `${event.count} rides` : null,
      ].filter(Boolean).join(' · ');
    case 'probe':
      return event.note ?? '';
    case 'invalidate':
      return ['INVALIDATED', event.note].filter(Boolean).join(' · ');
    case 'mock':
      return ['MOCK', event.note].filter(Boolean).join(' · ');
    default:
      return '';
  }
}

function eventClass(event: SyncEvent): string {
  if (event.ok === false) return 'c-err';
  switch (event.source) {
    case 'cache': return 'c-ok';
    case 'upstream': return 'c-yel';
    default: return 'c-dim';
  }
}

/**
 * One command's echo 
 */
function sectionCommandRow(command: string, section: SyncSection | null, busy: boolean): ReactNode {
  if (!section) return null;
  const force = !busy && (section.report?.events.some((e) => e.source === 'invalidate') ?? false);
  return (
    <>
      <span className="c-cyan">C:\EPIC&gt;</span>
      {' '}
      <span className="c-yel">{command}{force ? ' /force' : ''}</span>
    </>
  );
}

/**
 * One command's results
 */
function sectionDataRows(section: SyncSection | null, extraLine: string | null): ReactNode[] {
  if (!section) return [];
  const rows: ReactNode[] = [];
  const report = section.report;
  if (report) {
    report.events.forEach((event) => {
      rows.push(
        <>
          <span className="c-dim">{'   '}{dotLeader(event.label, LEADER_WIDTH)}</span>
          {' '}
          <span className={eventClass(event)}>{eventValue(event)}</span>
        </>
      );
    });
    rows.push(
      <>
        <span className="c-dim">{'   '}{dotLeader('upstream', LEADER_WIDTH)}</span>
        {' '}
        <span className={report.upstreamCalls > 0 ? 'c-yel' : 'c-ok'}>
          {report.upstreamCalls > 0
            ? `${report.upstreamCalls} calls · ${fmtDuration(report.upstreamMs)}`
            : '0 calls · served from cache'}
        </span>
      </>
    );
  }
  if (extraLine) rows.push(<span className="c-cyan">{'   '}{extraLine}</span>);
  if (section.ok) {
    const value = [
      'OK',
      section.durationMs != null ? fmtDuration(section.durationMs) : null,
      section.completedAt != null ? fmtClock(section.completedAt) : null,
    ].filter(Boolean).join(' · ');
    rows.push(
      <>
        <span className="c-dim">{'   '}{dotLeader('sync completed', LEADER_WIDTH)}</span>
        {' '}
        <span className="c-ok">{value}</span>
      </>
    );
  } else {
    rows.push(
      <>
        <span className="c-dim">{'   '}{dotLeader('sync failed', LEADER_WIDTH)}</span>
        {' '}
        <span className="c-err">FAIL{section.note ? ` · ${section.note}` : ''}</span>
      </>
    );
  }
  rows.push('');
  return rows;
}

/**
 * The Sync.log terminal: a DOS-style diagnostics console at the page
 * foot, showing what the latest syncs actually did — cache reads with
 * ages, upstream calls, probe outcomes, invalidations — plus
 * client-measured timing. Latest report per endpoint; no history
 * accumulation. 
 */
export function SyncLog({
  rangeSync,
  athleteSync,
  rangeArg,
  rideFilter,
  busy,
  onRefresh,
  refreshing,
  punchline,
  fitnessLine,
  className,
}: SyncLogProps) {
  const [collapsed, setCollapsed] = useState(false);
  const handleToggle = () => setCollapsed((value) => !value);

  const [selection, setSelection] = useState({ rangeArg, rideFilter, busy });

  const backend = rangeSync?.report?.backend ?? athleteSync?.report?.backend;
  const subtitle = backend
    ? `intervals.icu pipeline · store ${backend === 'redis' ? 'redis' : 'memory (dev)'}`
    : 'intervals.icu pipeline';

  // The script, counted before it is printed: the console's own
  // header and the range command are the pre-data head (both follow
  // the selection, not the fetch); each section's results wait for
  // its data, and the prompt closes the run.
  const rangeRows = sectionDataRows(rangeSync, punchline);
  const athleteRows = sectionDataRows(athleteSync, fitnessLine);
  const rangeCommand = sectionCommandRow(`sync /range:${rangeArg} /filter:${rideFilter}`, rangeSync, busy);
  const athleteCommand = sectionCommandRow(`athlete /filter:${rideFilter}`, athleteSync, busy);
  const headEnd = 3 + (rangeCommand ? 1 : 0); // banner + subtitle + gap0
  const total = headEnd + rangeRows.length + (athleteCommand ? 1 : 0) + athleteRows.length + 1;

  const { revealed, setRevealed } = useStagedPrint({ busy, headEnd, total });

  // Clear BEFORE the new selection registers
  const headChanged = selection.rangeArg !== rangeArg || selection.rideFilter !== rideFilter;
  const busyChanged = selection.busy !== busy;
  if (headChanged || busyChanged) {
    setSelection({ rangeArg, rideFilter, busy });
    if (headChanged || (busyChanged && !selection.busy)) setRevealed(0);
  }

  const lines: ReactNode[] = [];
  const print = makePrinter(lines, revealed);
  print('banner', <span className="c-cyan">epicpedal v{APP_VERSION} · SYNC CONSOLE</span>);
  print('subtitle', <span className="c-dim">{subtitle}</span>);
  print('gap0', '');
  if (rangeCommand) print('range-cmd', rangeCommand);
  rangeRows.forEach((row, i) => print(`range-${i}`, row));
  if (athleteCommand) print('athlete-cmd', athleteCommand);
  athleteRows.forEach((row, i) => print(`athlete-${i}`, row));
  print('prompt', <>
    <span className="c-cyan">C:\EPIC&gt;</span>
    {' '}
    <span className="cursor" />
  </>);

  return (
    <div className={['terminal', className].filter(Boolean).join(' ')}>
      <MiniTitleBar title="Sync.log" collapsed={collapsed} onToggle={handleToggle} variant="gray" />
      {!collapsed && (
        <>
          <div className="screen" aria-label="Sync diagnostics">
            <pre>{lines}</pre>
          </div>
          <button
            onClick={onRefresh}
            disabled={busy}
            className="tool-btn ml-2.5 mb-2.5"
            aria-label="Refresh"
            data-tip="Refresh"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>
        </>
      )}
    </div>
  );
}
