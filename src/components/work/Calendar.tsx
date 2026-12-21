/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-work/Calendar: dated rows by month, week, day or as an agenda. The month is a grid (the grid pattern): the
// arrow keys move a day or a week, Home and End to the week's ends, Page Up and Page Down a month, Enter on a day runs
// slotAction with {start, end}; a day with more events than it shows says "+N more", a button that opens that day. The
// week and the day are a grid of hour slots under an all-day row: the arrow keys move a slot or a day, Home and End to the
// first and last day (with Ctrl, the first and last slot), Page Up and Page Down a week (or a day), and Enter (or a
// double click) on a slot runs slotAction with the slot's {start, end} as RFC 3339 instants (the all-day row's are dates). An event is a button that selects it
// and runs eventAction with its row; a selected event moves to another day by the Move control (a date) or by pointer
// drag onto a day or a slot, so drag is never the only way: moveAction runs with {id, start, end, rev}, keeping its time
// of day and its length. Times are stored in UTC and shown in the viewer's zone; a date field (YYYY-MM-DD) carries no
// zone and stays on its day. Each category takes the look's categorical hue in order, named in a legend; with
// categoryAction, each category of the legend is a button that runs it with {field, value} (toggleFilter, so the page's
// other views follow it). Below 640 px of its own width a calendar with no view set opens as the agenda. Rows the page
// filters do not admit (filterBy) are left out. With rangePath, the calendar writes the range it shows there, {start,
// end} (visibleRange), as it opens and as a person moves it, so a binding that reads that page value reads the visible
// month, not the oldest rows. How the rows' source stands (<rows>Status) shows under the tools. With resourceField, a
// resource view (RMX-K-11, a chunk of its own) draws a row per resource and a column per day of the week: Enter on a cell
// runs slotAction with {start, end, resource}, and a move by drag onto a cell or by the Move control (a date and a
// resource) runs moveAction with {id, start, end, rev, resource}.
import { Suspense, lazy, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { define, fmt, useRows } from '../../renderer/implementation';
import type { CalendarProps } from '../../generated/props';
import { useLook } from '../../look/provider';
import { useFilteredRows, useFilters } from '../../viz/crossfilter';
import { useWidth } from '../../frame/size';
import { SourceNote } from '../../viz/status';
import { resourcesOf, UNASSIGNED } from '../../work/resources';

type Row = Record<string, unknown>;
type View = 'month' | 'week' | 'day' | 'agenda' | 'resource';
const SlotGrid = lazy(() => import('../../work/calendar-slots'));
const ResourceGrid = lazy(() => import('../../work/calendar-resources'));
const ALL_VIEWS: View[] = ['month', 'week', 'day', 'agenda', 'resource'];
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
  const week = view === 'week' || view === 'resource';
  const first = weeks ? weeks[0][0] : week ? startOfWeek(day) : day;
  const last = weeks ? weeks[weeks.length - 1][6] : addDays(first, week ? 6 : view === 'day' ? 0 : AGENDA_DAYS);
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

/** The day arithmetic the slot grid (a chunk of its own) shares with the month. */
const TIME = { dayKey, instantOf, addDays, dateOnly: (v: unknown) => typeof v === 'string' && DATE_ONLY.test(v) };

export const Calendar = define<CalendarProps>('Calendar', ({ props, ctx }) => {
  const { tokens } = useLook();
  const all = useRows<Row>(ctx, props.rows);
  const rows = useFilteredRows(all, props.filterBy);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const width = useWidth(host);
  // the resource view is one of the views only when the rows name their resource
  const resourceField = typeof props.resourceField === 'string' && props.resourceField ? props.resourceField : '';
  const VIEWS = resourceField ? ALL_VIEWS : ALL_VIEWS.filter(v => v !== 'resource');
  const set = VIEWS.includes(props.view as View) ? props.view as View : undefined;
  const [view, setView] = useState<View | undefined>(set);
  const shownView: View = view ?? (width > 0 && width < 640 ? 'agenda' : 'month');
  const [cursor, setCursor] = useState(() => instantOf(props.date) ?? new Date());
  // the focused row of a week or a day grid: 'all' (the all-day row) or an hour
  const [slot, setSlot] = useState<number | 'all'>('all');
  // the focused row of the resource view
  const [res, setRes] = useState(0);
  // a count the slot grid follows: when it moves, the grid puts the focus on its focused slot ("+N more" opened a day)
  const [focusNow, setFocusNow] = useState(0);
  const [picked, setPicked] = useState<string>('');
  const [moveTo, setMoveTo] = useState('');
  const [moveRes, setMoveRes] = useState<string | undefined>(undefined);
  const [said, setSaid] = useState('');
  // rangePath: the range shown, written as a page value whenever it changes, so the binding that reads it follows
  const range = visibleRange(shownView, cursor);
  const rangePath = typeof props.rangePath === 'string' && props.rangePath.startsWith('/_page/') ? props.rangePath : '';
  useEffect(() => { if (rangePath) ctx.set(rangePath, range); }, [rangePath, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps
  const cells = useRef(new Map<string, HTMLElement | null>());
  const idOf = (r: Row) => String(r?.[props.idField || '_key'] ?? r?.id ?? '');
  const categories = useMemo(() => [...new Set(rows.map(r => (props.categoryField ? String(r?.[props.categoryField] ?? '') : '')).filter(Boolean))], [rows, props.categoryField]);
  // the category filter the legend toggles (categoryAction), so a pressed category shows as pressed
  const categoryFilter = useFilters(props.categoryAction && props.categoryField ? [props.categoryField] : undefined)[props.categoryField ?? ''] ?? [];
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
  const resourceOf = (r: Row) => { const v = resourceField ? r?.[resourceField] : undefined; return v === undefined || v === null ? '' : String(v); };
  const resources = useMemo(() => (resourceField ? resourcesOf(rows, resourceField, props.resources) : []), [rows, resourceField, props.resources]);
  const resourceLabel = (v: string) => resources.find(x => x.value === v)?.label ?? (v || UNASSIGNED);
  // a move to another day, and in the resource view (or with a resource chosen) to another resource as well
  const move = (r: Row, day: string, resource?: string) => {
    if (!props.moveAction || !day) return;
    const to = movedTo(r[props.startField], props.endField ? r[props.endField] : undefined, day);
    const toRes = resourceField && resource !== undefined ? { resource } : {};
    setSaid(`Moving ${fmt(r[props.titleField])} to ${instantOf(day)?.toLocaleDateString()}${resourceField && resource !== undefined ? ', ' + resourceLabel(resource) : ''}.`);
    void ctx.act(props.moveAction, { id: idOf(r), ...to, rev: r[props.revField || '_rev'] ?? null, ...toRes });
  };
  const drag = useRef<Row | null>(null);
  // the dragged event's id travels in the drag data too (Firefox starts no drag without it), and a drop reads it when
  // the drag began elsewhere
  const onDrop = (e: DragEvent, day: string, resource?: string) => {
    e.preventDefault();
    const id = drag.current ? idOf(drag.current) : e.dataTransfer?.getData('text/plain') ?? '';
    const r = drag.current ?? rows.find(x => idOf(x) === id);
    if (r) move(r, day, resource);
    drag.current = null;
  };
  const event = (r: Row) => {
    const id = idOf(r);
    return (
      <button key={id + ':' + dayKey(instantOf(r[props.startField]) ?? new Date(0))} type="button" className={'as-cal-event' + (id === picked ? ' picked' : '')} draggable={!!props.moveAction}
        onDragStart={e => { drag.current = r; if (e.dataTransfer) { e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; } }} onDragEnd={() => { drag.current = null; }} aria-pressed={id === picked}
        onClick={() => { setPicked(id); setMoveTo(''); setMoveRes(undefined); if (props.eventAction) void ctx.act(props.eventAction, r); }}>
        <span className="as-cal-swatch" aria-hidden="true" style={{ background: hue(r) }} /><span className="as-cal-time">{timeOf(r)}</span> {fmt(r[props.titleField])}
        {props.categoryField && r[props.categoryField] ? <span className="as-visually-hidden">, {fmt(r[props.categoryField])}</span> : null}
      </button>
    );
  };
  const monthName = cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const shift = (n: number) => setCursor(c => (shownView === 'month' ? new Date(c.getFullYear(), c.getMonth() + n, 1) : addDays(c, n * (shownView === 'week' || shownView === 'resource' ? 7 : shownView === 'day' ? 1 : 30))));
  const weekdays = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(new Date(2026, 0, 5)), i).toLocaleDateString(undefined, { weekday: 'short' }));
  const today = dayKey(new Date());
  const longDay = (d: Date) => d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  // "+N more" opens the day it counts, in the day view, its first slot focused
  const openDay = (d: Date) => { setView('day'); setSlot('all'); setCursor(d); setFocusNow(n => n + 1); };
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
              <span className="as-cal-name as-visually-hidden">{`${longDay(d)}, ${list.length ? list.length + ' event' + (list.length > 1 ? 's' : '') : 'no event'}`}</span>
              <span className="as-cal-num" aria-hidden="true">{d.getDate()}</span>
              {list.slice(0, 3).map(event)}
              {list.length > 3 ? <button type="button" className="as-cal-more" onClick={e => { e.stopPropagation(); openDay(d); }}>+{list.length - 3} more</button> : null}
            </td>
          );
        })}</tr>)}</tbody>
      </table>
    );
  } else if (shownView === 'agenda') {
    const days = [...byDay.keys()].filter(k => k >= dayKey(cursor)).sort().slice(0, 60).map(k => instantOf(k)!);
    body = (
      <div className="as-cal-list as-cal-agenda">
        {days.map(d => { const k = dayKey(d); const list = byDay.get(k) ?? [];
          return (
            <section key={k} className={'as-cal-col' + (k === today ? ' today' : '')} aria-label={longDay(d) + (props.title ? `, ${props.title}` : '')} onDragOver={e => e.preventDefault()} onDrop={e => onDrop(e, k)}>
              <h4 className="as-cal-col-head">{d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</h4>
              {list.map(event)}
              {props.slotAction ? <button type="button" className="bma-btn as-cal-add" onClick={() => void ctx.act(props.slotAction, { start: k, end: dayKey(addDays(d, 1)) })}>Add on {d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</button> : null}
            </section>
          );
        })}
        {!days.length ? <p className="bma-muted">No event from {cursor.toLocaleDateString()} on.</p> : null}
      </div>
    );
  } else if (shownView === 'resource') {
    // the resource view: a row per resource, a column per day of the week, a chunk of its own loaded when first opened
    const days = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(cursor), i));
    body = (
      <Suspense fallback={<p className="bma-muted" aria-busy="true">Loading the resources…</p>}>
        <ResourceGrid days={days} cursor={cursor} resources={resources} focusRes={res} focusNow={focusNow} byDay={byDay} resourceField={resourceField} today={today}
          event={event} longDay={longDay} onDrop={onDrop} time={TIME} onCell={(d, i) => { setCursor(d); setRes(i); }}
          onAdd={props.slotAction ? range => void ctx.act(props.slotAction, range) : undefined} />
      </Suspense>
    );
  } else {
    // the week or the day: a grid of hour slots under an all-day row, a chunk of its own loaded when a person first opens one
    const days = shownView === 'day' ? [cursor] : Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(cursor), i));
    body = (
      <Suspense fallback={<p className="bma-muted" aria-busy="true">Loading the {shownView}…</p>}>
        <SlotGrid view={shownView} days={days} cursor={cursor} slot={slot} focusNow={focusNow} rows={rows} byDay={byDay} startField={props.startField} today={today}
          event={event} longDay={longDay} onDrop={onDrop} time={TIME}
          onSlot={(d, h) => { setCursor(d); setSlot(h); }} onAdd={props.slotAction ? range => void ctx.act(props.slotAction, range) : undefined} />
      </Suspense>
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
          {resourceField ? (
            <label>Resource <select value={moveRes ?? resourceOf(pickedRow)} onChange={e => setMoveRes(e.target.value)}>
              {(resources.some(x => x.value === resourceOf(pickedRow)) ? resources : [...resources, { value: resourceOf(pickedRow), label: resourceLabel(resourceOf(pickedRow)) }])
                .map(x => <option key={x.value || '\u0000'} value={x.value}>{x.label}</option>)}
            </select></label>
          ) : null}
          <button type="button" className="bma-btn" disabled={!moveTo && (moveRes === undefined || moveRes === resourceOf(pickedRow))}
            onClick={() => move(pickedRow, moveTo || dayKey(instantOf(pickedRow[props.startField]) ?? cursor), resourceField ? (moveRes ?? resourceOf(pickedRow)) : undefined)}>Move</button>
        </div>
      ) : null}
      {body}
      {categories.length ? (
        <ul className="bma-legend as-cal-legend" aria-label="Categories">{categories.map((c, i) => {
          const swatch = <span className="swatch" style={{ background: tokens.color.categorical[i % tokens.color.categorical.length] }} />;
          // categoryAction: a category is a button that runs it (toggleFilter on the category's field, so the page follows)
          return <li key={c}>{props.categoryAction
            ? <button type="button" className="as-cal-category" aria-pressed={categoryFilter.some(v => String(v) === c)} onClick={() => void ctx.act(props.categoryAction, { field: props.categoryField ?? '', value: c })}>{swatch}{c}</button>
            : <>{swatch}{c}</>}</li>;
        })}</ul>
      ) : null}
      <span className="as-visually-hidden" role="status">{said}</span>
    </div>
  );
});
