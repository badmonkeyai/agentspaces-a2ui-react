/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The week and the day of agentspaces-work/Calendar, a chunk of its own loaded the first time a person opens one: a grid
// (the grid pattern) of hour slots under an all-day row, a column per day. The arrow keys move a slot or a day, Home and
// End to the first and last day (with Ctrl, the first and last slot), Page Up and Page Down a week (or a day); Enter,
// Space or a double click on a slot runs slotAction with its {start, end}, an hour as RFC 3339 instants in UTC, the
// all-day row's as dates. A timed event shows in the hour it starts on its first day; a date, or a later day of an event
// that runs over days, in the all-day row. A drop on a slot moves the event to that day, as a drop on a month day does.
import { useEffect, useRef, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';

type Row = Record<string, unknown>;
type Hour = number | 'all';
interface Time { dayKey(d: Date): string; instantOf(v: unknown): Date | undefined; addDays(d: Date, n: number): Date; dateOnly(v: unknown): boolean }

/** The hours a week or a day view draws as slots: 8 to 18, widened to every timed event the view shows. */
export function slotHours(rows: readonly Row[], startField: string, days: readonly Date[], t: Time): number[] {
  let first = 8, last = 18;
  const keys = new Set(days.map(t.dayKey));
  for (const r of rows) {
    const v = r?.[startField];
    const s = t.dateOnly(v) ? undefined : t.instantOf(v);
    if (!s || !keys.has(t.dayKey(s))) continue;
    first = Math.min(first, s.getHours());
    last = Math.max(last, s.getHours() + 1);
  }
  return Array.from({ length: last - first }, (_, i) => first + i);
}

/** A slot's {start, end}: an hour of a day as RFC 3339 instants in UTC, or the all-day row's dates. */
export function slotRange(day: Date, hour: Hour, t: Time): { start: string; end: string } {
  if (hour === 'all') return { start: t.dayKey(day), end: t.dayKey(t.addDays(day, 1)) };
  const s = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour);
  return { start: s.toISOString(), end: new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour + 1).toISOString() };
}

export default function SlotGrid({ view, days, cursor, slot, focusNow, rows, byDay, startField, today, event, longDay, onDrop, onSlot, onAdd, time: t }: {
  view: 'week' | 'day'; days: Date[]; cursor: Date; slot: Hour; focusNow: number; rows: readonly Row[]; byDay: Map<string, Row[]>; startField: string; today: string;
  event(r: Row): ReactNode; longDay(d: Date): string; onDrop(e: DragEvent, day: string): void; onSlot(d: Date, h: Hour): void; onAdd?: (range: { start: string; end: string }) => void; time: Time }) {
  const cells = useRef(new Map<string, HTMLElement | null>());
  const hours = slotHours(rows, startField, days, t);
  const slots: Hour[] = ['all', ...hours];
  const row = slots.includes(slot) ? slot : 'all';
  const focusKey = t.dayKey(cursor) + '|' + row;
  // the calendar asks for the focus here ("+N more" opened a day); the first draw after the chunk loads takes it too
  useEffect(() => { if (focusNow) cells.current.get(focusKey)?.focus(); }, [focusNow]); // eslint-disable-line react-hooks/exhaustive-deps
  const inSlot = (d: Date, h: Hour) => (byDay.get(t.dayKey(d)) ?? []).filter(r => {
    const v = r?.[startField];
    const s = t.dateOnly(v) ? undefined : t.instantOf(v);
    const timed = !!s && t.dayKey(s) === t.dayKey(d);
    return h === 'all' ? !timed : timed && s!.getHours() === h;
  });
  const hourName = (h: number) => new Date(2026, 0, 5, h).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const focusSlot = (d: Date, h: Hour) => { onSlot(d, h); setTimeout(() => cells.current.get(t.dayKey(d) + '|' + h)?.focus(), 0); };
  const onKey = (e: KeyboardEvent, d: Date, h: Hour) => {
    const at = slots.indexOf(h);
    const step = view === 'day' ? 1 : 7;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); focusSlot(d, slots[Math.max(0, Math.min(slots.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))]); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); focusSlot(t.addDays(d, e.key === 'ArrowRight' ? 1 : -1), h); }
    else if (e.key === 'Home') { e.preventDefault(); focusSlot(days[0], e.ctrlKey ? 'all' : h); }
    else if (e.key === 'End') { e.preventDefault(); focusSlot(days[days.length - 1], e.ctrlKey ? slots[slots.length - 1] : h); }
    else if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); focusSlot(t.addDays(d, e.key === 'PageDown' ? step : -step), h); }
    else if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && onAdd) { e.preventDefault(); onAdd(slotRange(d, h, t)); }
  };
  const label = view === 'day' ? longDay(cursor) : `Week of ${days[0].toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}`;
  return (
    <div className="as-cal-grid-wrap">
      <table role="grid" className={'as-cal-slots as-cal-' + view} aria-label={label}>
        <thead><tr role="row"><th role="columnheader" scope="col"><span className="as-visually-hidden">Time</span></th>
          {days.map(d => <th key={t.dayKey(d)} role="columnheader" scope="col" className={t.dayKey(d) === today ? 'today' : undefined}>{d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</th>)}</tr></thead>
        <tbody>{slots.map(h => (
          <tr key={String(h)} role="row" className={h === 'all' ? 'as-cal-allday' : undefined}>
            <th role="rowheader" scope="row" className="as-cal-hour">{h === 'all' ? 'All day' : hourName(h)}</th>
            {days.map(d => {
              const k = t.dayKey(d) + '|' + h; const list = inSlot(d, h);
              return (
                <td key={k} role="gridcell" ref={el => { cells.current.set(k, el); }} tabIndex={k === focusKey ? 0 : -1} aria-selected={k === focusKey}
                  className={'as-cal-slot' + (t.dayKey(d) === today ? ' today' : '')} data-slot={k}
                  onKeyDown={e => onKey(e, d, h)} onClick={() => onSlot(d, h)} onDoubleClick={e => { if (e.target === e.currentTarget && onAdd) onAdd(slotRange(d, h, t)); }}
                  onDragOver={e => e.preventDefault()} onDrop={e => onDrop(e, t.dayKey(d))}>
                  {/* the cell is named by its content: the day, the hour and the count said, then the events shown */}
                  <span className="as-cal-name as-visually-hidden">{`${longDay(d)}, ${h === 'all' ? 'all day' : hourName(h)}, ${list.length ? list.length + ' event' + (list.length > 1 ? 's' : '') : 'no event'}`}</span>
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
