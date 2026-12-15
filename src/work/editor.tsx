/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The body of agentspaces-work/RichEditor, a chunk of its own: a CommonMark text area with a toolbar (the toolbar
// pattern: one Tab stop, the arrow keys between its buttons) for headings, bold, italic, code, lists, checklists, links
// and quotes; a preview through the sanitizing Markdown renderer; and the counts of words and characters, read politely.
// What it stores is sanitized CommonMark: raw HTML is taken out and a link may only go to http, https, mailto or a page
// path, so no script, javascript: URL or markup ever reaches the data.
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { useData, type Ctx } from '../renderer/implementation';
import { Markdown } from '../viz/Markdown';
import type { RichEditorProps } from '../generated/props';

/** CommonMark with its raw HTML removed (tags, comments) and every link or image destination that is not http(s), mailto or relative neutralized. */
export function sanitizeCommonMark(text: string): string {
  let out = text.replace(/<!--[\s\S]*?-->/g, '');
  // a tag inside a tag comes out first, then the one around it: until nothing that reads as a tag is left
  for (let i = 0, was = ''; i < 8 && was !== out; i++) { was = out; out = out.replace(/<\/?[A-Za-z][^<>]*>/g, ''); }
  // a link or an image destination: ](dest) or ]: dest
  // the whole destination up to its closing parenthesis, whitespace and all: a scheme split by a tab is still read as one
  out = out.replace(/(\]\(\s*<?)([^)>]*)/g, (m, lead: string, dest: string) => lead + safeHref(dest));
  out = out.replace(/^(\s{0,3}\[[^\]]+\]:\s*<?)(\S*)/gm, (m, lead: string, dest: string) => lead + safeHref(dest));
  return out;
}
function safeHref(dest: string): string {
  const clean = dest.replace(/[\u0000-\u001F\u007F\s]+/g, '');
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(clean)?.[1]?.toLowerCase();
  return scheme && !['http', 'https', 'mailto'].includes(scheme) ? '#' : dest;
}

type Tool = { label: string; key: string; wrap?: [string, string]; line?: string };
const TOOLS: Tool[] = [
  { label: 'Heading', key: 'H', line: '## ' }, { label: 'Bold', key: 'B', wrap: ['**', '**'] }, { label: 'Italic', key: 'I', wrap: ['_', '_'] },
  { label: 'Code', key: '`', wrap: ['`', '`'] }, { label: 'Bulleted list', key: '•', line: '- ' }, { label: 'Numbered list', key: '⒈', line: '1. ' },
  { label: 'Checklist', key: '☐', line: '- [ ] ' }, { label: 'Link', key: '🔗', wrap: ['[', '](https://)'] }, { label: 'Quote', key: '❝', line: '> ' },
];

export function counts(text: string): { words: number; chars: number } {
  return { words: (text.trim().match(/\S+/g) ?? []).length, chars: [...text].length };
}

/**
 * The editor's body. As a RichEditor it reads and writes the text at props.value. As a form's field (a data card's field
 * of contentMediaType text/markdown, drawn by a Form or a Stepper) it takes the field's text and hands each change to the
 * form (onText), its input id and description the field's own, and draws no label of its own (the field's label names it).
 */
export default function RichEditorBody({ props, ctx, field }: { props: RichEditorProps; ctx: Ctx;
  field?: { name: string; text: string; onText(t: string): void; inputId: string; describedBy?: string; invalid?: boolean; required?: boolean } }) {
  const own = useId();
  const id = field?.inputId ?? own;
  const stored = useData<unknown>(ctx, field ? undefined : props.value);
  const text = field ? field.text : typeof stored === 'string' ? stored : '';
  const [preview, setPreview] = useState(false);
  const [focus, setFocus] = useState(0);
  const area = useRef<HTMLTextAreaElement | null>(null);
  const tools = useRef<Array<HTMLButtonElement | null>>([]);
  const max = typeof props.maxLength === 'number' && props.maxLength > 0 ? props.maxLength : undefined;
  const write = (next: string) => {
    const clean = sanitizeCommonMark(max ? [...next].slice(0, max).join('') : next);
    if (field) field.onText(clean); else ctx.set(props.value, clean);
  };
  const apply = (t: Tool) => {
    const el = area.current;
    const s = el?.selectionStart ?? text.length, e = el?.selectionEnd ?? text.length;
    let next: string, caret: number;
    if (t.wrap) { next = text.slice(0, s) + t.wrap[0] + text.slice(s, e) + t.wrap[1] + text.slice(e); caret = e + t.wrap[0].length; }
    else { const ls = text.lastIndexOf('\n', s - 1) + 1; next = text.slice(0, ls) + t.line + text.slice(ls); caret = e + t.line!.length; }
    write(next);
    setTimeout(() => { el?.focus(); el?.setSelectionRange(caret, caret); }, 0);
  };
  const onToolKey = (e: KeyboardEvent, i: number) => {
    const step = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    const to = step ? (i + step + TOOLS.length) % TOOLS.length : e.key === 'Home' ? 0 : e.key === 'End' ? TOOLS.length - 1 : -1;
    if (to >= 0) { e.preventDefault(); setFocus(to); tools.current[to]?.focus(); }
  };
  const c = counts(text);
  return (
    <div className="as-richeditor">
      {field ? null : <label className="as-richeditor-label" htmlFor={id}>{props.label}</label>}
      <div className="as-richeditor-bar">
        <div role="toolbar" aria-label={`Format ${props.label}`} aria-controls={id} className="as-richeditor-tools">
          {TOOLS.map((t, i) => <button key={t.label} ref={b => { tools.current[i] = b; }} type="button" className="bma-btn" tabIndex={i === focus ? 0 : -1} title={t.label}
            disabled={preview} onClick={() => apply(t)} onKeyDown={e => onToolKey(e, i)}><span aria-hidden="true">{t.key}</span><span className="as-visually-hidden">{t.label}</span></button>)}
        </div>
        <button type="button" className="bma-btn" aria-pressed={preview} onClick={() => setPreview(p => !p)}>Preview</button>
      </div>
      {preview ? <div className="as-richeditor-preview" role="region" aria-label={`${props.label}, preview`} tabIndex={0}><Markdown markdown={text} /></div>
        : <textarea ref={area} id={id} className="as-richeditor-text" rows={typeof props.rows === 'number' ? props.rows : 8} placeholder={props.placeholder} maxLength={max}
          value={text} onChange={e => write(e.target.value)} aria-describedby={[field?.describedBy, id + '-counts'].filter(Boolean).join(' ')}
          name={field?.name} aria-invalid={field?.invalid ? true : undefined} required={field?.required || undefined} />}
      <span id={id + '-counts'} className="as-richeditor-counts bma-small bma-muted" aria-live="polite">{c.words} word{c.words === 1 ? '' : 's'}, {c.chars}{max ? ` of ${max}` : ''} character{c.chars === 1 ? '' : 's'}</span>
    </div>
  );
}
