/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The tables of agentspaces-work/RichEditor (RMX-K-12): GitHub Flavored Markdown pipe tables, kept as
// text in the CommonMark the editor stores, never as HTML. These are plain functions over the text and the caret: find
// the table the caret is in, insert one, and add or remove a row or a column, each giving the new text and where the
// caret goes. A table is written back aligned (each column padded to its widest cell), so it reads in the text area as
// it will in the preview. A cell's own escaped pipe (\|) stays in its cell.

/** A table in the text: where it starts and ends, its cells by row (the header first, no delimiter row), each column's alignment, and the caret's cell. */
export interface TableAt { start: number; end: number; rows: string[][]; align: Align[]; row: number; col: number }
type Align = '' | 'left' | 'center' | 'right';
export interface Edit { text: string; caret: number }

const DELIMITER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
/** A line that reads as a row of a table: it has a pipe that is not escaped. */
const isRow = (line: string) => /(^|[^\\])\|/.test(line);

/** A row's cells: split on the pipes that are not escaped, the outer pipes dropped, each cell trimmed. */
export function cellsOf(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const out: string[] = [];
  let cell = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') { cell += '\\|'; i++; continue; }
    if (s[i] === '|') { out.push(cell.trim()); cell = ''; continue; }
    cell += s[i];
  }
  out.push(cell.trim());
  return out;
}

const alignOf = (cell: string): Align => {
  const c = cell.trim(), l = c.startsWith(':'), r = c.endsWith(':');
  return l && r ? 'center' : r ? 'right' : l ? 'left' : '';
};

/** The table the caret is in, or undefined: a header row, a delimiter row, then body rows, up to a line that is no row. */
export function tableAt(text: string, caret: number): TableAt | undefined {
  const lines = text.split('\n');
  const starts: number[] = [];
  for (let i = 0, at = 0; i < lines.length; i++) { starts.push(at); at += lines[i].length + 1; }
  let line = starts.findIndex((s, i) => caret >= s && caret <= s + lines[i].length);
  if (line < 0) line = lines.length - 1;
  if (!isRow(lines[line]) && !DELIMITER.test(lines[line])) return undefined;
  let first = line;
  while (first > 0 && (isRow(lines[first - 1]) || DELIMITER.test(lines[first - 1]))) first--;
  // the header is the row just above the first delimiter row at or after the block's start
  let head = -1;
  for (let i = first; i < lines.length - 1 && i <= line; i++) if (isRow(lines[i]) && DELIMITER.test(lines[i + 1]) && lines[i + 1].includes('-')) { head = i; break; }
  if (head < 0) return undefined;
  let last = head + 1;
  while (last + 1 < lines.length && isRow(lines[last + 1]) && lines[last + 1].trim() !== '') last++;
  if (line < head || line > last) return undefined;
  const header = cellsOf(lines[head]);
  const width = header.length;
  const align = cellsOf(lines[head + 1]).map(alignOf);
  const rows = [header, ...lines.slice(head + 2, last + 1).map(cellsOf)].map(r => Array.from({ length: width }, (_, k) => r[k] ?? ''));
  // the caret's column: the pipes before it on its line
  const before = lines[line].slice(0, caret - starts[line]).replace(/\\\|/g, '').replace(/^\s*\|/, '');
  const col = Math.max(0, Math.min(width - 1, (before.match(/\|/g) ?? []).length));
  const row = line === head ? 0 : line === head + 1 ? 0 : line - head - 1;
  return { start: starts[head], end: starts[last] + lines[last].length, rows, align: Array.from({ length: width }, (_, k) => align[k] ?? ''), row, col };
}

/** A table as aligned text: each column as wide as its widest cell (three at least, the delimiter's dashes). */
export function formatTable(rows: string[][], align: Align[]): string {
  const width = Math.max(1, ...rows.map(r => r.length));
  const w = Array.from({ length: width }, (_, k) => Math.max(3, ...rows.map(r => [...(r[k] ?? '')].length)));
  const pad = (s: string, k: number) => s + ' '.repeat(w[k] - [...s].length);
  const line = (r: string[]) => '| ' + w.map((_, k) => pad(r[k] ?? '', k)).join(' | ') + ' |';
  const dash = (k: number) => {
    const a = align[k] ?? '';
    const n = w[k] - (a === 'center' ? 2 : a ? 1 : 0);
    return (a === 'left' || a === 'center' ? ':' : '') + '-'.repeat(n) + (a === 'right' || a === 'center' ? ':' : '');
  };
  return [line(rows[0] ?? []), '| ' + w.map((_, k) => dash(k)).join(' | ') + ' |', ...rows.slice(1).map(line)].join('\n');
}

/** Where a cell's text starts in a table written by formatTable, from the table's start. */
function cellOffset(table: string, row: number, col: number): number {
  const lines = table.split('\n');
  const at = row === 0 ? 0 : row + 1;   // the delimiter is the second line
  let off = 0;
  for (let i = 0; i < at && i < lines.length; i++) off += lines[i].length + 1;
  const line = lines[Math.min(at, lines.length - 1)];
  let pipes = 0, i = 0;
  for (; i < line.length; i++) if (line[i] === '|' && line[i - 1] !== '\\' && pipes++ === col) break;
  return off + Math.min(line.length, i + 2);
}

function replace(text: string, t: TableAt, rows: string[][], align: Align[], row: number, col: number): Edit {
  const table = formatTable(rows, align);
  return { text: text.slice(0, t.start) + table + text.slice(t.end), caret: t.start + cellOffset(table, row, col) };
}

/** A new table of two columns and one body row at the caret, on lines of its own with a blank line around it; the caret in its first header cell. */
export function insertTable(text: string, caret: number, columns = 2, bodyRows = 1): Edit {
  const lineStart = text.lastIndexOf('\n', caret - 1) + 1;
  const lineEnd = text.indexOf('\n', caret) < 0 ? text.length : text.indexOf('\n', caret);
  const at = text.slice(lineStart, lineEnd).trim() ? lineEnd : lineStart;
  const head = Array.from({ length: columns }, (_, k) => `Column ${k + 1}`);
  const table = formatTable([head, ...Array.from({ length: bodyRows }, () => head.map(() => ''))], head.map(() => ''));
  const before = text.slice(0, at), after = text.slice(at);
  const lead = before === '' ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const tail = after === '' ? '\n' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const start = before.length + lead.length;
  return { text: before + lead + table + tail + after, caret: start + 2 };
}

/** A body row added below the caret's row (below the header when the caret is in it); the caret in its first cell. */
export function addRow(text: string, t: TableAt): Edit {
  const rows = t.rows.map(r => [...r]);
  const at = t.row + 1;
  rows.splice(at, 0, rows[0].map(() => ''));
  return replace(text, t, rows, t.align, at, 0);
}

/** A column added right of the caret's column; the caret in its header cell. */
export function addColumn(text: string, t: TableAt): Edit {
  const at = t.col + 1;
  const rows = t.rows.map((r, i) => { const c = [...r]; c.splice(at, 0, i === 0 ? `Column ${r.length + 1}` : ''); return c; });
  const align = [...t.align]; align.splice(at, 0, '');
  return replace(text, t, rows, align, 0, at);
}

/** The caret's body row taken out (the header stays); undefined in the header. */
export function removeRow(text: string, t: TableAt): Edit | undefined {
  if (t.row === 0) return undefined;
  const rows = t.rows.filter((_, i) => i !== t.row);
  return replace(text, t, rows, t.align, Math.min(t.row, rows.length - 1), t.col);
}

/** The caret's column taken out; undefined when it is the only one. */
export function removeColumn(text: string, t: TableAt): Edit | undefined {
  if (t.rows[0].length < 2) return undefined;
  const rows = t.rows.map(r => r.filter((_, k) => k !== t.col));
  return replace(text, t, rows, t.align.filter((_, k) => k !== t.col), t.row, Math.min(t.col, rows[0].length - 1));
}
