/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The thread of a chat (moved into the open package from a platform's widgets): when each line was
// written and how its time reads in the viewer's zone, the order of a thread, the visitor's own thread and its secret,
// and the progress of a line from its ChatProgress in the A2A task words. Plain functions, no React,
// so a page, a custom element and a test share them.

/** A chat line as a page reads it: the ChatMessage fields (versions 1 to 3), and the `_at` a feed's row adds. */
export interface ChatLine {
  id?: unknown; key?: unknown; from?: { kind?: unknown; name?: unknown }; text?: unknown; attachments?: unknown; inReplyTo?: unknown;
  at?: unknown; _at?: unknown; format?: unknown; cites?: unknown; confirm?: unknown; answer?: unknown;
}

/** A desk's request as a line carries it (ChatMessage version 3, SPEC §6.1a.7), read loosely: a page draws what it gets. */
export interface ConfirmBlock {
  invocationId: string; desk: string; kind: string; question: string; action: string; arguments: string; summary: string; deadline: string;
  options: string[]; reasons: string; code: string; state: string; verdict: string; by: string[]; reason: string; approvals: number; quorum: number;
}

const text = (v: unknown) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));

/** A line's confirm block, or undefined when it carries none (or one without its request and question). */
export function confirmOf(m: ChatLine | undefined): ConfirmBlock | undefined {
  const c = m?.confirm;
  if (!c || typeof c !== 'object') return undefined;
  const o = c as Record<string, unknown>;
  if (!text(o.invocationId) || !text(o.question)) return undefined;
  const list = (v: unknown) => (Array.isArray(v) ? v.map(text) : []);
  const options = list(o.options).filter(x => x === 'approve' || x === 'reject' || x === 'amend');
  return {
    invocationId: text(o.invocationId), desk: text(o.desk), kind: text(o.kind) || 'approval', question: text(o.question), action: text(o.action),
    arguments: text(o.arguments), summary: text(o.summary), deadline: text(o.deadline), options: options.length ? options : ['approve', 'reject'],
    reasons: text(o.reasons) || 'optional', code: text(o.code), state: text(o.state) === 'decided' ? 'decided' : 'pending', verdict: text(o.verdict),
    by: list(o.by), reason: text(o.reason), approvals: Number(o.approvals) || 0, quorum: Math.max(1, Number(o.quorum) || 1),
  };
}

/**
 * A request as the thread knows it now: a decided block for the same request wins over a pending one, then the later
 * line; so when the desk writes the decision, every copy of the card shows the outcome (SPEC §6.1a.7). Only the
 * lines of the same author as the request's own count, so a person's line cannot decide a card.
 */
export function confirmNow(line: ChatLine, all: readonly ChatLine[]): ConfirmBlock | undefined {
  const mine = confirmOf(line);
  if (!mine) return undefined;
  let best = mine; let bestAt = chatWhen(line);
  for (const m of all) {
    if (m === line || m.from?.kind !== line.from?.kind || text(m.from?.name) !== text(line.from?.name)) continue;
    const c = confirmOf(m);
    if (!c || c.invocationId !== mine.invocationId) continue;
    const at = chatWhen(m);
    const rank = (b: ConfirmBlock) => (b.state === 'decided' ? 1 : 0);
    if (rank(c) > rank(best) || rank(c) === rank(best) && at > bestAt) { best = c; bestAt = at; }
  }
  return best;
}

/** The words of a decided request's verdict. */
export function verdictWords(c: ConfirmBlock): string {
  switch (c.verdict) {
    case 'approved': return 'Approved';
    case 'rejected': return 'Rejected';
    case 'amended': return 'Approved with changes';
    case 'expired': return 'Expired: no decision in time';
    case 'cancelled': return 'Withdrawn by the agent';
    default: return 'Decided';
  }
}

/** When a line was written, in milliseconds: its `at` (an ISO string, or the epoch seconds a feed's row carries), else `_at`; NaN when neither reads. */
export function chatWhen(m: ChatLine | undefined): number {
  const v = m && m.at !== undefined && m.at !== null && m.at !== '' ? m.at : m?._at;
  return typeof v === 'number' ? v * 1000 : Date.parse(String(v ?? ''));
}

const pad = (n: number) => String(n).padStart(2, '0');
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** A line's time in the viewer's own zone, 'HH:MM' (':SS' when asked), after its local day when that is not today at `now`; empty when it does not read. */
export function chatTime(m: ChatLine, seconds = false, now = Date.now()): string {
  const ms = chatWhen(m);
  if (Number.isNaN(ms)) return '';
  const d = new Date(ms);
  const day = localDay(d);
  return (day === localDay(new Date(now)) ? '' : day + ' ') + pad(d.getHours()) + ':' + pad(d.getMinutes()) + (seconds ? ':' + pad(d.getSeconds()) : '');
}

/** The thread in order: by time, then the reply-to chain (a reply after the line it answers), then id; a line whose time does not read goes last. A new array. */
export function chatOrder<T extends ChatLine>(lines: readonly T[]): T[] {
  const byId = new Map(lines.map(m => [String(m.id ?? ''), m]));
  const depth = (m: T) => { let d = 0; const seen = new Set<T>(); for (let p: T | undefined = m; p && p.inReplyTo && !seen.has(p); p = byId.get(String(p.inReplyTo))) { seen.add(p); d++; } return d; };
  const rows = lines.map((m, i) => ({ m, i, t: chatWhen(m), d: depth(m), id: String(m.id ?? '') }));
  const late = (r: { t: number }) => (Number.isNaN(r.t) ? 1 : 0);
  rows.sort((a, b) => (late(a) || late(b) ? (late(a) - late(b)) || (a.i - b.i)
    : (a.t - b.t) || (a.d - b.d) || (a.id < b.id ? -1 : a.id > b.id ? 1 : a.i - b.i)));
  return rows.map(r => r.m);
}

// SHA-256 (FIPS 180-4), synchronous, so a thread draws in one pass and a page on plain HTTP (no crypto.subtle) works.
const K: number[] = []; const H: number[] = [];
for (let n = 2; K.length < 64; n++) {
  let prime = true;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
  if (!prime) continue;
  if (H.length < 8) H.push((Math.pow(n, 1 / 2) % 1) * 4294967296 | 0);
  K.push((Math.pow(n, 1 / 3) % 1) * 4294967296 | 0);
}
/** The SHA-256 of a string's UTF-8 bytes, as hex. */
export function sha256(text: string): string {
  const bytes = new TextEncoder().encode(String(text));
  const size = ((bytes.length + 9 + 63) >> 6) << 6;
  const msg = new Uint8Array(size); msg.set(bytes); msg[bytes.length] = 0x80;
  const view = new DataView(msg.buffer);
  view.setUint32(size - 8, Math.floor(bytes.length / 536870912)); view.setUint32(size - 4, (bytes.length * 8) >>> 0);
  const h = H.slice(); const w = new Int32Array(64); const rot = (x: number, r: number) => (x >>> r) | (x << (32 - r));
  for (let o = 0; o < size; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getInt32(o + i * 4);
    for (let i = 16; i < 64; i++) w[i] = (w[i - 16] + (rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10))) | 0;
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (k + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, k].forEach((x, i) => { h[i] = (h[i] + x) | 0; });
  }
  return h.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

/** The name of a visitor's thread: the first 32 hex digits of the SHA-256 of the visitor's secret, as a feed names it. The page's data carries this, never the secret. */
export function chatDigest(secret: string): string {
  return sha256(secret).slice(0, 32);
}

/** Where this browser keeps its chat secret. */
export const SECRET_KEY = 'agentspaces-chat-secret';
const SECRET = /^[A-Za-z0-9_-]{32,128}$/;
let memorySecret = '';
const newSecret = () => [...globalThis.crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');

/** This browser's chat secret: 32 random bytes as hex in local storage (in memory where it refuses), sent with each line as `secret`. */
export function chatSecret(): string {
  try {
    const store = window.localStorage;
    let secret = store.getItem(SECRET_KEY) || '';
    if (!SECRET.test(secret)) { secret = newSecret(); store.setItem(SECRET_KEY, secret); }
    return secret;
  } catch {
    if (!memorySecret) memorySecret = newSecret();
    return memorySecret;
  }
}

/**
 * The lines one visitor sees. With a key: the key's lines and the visitor's own thread (`<key>:<me>`). With none (a
 * page that draws every thread): every thread except another visitor's, a thread a feed wrote a line into under the
 * author `visitor`. A new array, in the order given.
 */
export function chatThread<T extends ChatLine>(lines: readonly T[], key: string, me: string): T[] {
  const mine = (key || 'main') + ':' + me;
  const others = new Set(lines.filter(m => m.from?.kind !== 'agent' && m.from?.name === 'visitor' && m.key !== mine).map(m => m.key));
  return lines.filter(m => (key ? m.key === key || m.key === mine : !others.has(m.key)));
}

/** One step an agent took on a line: what it read, the tool it called, what it wrote. */
export interface Step { label?: unknown; kind?: unknown; ref?: unknown; at?: unknown }
/**
 * A ChatProgress row as a page reads it. Version 2 adds `message`, the sentence the person reads, and `code`, a short
 * word saying why (SPEC §6.1a.7); a version 1 row has neither.
 */
export interface Progress { id?: unknown; key?: unknown; inReplyTo?: unknown; agent?: unknown; state?: unknown; steps?: unknown; at?: unknown; message?: unknown; code?: unknown }

/** The A2A task states (A2A 1.0 TaskState): the six of version 1, then rejected and auth-required. */
export const TASK_STATES = ['submitted', 'working', 'input-required', 'completed', 'failed', 'canceled', 'rejected', 'auth-required'] as const;
export type TaskState = typeof TASK_STATES[number];

/** The steps of a progress row, at most twenty, each with its words. */
export function stepsOf(p: Progress | undefined): Array<{ label: string; kind: string; ref: string }> {
  const steps = Array.isArray(p?.steps) ? (p!.steps as Step[]) : [];
  return steps.slice(0, 20).map(s => ({ label: String(s.label ?? ''), kind: String(s.kind ?? ''), ref: String(s.ref ?? '') }));
}

/**
 * The ref of the step that said why a line failed before ChatProgress version 2 (the chat feel build of 2026-12-16).
 * Agents now write the reason as the row's `message`; this and {@link stopReason} read the old step on version 1 rows
 * from older agents, and go in 0.9.0 (SPEC §6.1a.7).
 */
export const REASON_REF = 'reason';

/**
 * Why a failed version 1 row stopped: its last step when that is the old reason step, else empty. A row that carries
 * `message` (version 2) never reads the step. Goes in 0.9.0.
 */
export function stopReason(p: Progress | undefined): string {
  if (p?.message != null) return '';
  const steps = stepsOf(p);
  const last = steps[steps.length - 1];
  return last && last.ref === REASON_REF ? last.label.trim() : '';
}

/** The words of the well-known codes (SPEC §6.1a.7) for a row with no message of its own. */
const CODE_WORDS: Record<string, string> = {
  guardrail: 'A safety check declined the request', budget: 'The allowance is used up for now', 'no-model': 'No model is available right now',
  'model-refused': 'The model provider turned the agent down', busy: 'The model is busy right now', timeout: 'The model did not answer',
  'run-stuck': 'The plan could not go on', confirm: 'needs your confirmation', 'sign-in': 'needs your sign-in', consent: 'needs your consent',
};

/**
 * The progress line of a person's line in the A2A words: "submitted", "working: <the last step>", "needs your input" or
 * "needs your sign-in", and nothing once the answer is in (completed). A line that failed, was rejected or waits reads
 * the agent's `message` first, then its code's words, then the stock words.
 */
export function progressWords(p: Progress | undefined): string {
  const state = String(p?.state ?? '');
  const steps = stepsOf(p);
  const said = String(p?.message ?? '').trim() || CODE_WORDS[String(p?.code ?? '')] || '';
  switch (state) {
    case 'submitted': return 'submitted';
    case 'working': return steps.length ? 'working: ' + steps[steps.length - 1].label : 'working';
    case 'input-required': return said || 'needs your input';
    case 'auth-required': return said || 'needs your sign-in';
    case 'failed': return said || stopReason(p) || 'The agent stopped';
    case 'rejected': return said || 'The agent declined this request';
    case 'canceled': return 'stopped at your request';
    default: return '';
  }
}

/**
 * What a person's line waits on: `answered` once an agent's line replies to it; else its progress row's state; else
 * `stopped` when a progress row was seen working and has lapsed with no answer (the agent went away
 * mid-answer), else `waiting`.
 */
export function lineState(line: ChatLine, lines: readonly ChatLine[], progress: Progress | undefined, seenWorking: boolean):
  'answered' | 'stopped' | 'waiting' | TaskState {
  const id = String(line.id ?? '');
  if (id && lines.some(l => l.from?.kind === 'agent' && String(l.inReplyTo ?? '') === id)) return 'answered';
  if (progress) {
    const s = String(progress.state ?? '');
    if ((TASK_STATES as readonly string[]).includes(s)) return s as TaskState;
  }
  return seenWorking ? 'stopped' : 'waiting';
}
