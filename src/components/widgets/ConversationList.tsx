/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-widgets/ConversationList: a person's conversations with one agent, as a navigation list. It reads the
// ChatMessage rows of the person's threads (a host that keeps each person's conversations apart carries only theirs),
// groups them by their key, whose last part names the conversation ({key}:...:{conversation}), and lists each by its
// title (its first line from a person) and its last activity, newest first, grouped Today and Earlier, with a search
// box over the titles. Choosing a conversation, or New chat, dispatches the selectAction with {conversation}; the page
// keeps the choice for the browser tab (sessionStorage) and sends it again when the page opens, so the host follows the
// page. A conversation chosen before its first line shows as New chat at the top. A host's extra may mark a conversation
// (registerConversationMark): it reads the conversation's rows, oldest first, and names what waits in it, such as a
// question the agent asked that nobody answered yet; the list draws that word beside the title. The list remembers in the
// browser (localStorage) when it last opened each conversation and gives a mark that time as its second argument, so a
// mark can name what came since the person last looked; the open conversation counts as opened now.
import { useEffect, useMemo, useRef, useState } from 'react';
import { define, useData, type Ctx } from '../../renderer/implementation';
import type { ConversationListProps } from '../../generated/props';

/** One conversation as the list draws it; mark is what a registered mark names in it ("waits for you"), if any. */
export interface ConversationItem { id: string; title: string; at: number; lines: number; mark?: string }

interface Row { id?: unknown; key?: unknown; text?: unknown; at?: unknown; inReplyTo?: unknown; from?: { kind?: unknown } }

/** When this list last opened a conversation (ms since the epoch); none when it never has. */
export interface ConversationSeen { opened?: number }

/** What a host's extra says waits in a conversation, from its rows, oldest first, and when it was last opened; null for nothing. */
export type ConversationMark = (rows: readonly Row[], seen: ConversationSeen) => string | null | undefined;

const marks: ConversationMark[] = [];

/** Registers a mark the list asks of each conversation (the first that names something wins); returns its removal. */
export function registerConversationMark(mark: ConversationMark): () => void {
  marks.push(mark);
  return () => { const i = marks.indexOf(mark); if (i >= 0) marks.splice(i, 1); };
}

function markOf(rows: readonly Row[], seen: ConversationSeen): string | undefined {
  for (const m of marks) {
    try { const w = m(rows, seen); if (w) return String(w); } catch { /* a mark that throws names nothing */ }
  }
  return undefined;
}

const TITLE_MAX = 60;

/** The conversation a thread names: the last part of its key under the conversation key (the key itself for its own room). */
export function conversationOf(threadKey: string, key: string): string {
  if (key && threadKey === key) return 'main';
  const i = threadKey.lastIndexOf(':');
  return i < 0 ? threadKey : threadKey.slice(i + 1);
}

/** The conversations of the rows under the key, newest first: each with its first person line as its title; opened holds when each was last opened. */
export function conversations(rows: readonly Row[], key: string, opened: Readonly<Record<string, number>> = {}): ConversationItem[] {
  const by = new Map<string, { first: number; title: string; at: number; lines: number; rows: Row[] }>();
  for (const r of rows) {
    const k = String(r.key ?? '');
    if (key && k !== key && !k.startsWith(key + ':')) continue;
    const id = conversationOf(k, key);
    const at = Date.parse(String(r.at ?? '')) || 0;
    const c = by.get(id) ?? { first: Number.MAX_SAFE_INTEGER, title: '', at: 0, lines: 0, rows: [] };
    c.lines += 1;
    c.rows.push(r);
    c.at = Math.max(c.at, at);
    const text = String(r.text ?? '').replace(/\s+/g, ' ').trim();
    if (r.from?.kind !== 'agent' && text && at < c.first) { c.first = at; c.title = text.length > TITLE_MAX ? text.slice(0, TITLE_MAX - 1) + '…' : text; }
    by.set(id, c);
  }
  return [...by.entries()].map(([id, c]) => {
    const item: ConversationItem = { id, title: c.title || 'Conversation', at: c.at, lines: c.lines };
    if (marks.length) {
      const ordered = c.rows.map((r, i) => [r, i] as const).sort((x, y) => ((Date.parse(String(x[0].at ?? '')) || 0) - (Date.parse(String(y[0].at ?? '')) || 0)) || x[1] - y[1]).map(x => x[0]);
      const mark = markOf(ordered, { opened: opened[id] });
      if (mark) item.mark = mark;
    }
    return item;
  }).sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
}

/** A new conversation's id: c- and eight hex digits. */
export function newConversationId(): string {
  const b = new Uint8Array(4);
  (globalThis.crypto ?? { getRandomValues: (a: Uint8Array) => { for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); return a; } }).getRandomValues(b);
  return 'c-' + [...b].map(x => x.toString(16).padStart(2, '0')).join('');
}

const stored = (k: string) => { try { return typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(k); } catch { return null; } };
const store = (k: string, v: string) => { try { if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(k, v); } catch { /* a page without storage keeps the choice in memory */ } };
const openedIn = (k: string): Record<string, number> => { try { const v = JSON.parse(localStorage.getItem(k) ?? '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const keepOpened = (k: string, v: Record<string, number>) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* kept in memory */ } };

function startOfToday(): number { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }

function when(at: number, today: number): string {
  if (!at) return '';
  const d = new Date(at);
  return at >= today ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function ListView({ props, ctx }: { props: ConversationListProps; ctx: Ctx }) {
  const key = String(props.key ?? '');
  const rows = useData<unknown>(ctx, typeof props.reads === 'string' ? props.reads : '/threads');
  const action = typeof props.selectAction === 'string' && props.selectAction ? props.selectAction : 'conversation.select';
  const max = typeof props.max === 'number' && props.max > 0 ? Math.min(200, props.max) : 50;
  const where = ctx.surfaceId + '/' + ctx.componentId + ':' + key;
  const storageKey = 'as-conversation:' + where;
  const openedKey = 'as-conversation-opened:' + where;
  const [chosen, setChosen] = useState<string>(() => stored(storageKey) ?? '');
  const [opened, setOpened] = useState<Record<string, number>>(() => openedIn(openedKey));
  const [query, setQuery] = useState('');
  // the open conversation counts as opened now: what arrives in it while it is open is seen
  const all = useMemo(() => (Array.isArray(rows) ? conversations(rows as Row[], key, chosen ? { ...opened, [chosen]: Infinity } : opened) : []), [rows, key, opened, chosen]);
  const sent = useRef(false);
  const choose = (id: string) => {
    const now = Date.now();
    const next = { ...openedIn(openedKey), ...(chosen ? { [chosen]: now } : {}), [id]: now };   // the one left and the one opened
    keepOpened(openedKey, next);
    setOpened(next);
    setChosen(id); store(storageKey, id); ctx.dispatch(action, { conversation: id });
  };
  // once the rows arrive: the tab's choice again, else the newest conversation, else the first; the host follows the page
  useEffect(() => {
    if (sent.current || rows === undefined) return;
    sent.current = true;
    choose(chosen || all[0]?.id || 'main');
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const q = query.trim().toLowerCase();
  const shown = all.filter(c => !q || c.title.toLowerCase().includes(q)).slice(0, max);
  const pending = chosen && !all.some(c => c.id === chosen) ? chosen : '';
  const today = startOfToday();
  const groups: Array<[string, ConversationItem[]]> = [['Today', shown.filter(c => c.at >= today)], ['Earlier', shown.filter(c => c.at < today)]];
  const label = typeof props.label === 'string' && props.label ? props.label : 'Conversations';
  const item = (c: ConversationItem) => (
    <li key={c.id}>
      <button type="button" className={'as-conversation-item' + (c.id === chosen ? ' current' : '')} aria-current={c.id === chosen ? 'true' : undefined} onClick={() => choose(c.id)}>
        <span className="as-conversation-title-text">{c.title}</span>
        {c.mark ? <span className="bma-badge as-conversation-mark">{c.mark}</span> : null}
        <span className="bma-muted bma-small as-conversation-when">{when(c.at, today)}</span>
      </button>
    </li>
  );
  return (
    <nav className="as-conversations" data-component="ConversationList" aria-label={label}>
      <button type="button" className="bma-btn primary as-conversation-new" onClick={() => choose(newConversationId())}>{typeof props.newLabel === 'string' && props.newLabel ? props.newLabel : 'New chat'}</button>
      {props.search === false ? null : (
        <input type="search" className="as-conversation-search" placeholder="Search" aria-label={'Search ' + label.toLowerCase()} value={query} onChange={e => setQuery(e.target.value)} />
      )}
      {pending ? (
        <ul className="as-conversation-list"><li><button type="button" className="as-conversation-item current" aria-current="true">
          <span className="as-conversation-title-text">New chat</span></button></li></ul>
      ) : null}
      {groups.filter(([, cs]) => cs.length).map(([name, cs]) => (
        <section key={name} className="as-conversation-group" aria-label={name}>
          <p className="as-conversation-group-name bma-muted bma-small">{name}</p>
          <ul className="as-conversation-list">{cs.map(item)}</ul>
        </section>
      ))}
      {!all.length ? <p className="bma-empty">No conversations yet. Ask something to start one.</p> : null}
      {all.length && !shown.length ? <p className="bma-empty">No conversation matches.</p> : null}
    </nav>
  );
}

export const ConversationList = define<ConversationListProps>('ConversationList', ({ props, ctx }) => <ListView props={props} ctx={ctx} />);
