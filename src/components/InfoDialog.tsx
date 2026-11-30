'use client';

import { useEffect, useRef } from 'react';
import Image from 'next/image';
import { Panel } from './Panel';
import { APP_VERSION } from '@/lib/version';
import { INTERVALS_URL, REPO_URL, SELF_HOSTING_URL, LICENSE_URL, ISSUES_URL } from '@/lib/links';

interface InfoDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * The About box: what this dashboard is, where the data comes from, and
 * how to run your own copy. Same window furniture as Settings.
 */
export function InfoDialog({ isOpen, onClose }: InfoDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  // Mounted only while open (the host guards the portal), so mount-time is
  // open-time: take focus so keyboard users land inside, and let Escape close.
  useEffect(() => {
    dialogRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!isOpen) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="About"
      tabIndex={-1}
      className="fixed inset-0 z-50 flex items-center justify-center"
    >
      <div
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
      />
      <Panel title="About" collapsible={false} className="relative w-full max-w-md mx-4">
        <div className="p-6">
          <Image
            src="/super-gravel-cropped.jpg"
            alt="The bike and the human behind these stats"
            width={591}
            height={619}
            sizes="(max-width: 480px) calc(100vw - 80px), 400px"
            className="about-hero"
          />
          <div className="about-copy">
            <p>
              This dashboard shows my personal training stats, synced from{' '}
              <a
                className="classic-link"
                href={INTERVALS_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                intervals.icu
              </a>
              .
            </p>
            <p>
              Want your own? File a{' '}
              <a
                className="classic-link"
                href={ISSUES_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
              GitHub issue
              </a> {' '}
               or {' '}
              <a
                className="classic-link"
                href={SELF_HOSTING_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                run your own copy
              </a>{' '}
              with your intervals.icu API key — the README has a one-command
              Docker setup.
            </p>
            <p>
              Free and{' '}
              <a
                className="classic-link"
                href={LICENSE_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                AGPL-3.0 licensed
              </a>
              .
            </p>
            <p>
              Cheers,
              <br />
              Jon
            </p>
          </div>

          <div className="about-meta">
            service pack {APP_VERSION} ·{' '}
            <a
              className="classic-link"
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              source on GitHub
            </a>
          </div>

          <button onClick={onClose} className="aqua-btn w-full mt-6">
            Close
          </button>
        </div>
      </Panel>
    </div>
  );
}
