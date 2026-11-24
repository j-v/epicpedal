'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { InfoDialog } from './InfoDialog';

/**
 * Owns the About dialog's open state locally, mirroring SettingsDialogHost.
 */
export function InfoDialogHost() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="tool-btn"
        aria-label="About this dashboard"
        data-tip="About"
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      </button>
      {open &&
        createPortal(
          <InfoDialog isOpen={open} onClose={() => setOpen(false)} />,
          document.body,
        )}
    </>
  );
}
