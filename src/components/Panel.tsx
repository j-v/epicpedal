'use client';

import { useState, type ReactNode } from 'react';
import { MiniTitleBar } from './MiniTitleBar';

interface PanelProps {
  title: string;
  children: ReactNode;
  className?: string;
  /** Set false for windows that should never collapse (e.g. the dialog). */
  collapsible?: boolean;
}

/**
 * A glass window with a 3.1 mini title bar. The right-hand title-bar box
 * collapses the window to just its title bar.
 */
export function Panel({ title, children, className, collapsible = true }: PanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const handleToggle = () => setCollapsed(value => !value);

  const isCollapsed = collapsible && collapsed;
  const cls = ['panel', isCollapsed && 'is-collapsed', className].filter(Boolean).join(' ');

  return (
    <div className={cls}>
      <MiniTitleBar
        title={title}
        collapsed={collapsed}
        onToggle={collapsible ? handleToggle : undefined}
      />
      {!isCollapsed && children}
    </div>
  );
}
