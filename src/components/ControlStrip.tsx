'use client';

import type { ReactNode } from 'react';

export function ControlStrip({ children, className }: { children?: ReactNode; className?: string }) {
  return <div className={['ctrl', 'bevel-out', className].filter(Boolean).join(' ')}>{children}</div>;
}
