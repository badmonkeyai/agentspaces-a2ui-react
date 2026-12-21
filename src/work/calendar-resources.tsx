/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The resource view of agentspaces-work/Calendar (RMX-K-11), a chunk of its own loaded the first time
// a person opens it: a grid (the grid pattern) of a row per resource (resourceField's values: a person, a crew, a room)
// and a column per day of the week. An event sits in its resource's row on each day it covers; a row with no resource
// value sits under Unassigned. The arrow keys move between resources and days (past the week's ends to the next or the
// last week), Home and End to the week's first and last day (with Ctrl, the first and last resource), Page Up and Page
// Down a week; Enter, Space or a double click on a cell runs slotAction with {start, end, resource}. A drop on a cell
// moves the event to that day and that resource, as the Move control does.
import { useEffect, useRef, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import type { Resource } from './resources';

type Row = Record<string, unknown>;
interface Time { dayKey(d: Date): string; instantOf(v: unknown): Date | undefined; addDays(d: Date, n: number): Date; dateOnly(v: unknown): boolean }
export default function ResourceGrid({ days, cursor, resources, focusRes, focusNow, byDay, resourceField, today, event, longDay, onDrop, onCell, onAdd, time: t }: {
  days: Date[]; cursor: Date; resources: Resource[]; focusRes: number; focusNow: number; byDay: Map<string, Row[]>; resourceField: string; today: string;
  event(r: Row): ReactNode; longDay(d: Date): string; onDrop(e: DragEvent, day: string, resource: string): void; onCell(d: Date, resource: number): void;
  onAdd?: (range: { start: string; end: string; resource: string }) => void; time: Time }) {
  const cells = useRef(new Map<string, HTMLElement | null>());
  const res = Math.max(0, Math.min(resources.length - 1, focusRes));
  const keyOf = (d: Date, i: number) => t.dayKey(d) + '|' + i;
  const focusKey = keyOf(cursor, res);
  useEffect(() => { if (focusNow) cells.current.get(focusKey)?.focus(); }, [focusNow]); // eslint-disable-line react-hooks/exhaustive-deps
  const valueOf = (r: Row) => { const v = r?.[resourceField]; return v === undefined || v === null ? '' : String(v); };
  const inCell = (d: Date, i: number) => (byDay.get(t.dayKey(d)) ?? []).filter(r => valueOf(r) === resources[i]?.value);
  const range = (d: Date, i: number) => ({ start: t.dayKey(d), end: t.dayKey(t.addDays(d, 1)), resource: resources[i]?.value ?? '' });
  const focusCell = (d: Date, i: number) => { onCell(d, i); setTimeout(() => cells.current.get(keyOf(d, i))?.focus(), 0); };
  const onKey = (e: KeyboardEvent, d: Date, i: number) => {
    const last = resources.length - 1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); focusCell(d, Math.max(0, Math.min(last, i + (e.key === 'ArrowDown' ? 1 : -1)))); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); focusCell(t.addDays(d, e.key === 'ArrowRight' ? 1 : -1), i); }
    else if (e.key === 'Home') { e.preventDefault(); focusCell(e.ctrlKey ? d : days[0], e.ctrlKey ? 0 : i); }
    else if (e.key === 'End') { e.preventDefault(); focusCell(e.ctrlKey ? d : days[days.length - 1], e.ctrlKey ? last : i); }
    else if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); focusCell(t.addDays(d, e.key === 'PageDown' ? 7 : -7), i); }
    else if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && onAdd) { e.preventDefault(); onAdd(range(d, i)); }
  };
  const label = `Resources, week of ${days[0].toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}`;
  if (!resources.length) return <p className="bma-muted">No resource yet: the rows name none in {resourceField}.</p>;
  return (
    <div className="as-cal-grid-wrap">
      <table role="grid" className="as-cal-slots as-cal-resource" aria-label={label}>
        <thead><tr role="row"><th role="columnheader" scope="col"><span className="as-visually-hidden">Resource</span></th>
          {days.map(d => <th key={t.dayKey(d)} role="columnheader" scope="col" className={t.dayKey(d) === today ? 'today' : undefined}>{d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</th>)}</tr></thead>
        <tbody>{resources.map((r, i) => (
          <tr key={r.value || '\u0000'} role="row" data-resource={r.value}>
            <th role="rowheader" scope="row" className="as-cal-hour as-cal-res-name">{r.label}</th>
            {days.map(d => {
              const k = keyOf(d, i); const list = inCell(d, i);
              return (
                <td key={k} role="gridcell" ref={el => { cells.current.set(k, el); }} tabIndex={k === focusKey ? 0 : -1} aria-selected={k === focusKey}
                  className={'as-cal-slot' + (t.dayKey(d) === today ? ' today' : '')} data-slot={k}
                  onKeyDown={e => onKey(e, d, i)} onClick={() => onCell(d, i)} onDoubleClick={e => { if (e.target === e.currentTarget && onAdd) onAdd(range(d, i)); }}
                  onDragOver={e => e.preventDefault()} onDrop={e => onDrop(e, t.dayKey(d), r.value)}>
                  {/* the cell is named by its content: the resource, the day and the count said, then the events shown */}
                  <span className="as-cal-name as-visually-hidden">{`${r.label}, ${longDay(d)}, ${list.length ? list.length + ' event' + (list.length > 1 ? 's' : '') : 'no event'}`}</span>
                  {list.map(event)}
                </td>
              );
            })}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
