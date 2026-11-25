'use client';

import type { ReactNode } from 'react';

export function ControlStrip({ children }: { children?: ReactNode }) {
  return <div className="ctrl bevel-out">{children}</div>;
}
