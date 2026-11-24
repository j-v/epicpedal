'use client';

import { useState, type ReactNode } from 'react';
import { MiniTitleBar } from './MiniTitleBar';

interface DocumentGroupProps {
  title: string;
  children: ReactNode;
  className?: string;
}

/**
 * A subtle MDI parent window — thin outline border, faint aero glass, and
 * a chassis-gray title bar. Groups related panels ("Athlete", "Trends")
 * the way a Windows 3.1 multiple-document interface frames its children.
 * Collapsible to its title bar like any panel window.
 */
export function DocumentGroup({ title, children, className }: DocumentGroupProps) {
  const [collapsed, setCollapsed] = useState(false);
  const handleToggle = () => setCollapsed(value => !value);

  return (
    <section className={['mdi-window', className].filter(Boolean).join(' ')}>
      <MiniTitleBar title={title} collapsed={collapsed} onToggle={handleToggle} variant="gray" />
      {!collapsed && <div className="mdi-body">{children}</div>}
    </section>
  );
}
