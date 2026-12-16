/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
import { useMemo } from 'react';
import { define, fmt, useData, useRows } from '../../renderer/implementation';
import type { StatProps } from '../../generated/props';
import { useFilteredRows } from '../../viz/crossfilter';
import { figure } from '../../viz/figures';
import { SourceNote } from '../../viz/status';

/**
 * agentspaces-viz/Stat: one figure with its label, unit, delta, and status (the status palette, with its word, never colour
 * alone). A figure reads grouped in thousands by the reader's locale (111,161.93). A figure over rows says, beside it, how
 * its source stands when its host writes <rows>Status (offline, stale and how old, failed).
 */
/** A string that names a place in the data model starts with a slash; any other string is the figure itself. */
const pointer = (v: unknown): string | undefined => (typeof v === 'string' && v.startsWith('/') ? v : undefined);
const literal = (v: unknown): unknown => (typeof v === 'string' && !v.startsWith('/') ? v : undefined);

/** A figure folded from rows: their count, or the sum, mean, least or most of a column's numbers. */
export function foldRows(rows: readonly Record<string, unknown>[], op: unknown, field: unknown): number | undefined {
  if (op === undefined || op === 'count') return rows.length;
  const xs = rows.map(r => Number(r?.[String(field)])).filter(Number.isFinite);
  if (!xs.length) return undefined;
  if (op === 'sum') return xs.reduce((a, b) => a + b, 0);
  if (op === 'mean') return xs.reduce((a, b) => a + b, 0) / xs.length;
  if (op === 'min') return Math.min(...xs);
  if (op === 'max') return Math.max(...xs);
  return undefined;
}

export const Stat = define<StatProps>('Stat', ({ props, ctx }) => {
  // value, delta, and status are pointers into the data model, or literal figures an agent wrote into the component
  // (the operations center's tiles were blank: it writes "0 of 0", found in the study of 2026-11-06); a figure over rows
  // (rows, op, field) follows the page filters it names (filterBy), as the page's charts and tables do
  const rows = useRows<Record<string, unknown>>(ctx, pointer(props.rows));
  const kept = useFilteredRows(rows, props.filterBy);
  const folded = useMemo(() => (pointer(props.rows) ? foldRows(kept, props.op, props.field) : undefined), [kept, props.rows, props.op, props.field]);
  const bound = useData<unknown>(ctx, pointer(props.value));
  const value = folded ?? bound ?? literal(props.value);
  const delta = useData<unknown>(ctx, pointer(props.delta)) ?? literal(props.delta);
  const status = useData<unknown>(ctx, pointer(props.status)) ?? literal(props.status);
  const s = status === undefined ? '' : String(status);
  const d = typeof delta === 'number' ? delta : delta === undefined ? undefined : Number(delta);
  return (
    <div className="bma-stat" data-component="Stat" aria-live="polite" aria-atomic="true">
      <span className="bma-muted bma-small">{String(props.label ?? '')}</span>
      <span className="value">{figure(value)}{props.unit ? <span className="unit">{String(props.unit)}</span> : null}</span>
      {d !== undefined && Number.isFinite(d) ? <span className="delta" aria-label="change">{d > 0 ? '▲ +' : d < 0 ? '▼ ' : '• '}{fmt(d)}</span> : null}
      {s ? <span className={`bma-status bma-status-${s} bma-small`}>{s}</span> : null}
      {pointer(props.rows) ? <SourceNote ctx={ctx} rows={props.rows} /> : null}
    </div>
  );
});
