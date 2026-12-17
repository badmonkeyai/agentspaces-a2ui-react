/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-work/Board: cards in lanes by a field's value (the listbox pattern, one listbox per lane). A card shows its
// title, subtitle, badges and assignee; a lane its count against its work-in-progress limit, "over the limit" in words
// past it. A person moves a card three ways, so drag is never the only one: the "Move to lane" menu for the selected
// card, Ctrl (or Cmd) with the left and right arrows, and pointer drag onto a lane. A move runs moveAction with
// {id, fromLane, toLane, position, rev}; the board does not move the card itself, the data that comes back does.
// A press (a click or a tap) only selects a card, so a touch user picks a card and moves it through the menu without
// leaving the page; cardAction (which often opens another page) runs from the Open control for the selected card, a
// double click, or Enter. The arrows move the selection within a lane and across lanes. With laneAction, a lane's head is
// a button that runs it with {field, value, label}: toggleFilter there makes the board a source of the page's
// cross-filter, pressed while its filter holds the lane. Below 640 px of its own width the board shows one lane at a
// time with a lane switcher. Cards the page filters do not admit (filterBy) are left out. A drag carries the card's id
// as text/plain (Firefox starts no drag without data), and a drop reads it when the drag began elsewhere.
// How the cards' source stands, when its host writes <rows>Status (offline, stale and how old), shows under the tools.
import { useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { define, fmt, useRows } from '../../renderer/implementation';
import type { BoardProps } from '../../generated/props';
import { useFilteredRows, useFilters } from '../../viz/crossfilter';
import { SourceNote } from '../../viz/status';

type Row = Record<string, unknown>;
export interface BoardMove { id: string; fromLane: string; toLane: string; position: number; rev: unknown }

export const Board = define<BoardProps>('Board', ({ props, ctx }) => {
  const all = useRows<Row>(ctx, props.rows);
  const rows = useFilteredRows(all, props.filterBy);
  const lanes = (Array.isArray(props.lanes) ? props.lanes : []).filter(l => l && typeof l.value === 'string');
  const laneField = String(props.laneField ?? '');
  const idField = props.idField || '_key';
  const revField = props.revField || '_rev';
  const idOf = (r: Row) => String(r?.[idField] ?? r?.id ?? '');
  const byLane = useMemo(() => {
    const m = new Map<string, Row[]>(lanes.map(l => [l.value, []]));
    for (const r of rows) m.get(String(r?.[laneField] ?? ''))?.push(r);
    return m;
  }, [rows, laneField, JSON.stringify(lanes)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sel, setSel] = useState<{ lane: number; index: number }>({ lane: 0, index: 0 });
  const [shown, setShown] = useState(0);
  const [menu, setMenu] = useState(false);
  const [said, setSaid] = useState('');
  const options = useRef(new Map<string, HTMLLIElement | null>());
  const menuButton = useRef<HTMLButtonElement | null>(null);
  const laneLabel = (i: number) => lanes[i]?.label || lanes[i]?.value || '';
  const cardsOf = (i: number) => byLane.get(lanes[i]?.value ?? '') ?? [];
  const selected = cardsOf(sel.lane)[sel.index];
  const focusCard = (lane: number, index: number) => {
    const list = cardsOf(lane);
    const at = Math.max(0, Math.min(index, list.length - 1));
    setSel({ lane, index: at });
    setShown(lane);
    const r = list[at];
    if (r) setTimeout(() => options.current.get(idOf(r))?.focus(), 0);
  };
  const move = (card: Row, to: number) => {
    const from = lanes.findIndex(l => l.value === String(card?.[laneField] ?? ''));
    if (to < 0 || to >= lanes.length || to === from) return;
    const m: BoardMove = { id: idOf(card), fromLane: lanes[from]?.value ?? '', toLane: lanes[to].value, position: cardsOf(to).length, rev: card?.[revField] ?? null };
    setSaid(`Moving ${String(card?.[props.titleField ?? ''] ?? m.id)} to ${laneLabel(to)}.`);
    void ctx.act(props.moveAction, m as unknown as Record<string, unknown>);
  };
  const onKey = (e: KeyboardEvent, lane: number, index: number, card: Row) => {
    const list = cardsOf(lane);
    if ((e.ctrlKey || e.metaKey) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); move(card, lane + (e.key === 'ArrowRight' ? 1 : -1)); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); focusCard(lane, Math.min(list.length - 1, index + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusCard(lane, Math.max(0, index - 1)); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const step = e.key === 'ArrowRight' ? 1 : -1;
      for (let l = lane + step; l >= 0 && l < lanes.length; l += step) if (cardsOf(l).length) { focusCard(l, index); return; }
    } else if (e.key === 'Home') { e.preventDefault(); focusCard(lane, 0); }
    else if (e.key === 'End') { e.preventDefault(); focusCard(lane, list.length - 1); }
    else if (e.key === 'Enter' && props.cardAction) { e.preventDefault(); open(card); }
  };
  const drag = useRef<Row | null>(null);
  const onDrop = (e: DragEvent, to: number) => {
    e.preventDefault();
    const id = drag.current ? idOf(drag.current) : e.dataTransfer?.getData('text/plain') ?? '';
    const card = drag.current ?? rows.find(r => idOf(r) === id);
    if (card) move(card, to);
    drag.current = null;
  };
  const open = (card: Row | undefined) => { if (card && props.cardAction) void ctx.act(props.cardAction, card); };
  // the lane filter laneAction toggles, so a lane whose filter holds it shows as pressed
  const laneFilter = useFilters(props.laneAction && laneField ? [laneField] : undefined)[laneField] ?? [];
  const badgeFields = Array.isArray(props.badgeFields) ? props.badgeFields.slice(0, 4) : [];
  return (
    <div className="as-board-host" data-component="Board">
      <div className="as-board-tools">
        {props.title ? <h3 className="as-board-title">{props.title}</h3> : null}
        <label className="as-board-switch">Lane <select value={shown} onChange={e => setShown(Number(e.target.value))}>{lanes.map((l, i) => <option key={l.value} value={i}>{laneLabel(i)} ({cardsOf(i).length})</option>)}</select></label>
        <span className="as-board-move">
          <button ref={menuButton} type="button" className="bma-btn" aria-haspopup="menu" aria-expanded={menu} disabled={!selected || !props.moveAction}
            onClick={() => setMenu(m => !m)}>Move to lane…</button>
          {menu && selected ? (
            <ul role="menu" className="as-board-menu" aria-label={`Move ${String(selected[props.titleField ?? ''] ?? idOf(selected))} to`}
              onKeyDown={e => {
                const items = [...(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))];
                const at = items.indexOf(document.activeElement as HTMLButtonElement);
                if (e.key === 'Escape') { e.preventDefault(); setMenu(false); menuButton.current?.focus(); }
                else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus(); }
              }}>
              {lanes.map((l, i) => (l.value === String(selected[laneField] ?? '') ? null : (
                <li key={l.value} role="none"><button type="button" role="menuitem" ref={b => { if (b && i === lanes.findIndex(x => x.value !== String(selected[laneField] ?? ''))) b.focus(); }}
                  onClick={() => { setMenu(false); move(selected, i); menuButton.current?.focus(); }}>{laneLabel(i)}</button></li>
              )))}
            </ul>
          ) : null}
        </span>
        {props.cardAction ? <button type="button" className="bma-btn as-board-open" disabled={!selected} onClick={() => open(selected)}
          aria-label={selected ? `Open ${String(selected[props.titleField ?? ''] ?? idOf(selected))}` : 'Open'}>Open</button> : null}
      </div>
      <SourceNote ctx={ctx} rows={props.rows} />
      <div className="as-board">
        {lanes.map((l, li) => {
          const list = cardsOf(li);
          const over = typeof l.wip === 'number' && list.length > l.wip;
          const head = `${laneLabel(li)}, ${list.length} card${list.length === 1 ? '' : 's'}${typeof l.wip === 'number' ? `, limit ${l.wip}${over ? ', over the limit' : ''}` : ''}`;
          return (
            <section key={l.value} className={'as-board-lane' + (li === shown ? ' shown' : '') + (over ? ' over' : '')} onDragOver={e => e.preventDefault()} onDrop={e => onDrop(e, li)}>
              <h4 className="as-board-lane-head">{props.laneAction
                ? <button type="button" className="as-board-lane-btn" aria-pressed={laneFilter.some(v => String(v) === l.value)}
                    onClick={() => void ctx.act(props.laneAction, { field: laneField, value: l.value, label: laneLabel(li) })}>{laneLabel(li)}</button>
                : <span>{laneLabel(li)}</span>}
                <span className={'as-badge ' + (over ? 'as-tone-warning' : 'as-tone-neutral')}>{list.length}{typeof l.wip === 'number' ? ` / ${l.wip}` : ''}{over ? ' over the limit' : ''}</span></h4>
              <ul role="listbox" aria-label={head} className="as-board-cards">
                {list.map((r, i) => {
                  const id = idOf(r);
                  const on = sel.lane === li && sel.index === i;
                  return (
                    <li key={id || i} ref={el => { options.current.set(id, el); }} role="option" aria-selected={on} tabIndex={on || (i === 0 && !(sel.lane === li)) ? 0 : -1}
                      className={'as-board-card' + (on ? ' selected' : '')} draggable onDragStart={e => { drag.current = r; if (e.dataTransfer) { e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; } }} onDragEnd={() => { drag.current = null; }}
                      onFocus={() => setSel({ lane: li, index: i })} onClick={() => { setSel({ lane: li, index: i }); setShown(li); }} onDoubleClick={() => open(r)} onKeyDown={e => onKey(e, li, i, r)}>
                      <span className="as-board-card-title">{fmt(r[props.titleField ?? ''] ?? id)}</span>
                      {props.subtitleField ? <span className="as-board-card-sub bma-muted">{fmt(r[props.subtitleField])}</span> : null}
                      {badgeFields.length ? <span className="as-board-card-badges">{badgeFields.map(b => (r[b] === undefined || r[b] === null || r[b] === '' ? null : <span key={b} className="as-badge as-tone-neutral">{fmt(r[b])}</span>))}</span> : null}
                      {props.assigneeField && r[props.assigneeField] ? <span className="as-board-card-who bma-small">{fmt(r[props.assigneeField])}</span> : null}
                    </li>
                  );
                })}
              </ul>
              {!list.length ? <p className="bma-muted bma-small as-board-empty">No card.</p> : null}
            </section>
          );
        })}
      </div>
      <span className="as-visually-hidden" role="status">{said}</span>
    </div>
  );
});
