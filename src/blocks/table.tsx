/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The table pack: a ```csv block (a header row, then rows) or a ```table block of JSON rows drawn as a table, the first
// 500 rows and the count of the rest. At most 10,000 rows; a source that does not read draws as code.
import { createElement } from 'react';
import { parseCsv } from '../files/files';
import { AsCode, BlockError, type BlockProps } from './registry';
import { useReach } from './reach';

export const MAX_ROWS = 10000;
export const SHOWN = 500;

/** The header and rows of a csv or table source; a BlockError says why a source does not read. */
export function parseTable(code: string, lang: string): { header: string[]; rows: string[][]; total: number } {
  if (lang === 'table') {
    let rows: unknown;
    try { rows = JSON.parse(code); } catch (e) { throw new BlockError('the table is not JSON: ' + (e as Error).message); }
    if (!Array.isArray(rows)) throw new BlockError('the table is not a list of rows');
    if (rows.length > MAX_ROWS) throw new BlockError(`the table has ${rows.length} rows; at most ${MAX_ROWS} draw`);
    const header = [...new Set(rows.flatMap(r => (r && typeof r === 'object' ? Object.keys(r as object) : [])))];
    return { header, rows: rows.slice(0, SHOWN).map(r => header.map(h => { const v = (r as Record<string, unknown>)?.[h]; return v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); })), total: rows.length };
  }
  const lines = code.split('\n').filter(l => l.trim()).length;
  if (lines - 1 > MAX_ROWS) throw new BlockError(`the table has ${lines - 1} rows; at most ${MAX_ROWS} draw`);
  const { header, rows } = parseCsv(code, SHOWN);
  if (!header.length) throw new BlockError('the table has no header row');
  return { header, rows, total: Math.max(0, lines - 1) };
}

export function TablePack({ code, lang }: BlockProps) {
  const box = useReach<HTMLDivElement>('The table');
  let t: ReturnType<typeof parseTable>;
  try { t = parseTable(code, lang === 'table' ? 'table' : 'csv'); } catch (e) { return createElement(AsCode, { code, why: 'This table could not be drawn: ' + (e as Error).message }); }
  return createElement('figure', { className: 'as-block as-block-table' },
    createElement('div', { className: 'as-block-scroll', ref: box },
      createElement('table', null,
        createElement('thead', null, createElement('tr', null, ...t.header.map((h, i) => createElement('th', { key: i, scope: 'col' }, h)))),
        createElement('tbody', null, ...t.rows.map((r, i) => createElement('tr', { key: i }, ...r.map((c, j) => createElement('td', { key: j }, c))))))),
    t.total > t.rows.length ? createElement('figcaption', { className: 'bma-muted bma-small' }, `The first ${t.rows.length} of ${t.total.toLocaleString()} rows.`) : null);
}
