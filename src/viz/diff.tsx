/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The body of agentspaces-viz/DiffViewer, a chunk loaded the first time one draws: two texts, or two JSON documents (keys sorted, pretty-printed), compared line by line,
// unified or side by side. A changed line is marked by its sign (+ or -) and a word for a screen reader as well as its
// colour, never colour alone. Past MAX_LINES a side, the rest is summarized rather than compared.
import { useMemo } from 'react';
import type { Ctx } from '../renderer/implementation';
import type { DiffViewerProps } from '../generated/props';
import { useText } from '../components/viz/Badge';

export const MAX_LINES = 1500;
export type DiffLine = { kind: 'same' | 'add' | 'del'; text: string; a?: number; b?: number };

const sorted = (v: unknown): unknown => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v as object).sort().map(k => [k, sorted((v as Record<string, unknown>)[k])])) : v);
/** A JSON document as lines a diff reads: keys sorted, two spaces; a text that is not JSON as it is. */
export function jsonLines(text: string): string {
  try { return JSON.stringify(sorted(JSON.parse(text)), null, 2); } catch { return text; }
}

/** The line diff of two texts (the longest common subsequence), each line once, in order. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.split('\n').slice(0, MAX_LINES), b = after.split('\n').slice(0, MAX_LINES);
  const n = a.length, m = b.length;
  const lcs = new Uint16Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) lcs[i * (m + 1) + j] = a[i] === b[j] ? lcs[(i + 1) * (m + 1) + j + 1] + 1 : Math.max(lcs[(i + 1) * (m + 1) + j], lcs[i * (m + 1) + j + 1]);
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push({ kind: 'same', text: a[i], a: i + 1, b: j + 1 }); i++; j++; }
    else if (lcs[(i + 1) * (m + 1) + j] >= lcs[i * (m + 1) + j + 1]) { out.push({ kind: 'del', text: a[i], a: i + 1 }); i++; }
    else { out.push({ kind: 'add', text: b[j], b: j + 1 }); j++; }
  }
  while (i < n) { out.push({ kind: 'del', text: a[i], a: i + 1 }); i++; }
  while (j < m) { out.push({ kind: 'add', text: b[j], b: j + 1 }); j++; }
  return out;
}

const SIGN = { same: ' ', add: '+', del: '-' } as const;
const WORD = { same: '', add: 'added', del: 'removed' } as const;

export default function DiffBody({ props, ctx }: { props: DiffViewerProps; ctx: Ctx }) {
  const before = useText(ctx, props.before), after = useText(ctx, props.after);
  const json = props.format === 'json';
  const lines = useMemo(() => diffLines(json ? jsonLines(before) : before, json ? jsonLines(after) : after), [before, after, json]);
  const added = lines.filter(l => l.kind === 'add').length, removed = lines.filter(l => l.kind === 'del').length;
  const cut = before.split('\n').length > MAX_LINES || after.split('\n').length > MAX_LINES;
  const cell = (l: DiffLine | undefined, side?: 'a' | 'b') => (l ? <td className={'as-diff-' + l.kind}><span aria-hidden="true">{SIGN[l.kind]} </span>
    {WORD[l.kind] ? <span className="as-visually-hidden">{WORD[l.kind]}: </span> : null}{l.text}{side ? null : null}</td> : <td className="as-diff-none" />);
  let body;
  if (props.mode === 'split') {
    const rows: Array<[DiffLine | undefined, DiffLine | undefined]> = [];
    for (let k = 0; k < lines.length; k++) {
      const l = lines[k];
      if (l.kind === 'same') rows.push([l, l]);
      else if (l.kind === 'del' && lines[k + 1]?.kind === 'add') { rows.push([l, lines[k + 1]]); k++; }
      else rows.push(l.kind === 'del' ? [l, undefined] : [undefined, l]);
    }
    body = <table className="as-diff-table"><thead><tr><th scope="col">Before</th><th scope="col">After</th></tr></thead>
      <tbody>{rows.map((r, k) => <tr key={k}>{cell(r[0], 'a')}{cell(r[1], 'b')}</tr>)}</tbody></table>;
  } else {
    body = <table className="as-diff-table"><thead><tr><th scope="col">Line</th><th scope="col">Change</th></tr></thead>
      <tbody>{lines.map((l, k) => <tr key={k}><td className="as-diff-num">{l.b ?? l.a}</td>{cell(l)}</tr>)}</tbody></table>;
  }
  return (
    <div className="as-diff">
      <div className="as-diff-head">{props.title ? <span className="bma-title">{props.title}</span> : null}
        <span className="bma-muted bma-small">{added} added, {removed} removed{cut ? `; only the first ${MAX_LINES} lines compared` : ''}</span></div>
      <div className="as-diff-scroll" tabIndex={0} role="region" aria-label={(props.title || 'Changes') + ', compared'}>{body}</div>
    </div>
  );
}
