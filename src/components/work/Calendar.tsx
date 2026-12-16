/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-work/Calendar: dated rows by month, week, day or as an agenda. The month is a grid (the grid pattern): the
// arrow keys move a day or a week, Home and End to the week's ends, Page Up and Page Down a month, Enter on a day runs
// slotAction with {start, end}. An event is a button that selects it and runs eventAction with its row; a selected
// event moves to another day by the Move control (a date) or by pointer drag onto a day, so drag is never the only way:
// moveAction runs with {id, start, end, rev}, keeping its time of day and its length. Times are stored in UTC and shown
// in the viewer's zone; a date field (YYYY-MM-DD) carries no zone and stays on its day. Each category takes the look's
// categorical hue in order, named in a legend. Below 640 px of its own width a calendar with no view set opens as the
// agenda. Rows the page filters do not admit (filterBy) are left out. With rangePath, the calendar writes the range it
// shows there, {start, end} (visibleRange), as it opens and as a person moves it, so a binding that reads that page value
// reads the visible month, not the oldest rows. How the rows' source stands (<rows>Status) shows under the tools.
import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { define, fmt, useRows } from '../../renderer/implementation';
import type { CalendarProps } from '../../generated/props';
import { useLook } from '../../look/provider';
import { useFilteredRows } from '../../viz/crossfilter';
import { useWidth } from '../../frame/size';
import { SourceNote } from '../../viz/status';

type Row = Record<string, unknown>;
type View = 'month' | 'week' | 'day' | 'agenda';
const VIEWS: View[] = ['month', 'week', 'day', 'agenda'];
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** A day as YYYY-MM-DD in the viewer's zone. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** A stored value as an instant: a date field at the viewer's local midnight (it carries no zone), a time in UTC as itself. */
export function instantOf(v: unknown): Date | undefined {
  if (typeof v !== 'string' && typeof v !== 'number') return undefined;
  if (typeof v === 'string' && DATE_ONLY.test(v)) { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); }
  const t = new Date(v);
  return Number.isNaN(t.getTime()) ? undefined : t;
}
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const startOfWeek = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));   // Monday first
/** The days an agenda reads ahead of its first day. */
export const AGENDA_DAYS = 90;

/** The weeks a month view draws: Monday first, five, or six when the sixth starts in the month. */
function monthWeeks(cursor: Date): Date[][] {
  const start = startOfWeek(new Date(cursor.getFullYear(), cursor.getMonth(), 1));
  return Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d))).filter((wk, w) => w < 5 || wk[0].getMonth() === cursor.getMonth());
}

/**
 * The range a view shows, {start, end}: the first visible day's start and the last visible day's end in the viewer's zone,
 * as RFC 3339 instants in UTC (a date field compares by the date of each). The month's whole grid, the week, the day, or
 * the agenda's first day and the AGENDA_DAYS after it.
 */
export function visibleRange(view: View, cursor: Date): { start: string; end: string } {
  const day = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate());
  const weeks = view === 'month' ? monthWeeks(cursor) : undefined;
  const first = weeks ? weeks[0][0] : view === 'week' ? startOfWeek(day) : day;
  const last = weeks ? weeks[weeks.length - 1][6] : addDays(first, view === 'week' ? 6 : view === 'day' ? 0 : AGENDA_DAYS);
  return { start: first.toISOString(), end: new Date(addDays(last, 1).getTime() - 1).toISOString() };
}

/** An event moved to another day: a date field stays a date, a time keeps its time of day and its length, back in UTC. */
export function movedTo(start: unknown, end: unknown, day: string): { start: string; end?: string } {
  if (typeof start === 'string' && DATE_ONLY.test(start)) {
    const s = instantOf(start)!, e = instantOf(end);
    const span = e ? Math.round((e.getTime() - s.getTime()) / 86400000) : 0;
    return { start: day, ...(e ? { end: dayKey(addDays(instantOf(day)!, span)) } : {}) };
  }
  const s = instantOf(start), e = instantOf(end);
  if (!s) return { start: day };
  const target = instantOf(day)!;
  const ns = new Date(target.getFullYear(), target.getMonth(), target.getDate(), s.getHours(), s.getMinutes(), s.getSeconds());
  return { start: ns.toISOString(), ...(e ? { end: new Date(ns.getTime() + (e.getTime() - s.getTime())).toISOString() } : {}) };
}

export const Calendar = define<CalendarProps>('Calendar', ({ props, ctx }) => {
  const { tokens } = useLook();
  const all = useRows<Row>(ctx, props.rows);
  const rows = useFilteredRows(all, props.filterBy);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const width = useWidth(host);
  const set = VIEWS.includes(props.view as View) ? props.view as View : undefined;
  const [view, setView] = useState<View | undefined>(set);
  const shownView: View = view ?? (width > 0 && width < 640 ? 'agenda' : 'month');
  const [cursor, setCursor] = useState(() => instantOf(props.date) ?? new Date());
  const [picked, setPicked] = useState<string>('');
  const [moveTo, setMoveTo] = useState('');
  const [said, setSaid] = useState('');
  // rangePath: the range shown, written as a page value whenever it changes, so the binding that reads it follows
  const range = visibleRange(shownView, cursor);
  const rangePath = typeof props.rangePath === 'string' && props.rangePath.startsWith('/_page/') ? props.rangePath : '';
  useEffect(() => { if (rangePath) ctx.set(rangePath, range); }, [rangePath, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps
  const cells = useRef(new Map<string, HTMLElement | null>());
  const idOf = (r: Row) => String(r?.[props.idField || '_key'] ?? r?.id ?? '');
  const categories = useMemo(() => [...new Set(rows.map(r => (props.categoryField ? String(r?.[props.categoryField] ?? '') : '')).filter(Boolean))], [rows, props.categoryField]);
  const hue = (r: Row) => { const i = props.categoryField ? categories.indexOf(String(r?.[props.categoryField] ?? '')) : -1; return i >= 0 ? tokens.color.categorical[i % tokens.color.categorical.length] : 'var(--bma-color-accent)'; };
  const byDay = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of rows) {
      const s = instantOf(r?.[props.startField]);
      if (!s) continue;
      const e = instantOf(props.endField ? r?.[props.endField] : undefined);
      const days = e && e > s ? Math.min(31, Math.round((addDays(new Date(e.getFullYear(), e.getMonth(), e.getDate()), 0).getTime() - new Date(s.getFullYear(), s.getMonth(), s.getDate()).getTime()) / 86400000)) : 0;
      for (let k = 0; k <= days; k++) { const key = dayKey(addDays(s, k)); const list = m.get(key) ?? []; list.push(r); m.set(key, list); }
    }
    for (const list of m.values()) list.sort((a, b) => (instantOf(a[props.startField])?.getTime() ?? 0) - (instantOf(b[props.startField])?.getTime() ?? 0));
    return m;
  }, [rows, props.startField, props.endField]);
  const timeOf = (r: Row) => { const v = r?.[props.startField]; return typeof v === 'string' && DATE_ONLY.test(v) ? 'All day' : instantOf(v)?.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) ?? ''; };
  const pickedRow = rows.find(r => idOf(r) === picked);
  const focusDay = (d: Date) => { setCursor(d); setTimeout(() => cells.current.get(dayKey(d))?.focus(), 0); };
  const onCellKey = (e: KeyboardEvent, d: Date) => {
    const step = ({ ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 } as Record<string, number>)[e.key];
    if (step) { e.preventDefault(); focusDay(addDays(d, step)); }
    else if (e.key === 'Home') { e.preventDefault(); focusDay(startOfWeek(d)); }
    else if (e.key === 'End') { e.preventDefault(); focusDay(addDays(startOfWeek(d), 6)); }
    else if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); focusDay(new Date(d.getFullYear(), d.getMonth() + (e.key === 'PageDown' ? 1 : -1), d.getDate())); }
    else if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && props.slotAction) { e.preventDefault(); void ctx.act(props.slotAction, { start: dayKey(d), end: dayKey(addDays(d, 1)) }); }
  };
  const move = (r: Row, day: string) => {
    if (!props.moveAction || !day) return;
    const to = movedTo(r[props.startField], props.endField ? r[props.endField] : undefined, day);
    setSaid(`Moving ${fmt(r[props.titleField])} to ${instantOf(day)?.toLocaleDateString()}.`);
    void ctx.act(props.moveAction, { id: idOf(r), ...to, rev: r[props.revField || '_rev'] ?? null });
  };
  const drag = useRef<Row | null>(null);
  const onDrop = (e: DragEvent, day: string) => { e.preventDefault(); if (drag.current) move(drag.current, day); drag.current = null; };
  const event = (r: Row) => {
    const id = idOf(r);
    return (
      <button key={id + ':' + dayKey(instantOf(r[props.startField]) ?? new Date(0))} type="button" className={'as-cal-event' + (id === picked ? ' picked' : '')} draggable={!!props.moveAction}
        onDragStart={() => { drag.current = r; }} aria-pressed={id === picked}
        onClick={() => { setPicked(id); setMoveTo(''); if (props.eventAction) void ctx.act(props.eventAction, r); }}>
        <span className="as-cal-swatch" aria-hidden="true" style={{ background: hue(r) }} /><span className="as-cal-time">{timeOf(r)}</span> {fmt(r[props.titleField])}
        {props.categoryField && r[props.categoryField] ? <span className="as-visually-hidden">, {fmt(r[props.categoryField])}</span> : null}
      </button>
    );
  };
  const monthName = cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const shift = (n: number) => setCursor(c => (shownView === 'month' ? new Date(c.getFullYear(), c.getMonth() + n, 1) : addDays(c, n * (shownView === 'week' ? 7 : shownView === 'day' ? 1 : 30))));
  const weekdays = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(new Date(2026, 0, 5)), i).toLocaleDateString(undefined, { weekday: 'short' }));
  const today = dayKey(new Date());
  let body;
  if (shownView === 'month') {
    const weeks = monthWeeks(cursor);
    const focusKey = dayKey(cursor);
    body = (
      <table role="grid" className="as-cal-month" aria-label={monthName}>
        <thead><tr role="row">{weekdays.map(w => <th key={w} role="columnheader" scope="col">{w}</th>)}</tr></thead>
        <tbody>{weeks.map((wk, w) => <tr key={w} role="row">{wk.map(d => {
          const k = dayKey(d); const list = byDay.get(k) ?? [];
          return (
            <td key={k} role="gridcell" ref={el => { cells.current.set(k, el); }} tabIndex={k === focusKey ? 0 : -1} aria-selected={k === focusKey}
              className={'as-cal-day' + (d.getMonth() !== cursor.getMonth() ? ' other' : '') + (k === today ? ' today' : '')}
              onKeyDown={e => onCellKey(e, d)} onClick={() => setCursor(d)} onDragOver={e => e.preventDefault()} onDrop={e => onDrop(e, k)}>
              {/* the cell is named by its content (axe label-content-name-mismatch): the date and count said, then the events shown */}
              <span className="as-cal-name as-visually-hidden">{`${d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}, ${list.length ? list.length + ' event' + (list.length > 1 ? 's' : '') : 'no event'}`}</span>
              <span className="as-cal-num" aria-hidden="true">{d.getDate()}</span>
              {list.slice(0, 3).map(event)}{list.length > 3 ? <span className="bma-small bma-muted">+{list.length - 3} more</span> : null}
            </td>
          );
        })}</tr>)}</tbody>
      </table>
    );
  } else {
    const days = shownView === 'day' ? [cursor] : shownView === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(cursor), i))
      : [...byDay.keys()].filter(k => k >= dayKey(cursor)).sort().slice(0, 60).map(k => instantOf(k)!);
    body = (
      <div className={'as-cal-list as-cal-' + shownView}>
        {days.map(d => { const k = dayKey(d); const list = byDay.get(k) ?? [];
          return (
            <section key={k} className={'as-cal-col' + (k === today ? ' today' : '')} aria-label={d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} onDragOver={e => e.preventDefault()} onDrop={e => onDrop(e, k)}>
              <h4 className="as-cal-col-head">{d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</h4>
              {list.length ? list.map(event) : <p className="bma-muted bma-small">No event.</p>}
              {props.slotAction ? <button type="button" className="bma-btn as-cal-add" onClick={() => void ctx.act(props.slotAction, { start: k, end: dayKey(addDays(d, 1)) })}>Add on {d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</button> : null}
            </section>
          );
        })}
        {!days.length ? <p className="bma-muted">No event from {cursor.toLocaleDateString()} on.</p> : null}
      </div>
    );
  }
  return (
    <div ref={setHost} className="as-calendar" data-component="Calendar" data-view={shownView}>
      <div className="as-cal-tools">
        {props.title ? <h3 className="as-cal-title">{props.title}</h3> : null}
        <span className="as-cal-nav">
          <button type="button" className="bma-btn" onClick={() => shift(-1)} aria-label="Earlier">‹</button>
          <span className="as-cal-range" aria-live="polite">{shownView === 'month' ? monthName : shownView === 'agenda' ? `From ${cursor.toLocaleDateString()}` : cursor.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</span>
          <button type="button" className="bma-btn" onClick={() => shift(1)} aria-label="Later">›</button>
          <button type="button" className="bma-btn" onClick={() => setCursor(new Date())}>Today</button>
        </span>
        <span role="group" aria-label="View" className="as-cal-views">{VIEWS.map(v => <button key={v} type="button" className="bma-btn" aria-pressed={v === shownView} onClick={() => setView(v)}>{v[0].toUpperCase() + v.slice(1)}</button>)}</span>
      </div>
      <SourceNote ctx={ctx} rows={props.rows} />
      {pickedRow && props.moveAction ? (
        <div className="as-cal-move" role="group" aria-label="Move the selected event">
          <span>{fmt(pickedRow[props.titleField])}</span>
          <label>Move to <input type="date" value={moveTo} onChange={e => setMoveTo(e.target.value)} /></label>
          <button type="button" className="bma-btn" disabled={!moveTo} onClick={() => move(pickedRow, moveTo)}>Move</button>
        </div>
      ) : null}
      {body}
      {categories.length ? <ul className="bma-legend as-cal-legend" aria-label="Categories">{categories.map((c, i) => <li key={c}><span className="swatch" style={{ background: tokens.color.categorical[i % tokens.color.categorical.length] }} />{c}</li>)}</ul> : null}
      <span className="as-visually-hidden" role="status">{said}</span>
    </div>
  );
});
