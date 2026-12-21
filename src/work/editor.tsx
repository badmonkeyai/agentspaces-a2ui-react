/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The body of agentspaces-work/RichEditor, a chunk of its own: a CommonMark text area with a toolbar (the toolbar
// pattern: one Tab stop, the arrow keys between its buttons) for headings, bold, italic, code, lists, checklists, links,
// quotes and tables; a preview through the sanitizing Markdown renderer; and the counts of words and characters, read
// politely. A table (RMX-K-12) is a GitHub Flavored Markdown pipe table in the text (./table): Table inserts one, and
// with the caret in a table the row and column tools add and remove its rows and columns; outside a table they say so
// (aria-disabled, still in the toolbar's arrow order). The counts read a table's cells, not its pipes.
// What it stores is sanitized CommonMark (../viz/commonmark): raw HTML is taken out and a link may only go to http, https,
// mailto or a page path, so no script, javascript: URL or markup ever reaches the data.
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { useData, type Ctx } from '../renderer/implementation';
import { Markdown } from '../viz/Markdown';
import type { RichEditorProps } from '../generated/props';
import { sanitizeCommonMark } from '../viz/commonmark';
import type { Edit, TableAt } from './table';

// the table functions (./table) are a chunk of their own, loaded the first time a person uses a table tool
type TableOps = typeof import('./table');
type Tool = { label: string; key: string; wrap?: [string, string]; line?: string; table?: (ops: TableOps) => (text: string, t: TableAt) => Edit | undefined; insert?: true };
const TOOLS: Tool[] = [
  { label: 'Heading', key: 'H', line: '## ' }, { label: 'Bold', key: 'B', wrap: ['**', '**'] }, { label: 'Italic', key: 'I', wrap: ['_', '_'] },
  { label: 'Code', key: '`', wrap: ['`', '`'] }, { label: 'Bulleted list', key: '•', line: '- ' }, { label: 'Numbered list', key: '⒈', line: '1. ' },
  { label: 'Checklist', key: '☐', line: '- [ ] ' }, { label: 'Link', key: '🔗', wrap: ['[', '](https://)'] }, { label: 'Quote', key: '❝', line: '> ' },
  { label: 'Table', key: '▦', insert: true }, { label: 'Add row', key: '+R', table: o => o.addRow }, { label: 'Add column', key: '+C', table: o => o.addColumn },
  { label: 'Remove row', key: '−R', table: o => o.removeRow }, { label: 'Remove column', key: '−C', table: o => o.removeColumn },
];
const DELIMITER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
/** A line that reads as a row of a table: it has a pipe that is not escaped. */
const isRow = (line: string) => /(^|[^\\])\|/.test(line);
/** Whether the caret's line reads as a table's row, so the row and column tools are offered (the tool itself checks the whole table). */
const onTableLine = (text: string, caret: number) => caret >= 0 && isRow(text.slice(text.lastIndexOf('\n', caret - 1) + 1, text.indexOf('\n', caret) < 0 ? text.length : text.indexOf('\n', caret)));
/** The text as its words read: a table's delimiter rows and its pipes are not words. */
function wordsOf(text: string): number {
  const plain = text.split('\n').filter(l => !(DELIMITER.test(l) && l.includes('-') && l.includes('|'))).join('\n').replace(/(^|[^\\])\|/g, '$1 ');
  return (plain.trim().match(/\S+/g) ?? []).length;
}

/** The words (a table's cells, not its pipes or its delimiter row) and the characters of the text. */
export function counts(text: string): { words: number; chars: number } {
  return { words: wordsOf(text), chars: [...text].length };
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
  // the caret, followed as a person types, clicks or moves it, so the table tools know whether it is in a table
  const [caret, setCaret] = useState(-1);
  const [said, setSaid] = useState('');
  const area = useRef<HTMLTextAreaElement | null>(null);
  const tools = useRef<Array<HTMLButtonElement | null>>([]);
  const max = typeof props.maxLength === 'number' && props.maxLength > 0 ? props.maxLength : undefined;
  const write = (next: string) => {
    const clean = sanitizeCommonMark(max ? [...next].slice(0, max).join('') : next);
    if (field) field.onText(clean); else ctx.set(props.value, clean);
  };
  const inTable = onTableLine(text, caret);
  const apply = async (t: Tool) => {
    const el = area.current;
    const s = el?.selectionStart ?? text.length, e = el?.selectionEnd ?? text.length;
    let next: string, at: number;
    if (t.table || t.insert) {
      const ops = await import('./table');
      if (t.table) {
        const table = ops.tableAt(text, s);
        const edit = table ? t.table(ops)(text, table) : undefined;
        if (!edit) { setSaid(table ? `${t.label} is not possible here.` : `${t.label}: put the caret in a table first.`); return; }
        next = edit.text; at = edit.caret; setSaid(`${t.label}: done.`);
      } else { const edit = ops.insertTable(text, e); next = edit.text; at = edit.caret; setSaid('Table inserted.'); }
    }
    else if (t.wrap) { next = text.slice(0, s) + t.wrap[0] + text.slice(s, e) + t.wrap[1] + text.slice(e); at = e + t.wrap[0].length; }
    else { const ls = text.lastIndexOf('\n', s - 1) + 1; next = text.slice(0, ls) + t.line + text.slice(ls); at = e + t.line!.length; }
    write(next);
    setCaret(at);
    setTimeout(() => { el?.focus(); el?.setSelectionRange(at, at); }, 0);
  };
  const follow = () => setCaret(area.current?.selectionStart ?? -1);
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
        <div role="toolbar" aria-label={`Format ${props.label}`} aria-controls={preview ? undefined : id} className="as-richeditor-tools">
          {TOOLS.map((t, i) => <button key={t.label} ref={b => { tools.current[i] = b; }} type="button" className={'bma-btn' + (t.table ? ' as-richeditor-table-tool' : '')} tabIndex={i === focus ? 0 : -1} title={t.label}
            disabled={preview} aria-disabled={t.table && !inTable ? true : undefined} onClick={() => void apply(t)} onKeyDown={e => onToolKey(e, i)}><span aria-hidden="true">{t.key}</span><span className="as-visually-hidden">{t.label}</span></button>)}
        </div>
        <button type="button" className="bma-btn" aria-pressed={preview} onClick={() => setPreview(p => !p)}>Preview</button>
      </div>
      {preview ? <div className="as-richeditor-preview" role="region" aria-label={`${props.label}, preview`} tabIndex={0}><Markdown markdown={text} /></div>
        : <textarea ref={area} id={id} className="as-richeditor-text" rows={typeof props.rows === 'number' ? props.rows : 8} placeholder={props.placeholder} maxLength={max}
          value={text} onChange={e => { write(e.target.value); setCaret(e.target.selectionStart ?? -1); }} onSelect={follow} onKeyUp={follow} onClick={follow} aria-describedby={[field?.describedBy, id + '-counts'].filter(Boolean).join(' ')}
          name={field?.name} aria-invalid={field?.invalid ? true : undefined} required={field?.required || undefined} />}
      {/* what a table tool did, said politely; not a status role, so a form around the editor keeps the page's one status */}
      <span className="as-visually-hidden as-richeditor-said" aria-live="polite">{said}</span>
      <span id={id + '-counts'} className="as-richeditor-counts bma-small bma-muted" aria-live="polite">{c.words} word{c.words === 1 ? '' : 's'}, {c.chars}{max ? ` of ${max}` : ''} character{c.chars === 1 ? '' : 's'}</span>
    </div>
  );
}
