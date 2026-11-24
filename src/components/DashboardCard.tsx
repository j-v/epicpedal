'use client';

import { Panel } from './Panel';

interface DashboardCardProps {
  title: string;
  value: string | number | null;
  unit?: string;
  subtitle?: string;
}

export function DashboardCard({
  title,
  value,
  unit,
  subtitle,
}: DashboardCardProps) {
  const displayValue = value ?? '—';

  return (
    <Panel title={title}>
      <div className="card-body">
        <div className="card-value-row">
          <span className="card-value">{displayValue}</span>
          {unit && <span className="card-unit">{unit}</span>}
        </div>
        {subtitle && <p className="card-sub">{subtitle}</p>}
      </div>
    </Panel>
  );
}
