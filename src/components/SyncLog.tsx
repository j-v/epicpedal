'use client';

import { useState, type ReactNode } from 'react';
import { MiniTitleBar } from './MiniTitleBar';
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

function dotLeader(label: string): string {
  return (label + ' ').padEnd(LEADER_WIDTH, '.');
}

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
 * One command's block: the command line, the report's events, an upstream
 * summary, an optional payoff line, and the completion status. Returns an
 * array of pre-formatted lines (ReactNode) or null before the first sync.
 */
function sectionBlock(
  command: string,
  section: SyncSection | null,
  extraLine: string | null,
): ReactNode {
  if (!section) return null;
  const report = section.report;
  const force = report?.events.some((e) => e.source === 'invalidate') ?? false;
  const nodes: ReactNode[] = [
    <span key="prompt" className="c-cyan">C:\EPIC&gt;</span>,
    ' ',
    <span key="cmd" className="c-yel">{command}{force ? ' /force' : ''}</span>,
    '\n',
  ];
  if (report) {
    report.events.forEach((event, i) => {
      nodes.push(
        <span key={`l${i}`} className="c-dim">{'   '}{dotLeader(event.label)}</span>,
        ' ',
        <span key={`v${i}`} className={eventClass(event)}>{eventValue(event)}</span>,
        '\n',
      );
    });
    nodes.push(
      <span key="up-l" className="c-dim">{'   '}{dotLeader('upstream')}</span>,
      ' ',
      <span key="up-v" className={report.upstreamCalls > 0 ? 'c-yel' : 'c-ok'}>
        {report.upstreamCalls > 0
          ? `${report.upstreamCalls} calls · ${fmtDuration(report.upstreamMs)}`
          : '0 calls · served from cache'}
      </span>,
      '\n',
    );
  }
  if (extraLine) {
    nodes.push(<span key="extra" className="c-cyan">{'   '}{extraLine}</span>, '\n');
  }
  if (section.ok) {
    const value = [
      'OK',
      section.durationMs != null ? fmtDuration(section.durationMs) : null,
      section.completedAt != null ? fmtClock(section.completedAt) : null,
    ].filter(Boolean).join(' · ');
    nodes.push(
      <span key="done-l" className="c-dim">{'   '}{dotLeader('sync completed')}</span>,
      ' ',
      <span key="done-v" className="c-ok">{value}</span>,
      '\n',
    );
  } else {
    nodes.push(
      <span key="fail-l" className="c-dim">{'   '}{dotLeader('sync failed')}</span>,
      ' ',
      <span key="fail-v" className="c-err">FAIL{section.note ? ` · ${section.note}` : ''}</span>,
      '\n',
    );
  }
  nodes.push('\n');
  return nodes;
}

/**
 * The Sync.log terminal: a DOS-style diagnostics console at the page foot,
 * showing what the latest syncs actually did — cache reads with ages,
 * upstream calls, probe outcomes, invalidations — plus client-measured
 * timing. Latest report per endpoint; no history accumulation.
 */
export function SyncLog({
  rangeSync,
  athleteSync,
  rangeArg,
  rideFilter,
  busy,
  punchline,
  fitnessLine,
  className,
}: SyncLogProps) {
  const [collapsed, setCollapsed] = useState(false);
  const handleToggle = () => setCollapsed((value) => !value);

  const backend = rangeSync?.report?.backend ?? athleteSync?.report?.backend;
  const subtitle = backend
    ? `intervals.icu pipeline · store ${backend === 'redis' ? 'redis' : 'memory (dev)'}`
    : 'intervals.icu pipeline';

  return (
    <div className={['terminal', className].filter(Boolean).join(' ')}>
      <MiniTitleBar title="Sync.log" collapsed={collapsed} onToggle={handleToggle} variant="gray" />
      {!collapsed && (
        <div className="screen" aria-label="Sync diagnostics">
          <pre>
            <span className="c-cyan">epicpedal v{APP_VERSION} · SYNC CONSOLE</span>
            {'\n'}
            <span className="c-dim">{subtitle}</span>
            {'\n\n'}
            {sectionBlock(`sync /range:${rangeArg} /filter:${rideFilter}`, rangeSync, punchline)}
            {sectionBlock(`athlete /filter:${rideFilter}`, athleteSync, fitnessLine)}
            {busy && <span className="c-dim">{'   <sync in progress>'}</span>}
            {busy && '\n'}
            <span className="c-cyan">C:\EPIC&gt;</span>
            {' '}
            <span className="cursor" />
          </pre>
        </div>
      )}
    </div>
  );
}
