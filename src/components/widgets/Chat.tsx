/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-widgets/Chat: the one agentic chat. The ChatMessage
// rows of one key as bubbles, a person's on the right and an agent's on the left, the agent named over the thread, each
// with its time in the viewer's zone, in the order of chatOrder; the visitor's own thread (chatThread, chatSecret);
// suggestions as chips, a fixed list or the rows an agent writes at a bound path, so the follow-ups change with each
// answer (../../chat/followups); a Send box whose draft survives a redraw. Under a person's line, the progress of its answer from
// the line's ChatProgress in the A2A task words (an ARIA status a screen reader announces), with the agent's steps in a list that opens,
// and "The agent stopped" with Retry when the agent failed or its progress lapsed while it worked; an
// answered line keeps the list of steps the agent took while its progress stands. An
// answer of text/markdown draws as safe Markdown whose code blocks copy. Attachments and
// citations are chips by name that open the file in the FilePreview the chat names; a person attaches by
// dropping a file on the chat, by the Attach button, or from a FileTree's Ask about. The controls copy, retry, stop and
// feedback, which is a thumbs up and a thumbs down with a pressed state the chat keeps per line for the page's life.
// Whole answers only: the chat streams no text.
//
// The visitor's secret rides with a sent line only through the page's write action ("write"), which the feed takes as
// the proof of the visitor's thread; a design that names another writeAction never carries it into an action.
// ChatInput and Conversation draw through this component (aliases through 0.6.x).
//
// A line with a confirm block (ChatMessage version 3, SPEC §6.1a.7) draws as a request card in its bubble: the
// question, what it does, the desk and the deadline in the viewer's zone, the approvals so far, a reason box, and a
// button per verdict the desk offers. A press sends the person's line through the same write, its text the reply in
// words ("approve K7Q2 within policy") and its answer block naming the request; the feed proves the person, the desk
// decides. Once the desk writes the decision, every copy of the card shows the outcome and its buttons go.
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { define, useData, useRows, type Ctx } from '../../renderer/implementation';
import type { ChatProps } from '../../generated/props';
import { Markdown } from '../../viz/Markdown';
import { BlocksContext, type Blocks } from '../../blocks/registry';
import { chatDigest, chatOrder, chatSecret, chatThread, chatTime, chatWhen, confirmNow, confirmOf, lineState, progressWords, stepsOf, verdictWords, type ChatLine, type ConfirmBlock, type Progress } from '../../chat/thread';
import { onAttach, previewPath } from '../../chat/links';
import { chipsOf, suggestionsPath } from '../../chat/followups';

interface FileRow { id?: string; name?: string; path?: string; root?: string; mediaType?: string }
interface Cite { file?: string; path?: string; name?: string }

/**
 * What a host draws under an agent's line beside the open chat's own: a platform's closed extras, such as the
 * model that served the answer; each gets the line and the surface's context and draws nothing for a line it knows
 * nothing of.
 */
export type ChatExtra = (line: ChatLine, ctx: Ctx) => ReactNode;
const extras: ChatExtra[] = [];
/** Adds a host's extra under every agent line of every chat on the page; call before the first draw. */
export function registerChatExtra(extra: ChatExtra): void {
  if (!extras.includes(extra)) extras.push(extra);
}

/** The page's write action: the only action a visitor's secret rides with. */
export const PAGE_WRITE = 'write';
/** Typed text not yet sent, per chat, so a redraw or a remount keeps it. */
const drafts = new Map<string, string>();
/** The mounted chats' draft setters, by surface/component, and the chat drawn last, for askChat. */
const draftSetters = new Map<string, (text: string) => void>();
let lastChat = '';

/**
 * Puts text in a chat's box, as a person would type it, for them to finish and send (srad/agentspaces-geo.md GEO-S-03:
 * a feature card's Ask). The target is a chat's id on the asking surface, a surface/id pair, or empty for the chat the page
 * drew last; false when no such chat is drawn.
 */
export function askChat(target: string | undefined, fromSurface: string, text: string): boolean {
  const id = !target ? lastChat : target.includes('/') ? target : `${fromSurface}/${target}`;
  const set = id ? draftSetters.get(id) : undefined;
  if (!set) return false;
  set(text);
  return true;
}

/** The person's lines whose progress was seen working, per chat, so a lapse reads as the agent stopping. */
const seenWorking = new Map<string, Set<string>>();
/**
 * The feedback a person gave each agent line, by surface/component/line, for the page's life: the pressed thumb shows
 * after a redraw or a remount, and the same press twice sends once. Kept in the page alone, since a feedback record
 * the chat could read back would need a data contract of its own.
 */
const feedbackGiven = new Map<string, 'up' | 'down'>();

/** The requests a person answered on this page, by surface/component/request, so a redraw keeps the card as answered. */
const answered = new Map<string, string>();

/** The words of a verdict's button. */
const VERB: Record<string, string> = { approve: 'Approve', reject: 'Reject', amend: 'Amend' };

/**
 * A desk's request in a bubble (SPEC §6.1a.7): what is asked, by when, and the buttons, or the outcome once decided. The
 * reason box is required when the desk says so; a press is sent once.
 */
function ConfirmCard({ c, done, onAnswer }: { c: ConfirmBlock; done: string | undefined; onAnswer: (verdict: string, reason: string) => void }) {
  const [reason, setReason] = useState('');
  const deadline = c.deadline ? new Date(c.deadline) : undefined;
  const late = deadline && !Number.isNaN(deadline.getTime()) ? deadline : undefined;
  const decided = c.state === 'decided';
  const needs = c.reasons === 'required' && !reason.trim();
  const label = 'Request: ' + c.question;
  return (
    <div className={'as-chat-confirm' + (decided ? ' as-decided as-verdict-' + c.verdict : '')} role="group" aria-label={label} data-request={c.invocationId}>
      <div className="as-confirm-question"><b>{c.question}</b></div>
      {c.summary ? <div className="as-confirm-summary">{c.summary}</div> : null}
      <div className="bma-muted bma-small as-confirm-meta">
        {c.action ? <span className="as-confirm-action">{c.action}</span> : null}
        {c.desk ? <span> · {c.desk}</span> : null}
        {late && !decided ? <span> · until <time dateTime={late.toISOString()} title={late.toLocaleString()}>{chatTime({ at: c.deadline })}</time></span> : null}
        {c.quorum > 1 ? <span className="as-confirm-votes"> · {c.approvals} of {c.quorum} approvals</span> : null}
        {c.code ? <span> · code {c.code}</span> : null}
      </div>
      {decided ? (
        <div className="as-confirm-outcome" role="status">
          {verdictWords(c)}{c.by.length ? ' by ' + c.by.map(b => b.replace(/^person:/, '')).join(', ') : ''}{c.reason ? ': ' + c.reason : ''}
        </div>
      ) : done ? (
        <div className="as-confirm-outcome" role="status">You answered {done}; waiting for the desk.</div>
      ) : (
        <div className="as-confirm-act">
          {c.reasons !== 'none' ? (
            <input className="as-confirm-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={2000}
              aria-label={c.reasons === 'required' ? 'Reason (required)' : 'Reason (optional)'} placeholder={c.reasons === 'required' ? 'Reason (required)' : 'Reason (optional)'} />
          ) : null}
          {c.options.map(o => (
            <button key={o} type="button" className={'bma-btn' + (o === 'approve' ? ' primary' : '')} disabled={needs}
              onClick={() => onAnswer(o, reason.trim())}>{VERB[o] ?? o}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The thumbs of the feedback control, inline SVG in currentColor, so a theme colours them and no icon font loads. */
function Thumb({ down }: { down?: boolean }) {
  return (
    <svg className="as-thumb" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" style={down ? { transform: 'rotate(180deg)' } : undefined}>
      <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
        d="M7 10v11H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3Zm0 0 4-7a2.5 2.5 0 0 1 2.9 2.9L13 10h5.6a2 2 0 0 1 2 2.4l-1.4 7A2 2 0 0 1 17.2 21H7" />
    </svg>
  );
}

/** What a chat takes from its properties; ChatInput and Conversation map theirs onto these. */
export interface ChatOptions {
  reads?: string; progress?: string; files?: string; key?: string; agent?: string; placeholder?: string;
  /** A list of questions, or a binding ({"@path": ...}) to the rows an agent writes: strings, or { text, label, line }. */
  suggestions?: unknown;
  attach?: boolean; format?: string; controls?: unknown[]; max?: number; preview?: string; writeAction?: string;
  /** The host carries only the conversation the person chose, in threads under the key: every row is drawn, and each person line is the viewer's. */
  scoped?: boolean;
  /** A data model path (a page path under /_page/ reaches every surface) where an answer's Details writes the id of the line it answers. */
  select?: string;
  /** The fence languages of an answer's Markdown drawn by the blocks catalog's components; image draws a file:<id> image of the rows at files. */
  blocks?: unknown[];
}

/** The plain text of a line: a run of lines that start with "- " is a list, every other line a paragraph; text only. */
function PlainText({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let items: string[] = [];
  const flush = () => { if (items.length) { out.push(<ul key={out.length}>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>); items = []; } };
  for (const line of text.split('\n')) {
    if (line.startsWith('- ')) { items.push(line.slice(2)); continue; }
    flush();
    if (line.trim()) out.push(<p key={out.length}>{line}</p>);
  }
  flush();
  return <>{out}</>;
}

/**
 * The rows of a scoped chat: the key's own and every thread under it ({key}:...), which a host that keeps each
 * person's conversations apart has already narrowed to the one the person chose; with no key, every row.
 */
export function scopedThread<T extends ChatLine>(lines: readonly T[], key: string): T[] {
  return key ? lines.filter(m => m.key === key || String(m.key ?? '').startsWith(key + ':')) : [...lines];
}

/** The chat itself, for the three names it draws under. */
export function ChatView({ o, ctx }: { o: ChatOptions; ctx: Ctx }) {
  const key = String(o.key ?? '');
  const id = ctx.surfaceId + '/' + ctx.componentId;
  const [secret] = useState(chatSecret);
  const me = chatDigest(secret);
  const mine = (key || 'main') + ':' + me;
  const max = typeof o.max === 'number' && o.max > 0 ? Math.min(1000, o.max) : 100;
  const all = useRows<ChatLine>(ctx, o.reads ?? '/conversations');
  // scoped: the host carries only the conversation the person chose, in threads under the key, so each of its rows is drawn
  const lines = chatOrder(o.scoped ? scopedThread(all, key) : chatThread(all, key, me)).slice(-max);
  const firstAsk = new Map<string, ChatLine>();
  for (const l of lines) {
    const c = l.from?.kind === 'agent' ? confirmOf(l) : undefined;
    if (c && !firstAsk.has(c.invocationId)) firstAsk.set(c.invocationId, l);
  }
  const progress = useRows<Progress>(ctx, o.progress ?? '/progress');
  const files = useRows<FileRow>(ctx, o.files ?? '/files');
  // the blocks an answer's Markdown draws (agentspaces-blocks), and the files its images may name
  const blockList = (Array.isArray(o.blocks) ? o.blocks : []).map(String);
  const blocks = useMemo<Blocks>(() => ({ enabled: new Set(blockList), files, fileUrl: f => ctx.fileUrl(f as FileRow, true) }), [blockList.join(','), files]); // eslint-disable-line react-hooks/exhaustive-deps
  const [text, setText] = useState(() => drafts.get(id) ?? '');
  const [pending, setPending] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // the newest line when the person last sent: its follow-ups hide at once, before the person's line comes back
  const [repliedTo, setRepliedTo] = useState('');
  const [, setFeedback] = useState(0);
  const [, setAnswered] = useState(0);
  const log = useRef<HTMLDivElement>(null);
  const controls = new Set((Array.isArray(o.controls) ? o.controls : []).map(String));
  const selected = useData<unknown>(ctx, typeof o.select === 'string' && o.select ? o.select : undefined);
  const writeAction = typeof o.writeAction === 'string' && o.writeAction ? o.writeAction : PAGE_WRITE;
  useEffect(() => { const el = log.current; if (el) el.scrollTop = el.scrollHeight; }, [lines.length]);
  useEffect(() => onAttach(ctx.surfaceId, ctx.componentId, fileId => setPending(p => (p.includes(fileId) ? p : [...p, fileId]))), [ctx.surfaceId, ctx.componentId]);
  useEffect(() => {
    draftSetters.set(id, t => { drafts.set(id, t); setText(t); });
    lastChat = id;
    return () => { draftSetters.delete(id); if (lastChat === id) lastChat = [...draftSetters.keys()].pop() ?? ''; };
  }, [id]);
  const fileOf = (fileId: string) => files.find(f => f.id === fileId);
  const nameOf = (fileId: string, fallback?: string) => fileOf(fileId)?.name || fallback || fileId;
  const openFile = (fileId: string) => {
    const path = previewPath(ctx.component(o.preview));
    if (path) ctx.set(path, fileId);
  };
  const send = (words: string, inReplyTo = '', attachments: string[] = pending, extra: Record<string, unknown> = {}) => {
    const t = words.trim();
    if (!t) return;
    setRepliedTo(String(lines.at(-1)?.id ?? ''));
    const entry: Record<string, unknown> = { key, text: t, inReplyTo, attachments, ...extra };
    if (writeAction === PAGE_WRITE) entry.secret = secret;   // the secret goes to the feed's write alone
    ctx.dispatch(writeAction, { type: 'ChatMessage', entry });
  };
  const submit = () => {
    if (!text.trim()) return;
    send(text);
    setText(''); drafts.delete(id); setPending([]); setNote('');
  };
  const upload = async (list: FileList | File[]) => {
    for (const file of Array.from(list)) {
      setNote(`uploading ${file.name}`);
      const r = await ctx.upload(file);
      if (r === false) { setNote('this page does not share files'); return; }
      if (r.status < 200 || r.status >= 300) { setNote(`${file.name} refused: ${refusal(r.body) || r.status}`); continue; }
      try {
        const shared = JSON.parse(r.body || '{}') as { id?: string };
        if (shared.id) setPending(p => [...p, String(shared.id)]);
        setNote('');
      } catch { setNote(`${file.name} shared`); }
    }
  };
  const onDrop = (e: DragEvent) => {
    if (!o.attach) return;
    e.preventDefault();
    if (e.dataTransfer?.files?.length) void upload(e.dataTransfer.files);
  };
  const seen = seenWorking.get(id) ?? new Set<string>();
  seenWorking.set(id, seen);
  const progressOf = (lineId: string) => progress.filter(p => String(p.inReplyTo ?? '') === lineId).sort((a, b) => chatWhen(a as ChatLine) - chatWhen(b as ChatLine)).pop();
  /** The steps the agent took on a line, behind a button that opens them. */
  const stepList = (lineId: string, steps: ReturnType<typeof stepsOf>) => (
    <span className="as-chat-steps">
      <button type="button" className="bma-btn" aria-expanded={Boolean(open[lineId])} onClick={() => setOpen(s => ({ ...s, [lineId]: !s[lineId] }))}>
        {steps.length} {steps.length === 1 ? 'step' : 'steps'}
      </button>
      {open[lineId] ? <ol>{steps.map((s, k) => <li key={k} data-kind={s.kind}>{s.kind ? s.kind + ': ' : ''}{s.label}</li>)}</ol> : null}
    </span>
  );
  const agent = o.agent ? String(o.agent) : '';
  // the chips: the list, or the agent's rows at the bound path, each of an answer only while that answer is the newest line
  const bound = suggestionsPath(o.suggestions);
  const rows = useRows<unknown>(ctx, bound);
  const suggestions = chipsOf(bound ? rows : Array.isArray(o.suggestions) ? o.suggestions : [], String(lines.at(-1)?.id ?? ''), repliedTo);
  /** A thumb pressed on a line: sent when it changes the person's choice, nothing on a second press of the same one. */
  const feedback = (lineId: string, key: string, value: 'up' | 'down') => {
    const at = id + '/' + lineId;
    if (feedbackGiven.get(at) === value) return;
    feedbackGiven.set(at, value);
    setFeedback(n => n + 1);
    ctx.dispatch('chat.feedback', { line: lineId, key, value });
  };
  const chip = (fileId: string, label: string, kind: 'attachment' | 'cite') => (
    <button key={kind + fileId + label} type="button" className={'bma-pill as-chat-chip as-chat-' + kind} onClick={() => openFile(fileId)}
      title={o.preview ? 'Open in the preview' : label} aria-label={(kind === 'cite' ? 'Source: ' : 'Attachment: ') + label}>{label}</button>
  );
  return (
    <div className="as-chat bma-conversation" data-component="Chat" onDragOver={e => { if (o.attach) e.preventDefault(); }} onDrop={onDrop}>
      {agent ? <div className="bma-muted bma-small as-chat-who">Chat with <b>{agent}</b></div> : null}
      <div className="log" ref={log} role="log" aria-live="polite" aria-label={agent ? `Chat with ${agent}` : 'Chat'}>
        {lines.length ? lines.map((l, i) => {
          const lineId = String(l.id ?? '');
          // a desk's later line for a request it already showed (its decision) updates that card rather than adding one
          const ask = l.from?.kind === 'agent' ? confirmOf(l) : undefined;
          if (ask && firstAsk.get(ask.invocationId) !== l) return null;
          const kind = l.from?.kind === 'agent' ? 'agent' : 'person';
          const ms = chatWhen(l); const when = Number.isNaN(ms) ? undefined : new Date(ms);
          const who = kind === 'person' && (o.scoped || !l.from?.name || l.key === mine) ? 'you' : String(l.from?.name || kind);
          const markdown = kind === 'agent' && (l.format === 'text/markdown' || (!l.format && o.format === 'text/markdown'));
          const attachments = (Array.isArray(l.attachments) ? l.attachments : []).map(String);
          const cites = (Array.isArray(l.cites) ? l.cites : []) as Cite[];
          const p = kind === 'person' ? progressOf(lineId) : undefined;
          if (p && String(p.state) === 'working') seen.add(lineId);
          const state = kind === 'person' ? lineState(l, all, p, seen.has(lineId)) : 'answered';
          const steps = stepsOf(p);
          const question = kind === 'agent' ? all.find(q => String(q.id ?? '') === String(l.inReplyTo ?? '')) : undefined;
          const request = kind === 'agent' ? confirmNow(l, all) : undefined;
          const answer = (verdict: string, reason: string) => {
            if (!request) return;
            const at = id + '/' + request.invocationId;
            if (answered.has(at)) return;
            answered.set(at, verdict);
            setAnswered(n => n + 1);
            // the line in words as well, so a desk or a reader that knows no answer block still reads the reply
            send([verdict, request.code, reason].filter(Boolean).join(' '), lineId, [],
              { answer: { invocationId: request.invocationId, verdict, reason, amendedArguments: '' } });
          };
          return (
            <div key={lineId || i} className={`line ${kind}`} data-line={lineId}>
              <div className="bubble">
                <div className="meta"><b>{who}</b> <time className="bma-muted bma-small" dateTime={when?.toISOString()} title={when?.toLocaleString()}>{chatTime(l)}</time></div>
                {request ? <ConfirmCard c={request} done={answered.get(id + '/' + request.invocationId)} onAnswer={answer} />
                  : <div className="text">{markdown ? <BlocksContext.Provider value={blocks}><Markdown markdown={String(l.text ?? '')} copy /></BlocksContext.Provider> : <PlainText text={String(l.text ?? '')} />}</div>}
                {attachments.length ? <div className="as-chat-chips">{attachments.map(a => chip(a, nameOf(a), 'attachment'))}</div> : null}
                {cites.length ? <div className="as-chat-chips"><span className="bma-muted bma-small">Sources:</span> {cites.map(c => chip(String(c.file ?? ''), c.name || nameOf(String(c.file ?? ''), c.path), 'cite'))}</div> : null}
                {kind === 'agent' && extras.length ? <div className="as-chat-extras">{extras.map((x, k) => <span key={k}>{x(l, ctx)}</span>)}</div> : null}
                {kind === 'agent' && (controls.size || o.select) ? (
                  <div className="as-chat-controls">
                    {o.select ? (() => {
                      // the answer's Details: the details beside the chat show this answer, a second press the newest again
                      const asked = String(l.inReplyTo || lineId);
                      return <button type="button" className="bma-btn as-chat-details" aria-pressed={selected === asked}
                        onClick={() => ctx.set(String(o.select), selected === asked ? null : asked)}>Details</button>;
                    })() : null}
                    {controls.has('copy') ? <button type="button" className="bma-btn" onClick={() => { void navigator.clipboard?.writeText(String(l.text ?? '')); }}>Copy</button> : null}
                    {controls.has('retry') && question ? <button type="button" className="bma-btn" onClick={() => send(String(question.text ?? ''), String(question.id ?? ''), [])}>Retry</button> : null}
                    {controls.has('feedback') ? <span className="as-chat-feedback" role="group" aria-label="Was this helpful?">
                      <button type="button" className="bma-btn as-chat-thumb" aria-label="Helpful" title="Helpful" aria-pressed={feedbackGiven.get(id + '/' + lineId) === 'up'}
                        onClick={() => feedback(lineId, String(l.key ?? ''), 'up')}><Thumb /></button>
                      <button type="button" className="bma-btn as-chat-thumb" aria-label="Not helpful" title="Not helpful" aria-pressed={feedbackGiven.get(id + '/' + lineId) === 'down'}
                        onClick={() => feedback(lineId, String(l.key ?? ''), 'down')}><Thumb down /></button>
                    </span> : null}
                  </div>
                ) : null}
              </div>
              {kind === 'person' && (state === 'answered' || state === 'completed') && steps.length ? (
                <div className="as-chat-progress as-state-completed">{stepList(lineId, steps)}</div>
              ) : null}
              {kind === 'person' && state !== 'answered' && state !== 'completed' && state !== 'waiting' ? (
                <div className={'as-chat-progress as-state-' + state} role="status" aria-live="polite">
                  <span>{state === 'stopped' ? 'The agent stopped' : progressWords(p)}</span>
                  {steps.length ? stepList(lineId, steps) : null}
                  {(state === 'working' || state === 'submitted') && controls.has('stop')
                    ? <button type="button" className="bma-btn" onClick={() => ctx.dispatch('chat.stop', { line: lineId, key: String(l.key ?? '') })}>Stop</button> : null}
                  {state === 'stopped' || state === 'failed' || state === 'canceled'
                    ? <button type="button" className="bma-btn" onClick={() => send(String(l.text ?? ''), lineId, attachments)}>Retry</button> : null}
                </div>
              ) : null}
            </div>
          );
        }) : <div className="bma-empty">{suggestions.length ? 'No message yet. Tap a suggestion or type below.' : 'No message yet.'}</div>}
      </div>
      {/* one set of suggestions per thread, outside the log and over the Send box: a list stays put as answers arrive and
          is never drawn again under each answer; bound follow-ups change with the newest answer in the same place */}
      {suggestions.length ? (
        <div className="suggestions" role="group" aria-label="suggested questions">
          {suggestions.map(s => <button key={s.text} type="button" className="bma-pill as-chat-suggestion" title={s.words === s.text ? undefined : s.text}
            data-line={s.line || undefined} onClick={() => send(s.text)}>{s.words}</button>)}
        </div>
      ) : null}
      {pending.length ? (
        <div className="as-chat-chips as-chat-pending" aria-label="attached to the next line">
          {pending.map(f => <span key={f} className="bma-pill">{nameOf(f)} <button type="button" className="as-chat-unattach" aria-label={'Remove ' + nameOf(f)} onClick={() => setPending(p => p.filter(x => x !== f))}>×</button></span>)}
        </div>
      ) : null}
      {note ? <div className="bma-muted bma-small" role="status">{note}</div> : null}
      <form className="send" onSubmit={e => { e.preventDefault(); submit(); }}>
        {o.attach ? (
          <label className="bma-btn as-chat-attach">Attach<input type="file" multiple className="as-visually-hidden" aria-label="Attach a file" onChange={e => { if (e.target.files?.length) void upload(e.target.files); e.target.value = ''; }} /></label>
        ) : null}
        <input value={text} onChange={e => { setText(e.target.value); if (e.target.value) drafts.set(id, e.target.value); else drafts.delete(id); }}
          placeholder={String(o.placeholder || (agent ? `Ask ${agent}` : 'Type a message; an agent that takes it answers'))} aria-label="message" ref={ctx.accessibilityRef} />
        <button type="submit" className="bma-btn primary">Send</button>
      </form>
    </div>
  );
}

/** The reason a feed gave for a refusal: its JSON error, else the body. */
function refusal(body: string): string {
  try { return String((JSON.parse(body) as { error?: unknown }).error ?? ''); } catch { return body; }
}

export const Chat = define<ChatProps>('Chat', ({ props, ctx }) => <ChatView o={props as ChatOptions} ctx={ctx} />);
