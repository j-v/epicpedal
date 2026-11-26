'use client';

import { useEffect, useRef } from 'react';

// A quiet phosphor "rain" for the dark (Phosphor) theme.
const GLYPHS = '0123456789';
const FONT_SIZE = 22;
const LINE_HEIGHT = 28;
const COLUMN_WIDTH = 44;
const BASE_ALPHA = 0.11;
// Leading glyph is only a touch brighter than the trail — enough to read as
// a head without the bright "bullet" that made the streaks pop too hard.
const HEAD_ALPHA = 0.17;
// Fallback if the lever below can't be parsed (e.g. light mode, where
// --phos-hue is undefined and the rain never runs anyway).
const CALM_RAIN_RGB = '155, 190, 168';
// The rain follows the theme's master color lever (--phos-hue in
// globals.css) so the backdrop always matches the ink. Custom properties
// come back as authored (e.g. "#39ff14"), so a tiny hex parse covers
// every realistic lever value; anything else keeps CALM_RAIN_RGB.
const rainRgbFromLever = (raw: string): string => {
  const hex = raw.trim().replace(/^#/, '');
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  return /^[0-9a-f]{6}$/i.test(full)
    ? [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)).join(', ')
    : CALM_RAIN_RGB;
};
// The glyphs crawl at a few rows per second — 60fps buys nothing
// visible. 
const FRAME_INTERVAL = 1000 / 30;

interface Column {
  x: number; // horizontal position of the column
  head: number; // row of the leading glyph (can start above the viewport)
  drawnHead: number; // the head row at the last paint — the diffing key
  speed: number; // rows per second
  length: number; // trail length in rows
  glyphs: string[]; // stable glyphs, so the field shimmers instead of strobing
}

const randomGlyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
const wrap = (n: number, size: number) => ((n % size) + size) % size;

export default function MatrixRain() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let columns: Column[] = [];
    let rainRgb = CALM_RAIN_RGB;
    let width = 0;
    let height = 0;
    let rows = 0;
    let raf = 0;
    let last = 0;
    let running = false;

    // next/font exposes the resolved family as a CSS variable; canvas needs
    // a real font string, so read it off the root element.
    const fontFamily =
      getComputedStyle(document.documentElement)
        .getPropertyValue('--font-vt323')
        .trim() || 'monospace';

    // The full repaint — resize and first paint only; frames paint
    // incrementally below.
    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      for (const col of columns) {
        const head = Math.floor(col.head);
        for (let i = 0; i < col.length; i++) {
          const row = head - i;
          if (row < 0 || row > rows) continue;
          const fade = 1 - i / col.length;
          const alpha = i === 0 ? HEAD_ALPHA : BASE_ALPHA * fade * fade;
          ctx.fillStyle = `rgba(${rainRgb}, ${alpha.toFixed(3)})`;
          ctx.fillText(col.glyphs[wrap(row, col.glyphs.length)], col.x, row * LINE_HEIGHT);
        }
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = `${FONT_SIZE}px ${fontFamily}`;
      ctx.textBaseline = 'top';

      rows = Math.ceil(height / LINE_HEIGHT) + 1;
      const count = Math.ceil(width / COLUMN_WIDTH);
      columns = Array.from({ length: count }, (_, i) => {
        const head = -Math.random() * rows * 1.5;
        return {
          x: i * COLUMN_WIDTH + 3,
          head,
          drawnHead: Math.floor(head),
          speed: 2 + Math.random() * 3,
          length: 5 + Math.floor(Math.random() * 6),
          glyphs: Array.from({ length: rows + 64 }, randomGlyph),
        };
      });
      draw(); // repaint immediately so a resize never leaves a blank frame
    };

    const frame = (t: number) => {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      if (t - last < FRAME_INTERVAL) return;
      const dt = last ? Math.min((t - last) / 1000, 0.05) : 0;
      last = t;

      for (const col of columns) {
        col.head += col.speed * dt;
        if (col.head - col.length > rows) {
          col.head = -Math.random() * rows * 0.8;
          col.speed = 2 + Math.random() * 3;
          col.length = 5 + Math.floor(Math.random() * 6);
        }
        // Rare glyph swaps give a faint flicker at the leading edge —
        // always on the head row.
        let swappedRow = -1;
        if (Math.random() < 0.08) {
          swappedRow = wrap(Math.floor(col.head), col.glyphs.length);
          col.glyphs[swappedRow] = randomGlyph();
        }
        const head = Math.floor(col.head);
        if (head !== col.drawnHead) {
          // A crossing shifts the whole trail's fade by one row, so the
          // repaint band is the union of the old and new trails — a
          // length+2-row sliver, not the full column.
          const top = (Math.min(head, col.drawnHead) - col.length - 1) * LINE_HEIGHT;
          const bottom = (Math.max(head, col.drawnHead) + 1) * LINE_HEIGHT;
          ctx.clearRect(col.x - 5, top, COLUMN_WIDTH - 10, bottom - top);
          for (let i = 0; i < col.length; i++) {
            const row = head - i;
            if (row < 0 || row > rows) continue;
            const fade = 1 - i / col.length;
            const alpha = i === 0 ? HEAD_ALPHA : BASE_ALPHA * fade * fade;
            ctx.fillStyle = `rgba(${rainRgb}, ${alpha.toFixed(3)})`;
            ctx.fillText(col.glyphs[wrap(row, col.glyphs.length)], col.x, row * LINE_HEIGHT);
          }
          col.drawnHead = head;
        } else if (swappedRow >= 0) {
          // Nothing crossed — repaint just the swapped cell.
          ctx.clearRect(col.x - 5, swappedRow * LINE_HEIGHT, COLUMN_WIDTH - 10, LINE_HEIGHT);
          ctx.fillStyle = `rgba(${rainRgb}, ${HEAD_ALPHA.toFixed(3)})`;
          ctx.fillText(col.glyphs[wrap(swappedRow, col.glyphs.length)], col.x, swappedRow * LINE_HEIGHT);
        }
      }
    };

    const sync = () => {
      // Re-read on every sync (cheap): the lever only exists in dark
      // mode, and the observer fires on each theme flip.
      rainRgb = rainRgbFromLever(
        getComputedStyle(document.documentElement).getPropertyValue('--phos-hue')
      );
      const shouldRun =
        document.documentElement.dataset.theme === 'dark' &&
        !reducedMotion.matches &&
        !document.hidden;
      if (shouldRun && !running) {
        running = true;
        last = 0;
        raf = requestAnimationFrame(frame);
      } else if (!shouldRun && running) {
        running = false;
        cancelAnimationFrame(raf);
        ctx.clearRect(0, 0, width, height);
      }
    };

    const themeObserver = new MutationObserver(sync);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    document.addEventListener('visibilitychange', sync);
    reducedMotion.addEventListener('change', sync);
    window.addEventListener('resize', resize);

    resize();
    sync();

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      themeObserver.disconnect();
      document.removeEventListener('visibilitychange', sync);
      reducedMotion.removeEventListener('change', sync);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="matrix-rain" aria-hidden="true" />;
}
