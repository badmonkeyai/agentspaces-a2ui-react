/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-viz/Toolbar: a row of actions, each a label and the action it dispatches with its context, and
// a Menu by id as its overflow. An action with confirm asks first: a modal dialog with
// its title, its question (literal words, or a data model path to them, as Notice's text takes) and two buttons, the no
// button focused; Escape and no dispatch nothing and give the focus back to the action's button, yes dispatches it.
// An action's context may bind values ({"@path": "/record/0/_key"}): they are read when the action runs, as an event's
// are, so the action names the record the page shows. What came of the press, as its host writes it at
// /form/<toolbar id>/_outcome, shows beside the buttons in words: done, waiting for an approval, or refused and why.
// A press waits for its answer (../../viz/pending): the pressed button shows it is working and waits until the page's
// data changes, an outcome other than passed-on comes (refused, awaiting an approval), or PENDING_MS passes; "Done."
// shows once it has. The other buttons stay free (Kismet demo audit, 2026-12-16). While the host still sends a press
// (it sends it again by itself), the toolbar says "Sending…" and that button waits.
import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { define, useData, type Ctx } from '../../renderer/implementation';
import type { ToolbarProps } from '../../generated/props';
import { outcomeLine, useOutcome } from '../../viz/outcome';
import { usePending } from '../../viz/pending';

type Confirm = { title: string; text?: string; yes?: string; no?: string };
type Action = { label?: unknown; action: string; primary?: unknown; context?: unknown; confirm?: Confirm };

const confirmOf = (v: unknown): Confirm | undefined => {
  const c = v as { title?: unknown; text?: unknown; yes?: unknown; no?: unknown } | null | undefined;
  if (!c || typeof c !== 'object' || typeof c.title !== 'string' || !c.title.trim()) return undefined;
  const words = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : undefined);
  return { title: c.title.trim(), text: typeof c.text === 'string' ? c.text : undefined, yes: words(c.yes), no: words(c.no) };
};

export const Toolbar = define<ToolbarProps>('Toolbar', ({ props, ctx }) => {
  const actions = Array.isArray(props.actions) ? props.actions.filter(a => a && typeof a === 'object' && typeof a.action === 'string') as Action[] : [];
  const [asking, setAsking] = useState<number | null>(null);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const outcome = useOutcome(ctx, props.id);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const { pendingKey, start, stop } = usePending(ctx);
  // the context's bindings resolve as an event's do (web_core reads each {"@path"} from the data model as it runs)
  const pressed = useRef(-1);
  const run = (a: Action, i: number) => {
    pressed.current = i;
    setSentAt(outcome?.n ?? 0);
    start(String(i));
    void ctx.act({ event: { name: a.action, context: a.context && typeof a.context === 'object' && !Array.isArray(a.context) ? a.context : {} } });
  };
  const answer = sentAt !== null && outcome && outcome.n > sentAt ? outcome : undefined;
  const said = answer ? outcomeLine(answer, 'Done.') : undefined;
  // an outcome that is an answer in itself (refused, awaiting an approval) ends the wait at once, with its words
  const sending = answer?.state === 'sending';
  const final = Boolean(answer && answer.state !== 'saved' && answer.state !== 'unknown' && !sending);
  useEffect(() => { if (final && pendingKey !== null) stop(); }, [final, answer?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const waiting = pendingKey !== null;
  const close = (i: number, yes: boolean) => {
    setAsking(null);
    if (yes) run(actions[i], i);
    // the focus goes back to the button that asked
    setTimeout(() => buttons.current[i]?.focus(), 0);
  };
  const ask = asking === null ? undefined : confirmOf(actions[asking]?.confirm);
  return (
    <div className="bma-toolbar" data-component="Toolbar" role="toolbar" aria-label={String(props.title ?? 'actions')}>
      {props.title ? <b>{String(props.title)}</b> : null}
      {actions.map((a, i) => { const mine = pendingKey === String(i) || (sending && pressed.current === i); return <button type="button" key={i} ref={el => { buttons.current[i] = el; }}
        className={`bma-btn${a.primary ? ' primary' : ''}${mine ? ' as-working' : ''}`} aria-busy={mine || undefined} disabled={mine}
        aria-haspopup={confirmOf(a.confirm) ? 'dialog' : undefined}
        onClick={() => (confirmOf(a.confirm) ? setAsking(i) : run(a, i))}>{String(a.label ?? a.action)}{mine ? <span className="as-chat-dots" aria-hidden="true"><i /><i /><i /></span> : null}</button>; })}
      {props.menu ? ctx.child(String(props.menu)) : null}
      {!actions.length && !props.menu ? <span className="bma-empty">No action.</span> : null}
      {said && !(waiting && !final) ? <span className={said.alert ? 'as-form-summary as-outcome' : 'as-outcome bma-muted'} role={said.alert ? 'alert' : 'status'}>{said.text}</span> : null}
      {ask && asking !== null ? <ConfirmDialog ask={ask} ctx={ctx} done={yes => close(asking, yes)} /> : null}
    </div>
  );
}, ['menu']);

const pointer = (v: unknown): string | undefined => (typeof v === 'string' && v.startsWith('/') ? v : undefined);

/** The modal confirm: the title, the question, the no button focused; Tab stays inside, Escape is no. */
function ConfirmDialog({ ask, ctx, done }: { ask: Confirm; ctx: Ctx; done(yes: boolean): void }) {
  const titleId = useId(), textId = useId();
  const bound = useData<unknown>(ctx, pointer(ask.text));
  const text = pointer(ask.text) ? (bound === undefined || bound === null ? '' : String(bound)) : ask.text ?? '';
  const no = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { no.current?.focus(); }, []);
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); return; }
    if (e.key !== 'Tab') return;
    const focusable = [...(box.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    if (!focusable.length) return;
    const at = focusable.indexOf(document.activeElement as HTMLButtonElement);
    const next = focusable[(at + (e.shiftKey ? -1 : 1) + focusable.length) % focusable.length];
    e.preventDefault();
    next.focus();
  };
  return (
    <div className="as-confirm-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) e.preventDefault(); }}>
      <div ref={box} className="as-confirm" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={text ? textId : undefined} onKeyDown={onKey}>
        <h2 id={titleId} className="as-confirm-title">{ask.title}</h2>
        {text ? <p id={textId} className="as-confirm-text">{text}</p> : null}
        <div className="as-confirm-buttons">
          <button ref={no} type="button" className="bma-btn" onClick={() => done(false)}>{ask.no ?? 'Cancel'}</button>
          <button type="button" className="bma-btn primary" onClick={() => done(true)}>{ask.yes ?? 'Yes'}</button>
        </div>
      </div>
    </div>
  );
}
