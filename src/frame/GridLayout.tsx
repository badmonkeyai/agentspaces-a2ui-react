/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The grid layout: a responsive dashboard of whole surfaces. Twelve columns (or the design's number) where the grid is
// 1024 px wide or more, six from 640 to 1023 px, one below 640 px. The widths are the grid's own (CSS container
// queries), never the window's, so a dashboard reads the same full page, in a preview and in an MCP App's frame.
import type { CSSProperties, ReactNode } from 'react';

export interface GridArea {
  /** The surface the area draws. */
  surface: string;
  /** A name for the area (its page's title); the surface id when absent. */
  label?: string;
  /** Columns at 1024 px and wider (1 to columns), 12 by default. */
  colSpan?: number;
  /** Rows the area takes at 640 px and wider, 1 by default. */
  rowSpan?: number;
  /** Columns from 640 to 1023 px (1 to 6); half the wide span by default. */
  mdSpan?: number;
  /** Columns below 640 px: always 1. */
  smSpan?: number;
}
export interface GridLayoutSpec { kind: 'grid'; columns?: number; gap?: 'sm' | 'md' | 'lg'; areas: GridArea[] }

const whole = (v: unknown, lo: number, hi: number, otherwise: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : otherwise);

/** An area's spans at each width, within the grid's columns. */
export function gridSpans(area: GridArea, columns: number): { wide: number; md: number; rows: number } {
  const wide = whole(area.colSpan, 1, columns, columns);
  return { wide, md: whole(area.mdSpan, 1, 6, Math.max(1, Math.min(6, Math.round(wide * 6 / columns)))), rows: whole(area.rowSpan, 1, 12, 1) };
}

export function GridLayout({ layout, render }: { layout: GridLayoutSpec; render(surfaceId: string): ReactNode }) {
  const columns = whole(layout.columns, 1, 12, 12);
  const gap = layout.gap === 'sm' || layout.gap === 'lg' ? layout.gap : 'md';
  const areas = (Array.isArray(layout.areas) ? layout.areas : []).filter(a => a && typeof a.surface === 'string' && a.surface);
  return (
    <div className="as-grid-host">
      <div className={'as-grid as-grid-gap-' + gap} style={{ '--as-grid-cols': columns } as CSSProperties} data-columns={columns}>
        {areas.map(a => {
          const s = gridSpans(a, columns);
          return (
            <div key={a.surface} className="as-grid-area" role="group" aria-label={a.label || a.surface} data-page={a.surface}
              style={{ '--as-span': s.wide, '--as-md-span': s.md, '--as-row-span': s.rows } as CSSProperties}>
              {render(a.surface)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
