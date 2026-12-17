/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The export menu of a table or a chart: a disclosure button and one item per format the view offers, each running the
// export client function on the view's binding (CSV through the host's export route for a binding the host pages, else
// from the rows on the page, less the rows the page filters the view follows (filterBy) leave out; PNG from this view's
// chart, the menu naming its component as data-export-for). Escape closes the menu and gives the focus back to its button.
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import type { Ctx } from '../renderer/implementation';

const LABEL = { csv: 'CSV (spreadsheet)', png: 'PNG (image)' } as const;

export function ExportControls({ ctx, binding, formats, name, filterBy }: { ctx: Ctx; binding: string | undefined; formats: unknown; name?: string; filterBy?: unknown }) {
  const list = (Array.isArray(formats) ? formats : []).filter((f): f is 'csv' | 'png' => f === 'csv' || f === 'png');
  const [open, setOpen] = useState(false);
  const id = useId();
  const button = useRef<HTMLButtonElement | null>(null);
  if (!list.length || !binding) return null;
  const run = (format: 'csv' | 'png') => {
    setOpen(false);
    const follows = Array.isArray(filterBy) ? filterBy.filter((f): f is string => typeof f === 'string' && !!f) : [];
    void ctx.act({ functionCall: { '@call': 'export', args: { binding, format, ...(name ? { name } : {}), ...(format === 'png' && ctx.componentId ? { chart: ctx.componentId } : {}),
      ...(format === 'csv' && follows.length ? { filterBy: follows } : {}) } } });
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && open) { e.preventDefault(); setOpen(false); button.current?.focus(); } };
  return (
    <span className="as-export" data-export-for={ctx.componentId || undefined} onKeyDown={onKey}>
      <button ref={button} type="button" className="bma-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)}>Export</button>
      <ul id={id} className="as-export-menu" hidden={!open} aria-label="Export formats">
        {list.map(f => <li key={f}><button type="button" className="bma-btn" onClick={() => run(f)}>{LABEL[f]}</button></li>)}
      </ul>
    </span>
  );
}
