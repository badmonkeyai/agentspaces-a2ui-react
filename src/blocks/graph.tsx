/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The graph pack: ```deps lines ("a -> b", a comma list on either side, an optional ": label") or ```graph JSON
// ({nodes: [{id, label}], edges: [{from, to, label}]}) drawn as a graph of what depends on what, one column per depth,
// and its edges as a list for a screen reader. At most 2,000 nodes; a source that does not read draws as code.
import { createElement } from 'react';
import { AsCode, BlockError, type BlockProps } from './registry';
import { useReach } from './reach';

export interface GNode { id: string; label: string }
export interface GEdge { from: string; to: string; label: string }
export const MAX_NODES = 2000;

/** The nodes and edges of a deps or graph source; a BlockError says why a source does not read. */
export function parseGraph(code: string, lang: string): { nodes: GNode[]; edges: GEdge[] } {
  const nodes = new Map<string, GNode>();
  const edges: GEdge[] = [];
  const node = (id: string, label?: string) => { const k = id.trim(); if (!k) return; if (!nodes.has(k) || label) nodes.set(k, { id: k, label: label ?? nodes.get(k)?.label ?? k }); };
  if (lang === 'graph') {
    let doc: { nodes?: unknown; edges?: unknown };
    try { doc = JSON.parse(code); } catch (e) { throw new BlockError('the graph is not JSON: ' + (e as Error).message); }
    for (const n of Array.isArray(doc.nodes) ? doc.nodes : []) { const r = n as { id?: unknown; label?: unknown }; if (r?.id !== undefined) node(String(r.id), r.label === undefined ? undefined : String(r.label)); }
    for (const e of Array.isArray(doc.edges) ? doc.edges : []) {
      const r = e as { from?: unknown; to?: unknown; label?: unknown };
      if (r?.from === undefined || r?.to === undefined) continue;
      node(String(r.from)); node(String(r.to));
      edges.push({ from: String(r.from).trim(), to: String(r.to).trim(), label: r.label === undefined ? '' : String(r.label) });
    }
  } else {
    for (const raw of code.split('\n')) {
      const line = raw.replace(/#.*$/, '').trim();
      if (!line) continue;
      const m = /^(.+?)\s*-+>\s*(.+?)(?:\s*:\s*(.+))?$/.exec(line);
      if (!m) { node(line); continue; }
      const froms = m[1].split(',').map(s => s.trim()).filter(Boolean);
      const tos = m[2].split(',').map(s => s.trim()).filter(Boolean);
      for (const f of froms) for (const t of tos) { node(f); node(t); edges.push({ from: f, to: t, label: m[3]?.trim() ?? '' }); }
    }
  }
  if (!nodes.size) throw new BlockError('the graph names no node');
  if (nodes.size > MAX_NODES) throw new BlockError(`the graph has ${nodes.size} nodes; at most ${MAX_NODES} draw`);
  return { nodes: [...nodes.values()], edges };
}

/** Each node's column: one past the deepest node that points to it; a cycle reads as column 0. */
export function columns(nodes: readonly GNode[], edges: readonly GEdge[]): Map<string, number> {
  const into = new Map<string, string[]>();
  for (const e of edges) into.set(e.to, [...(into.get(e.to) ?? []), e.from]);
  const out = new Map<string, number>(); const seen = new Set<string>();
  const col = (id: string): number => {
    if (out.has(id)) return out.get(id)!;
    if (seen.has(id)) return 0;
    seen.add(id);
    const from = into.get(id) ?? [];
    const c = from.length ? 1 + Math.max(...from.map(col)) : 0;
    out.set(id, c); return c;
  };
  for (const n of nodes) col(n.id);
  return out;
}

const W = 140, H = 32, GX = 48, GY = 14;

export function GraphPack({ code, lang }: BlockProps) {
  const box = useReach<HTMLDivElement>('The graph');
  let g: { nodes: GNode[]; edges: GEdge[] };
  try { g = parseGraph(code, lang === 'graph' ? 'graph' : 'deps'); } catch (e) { return createElement(AsCode, { code, why: 'This graph could not be drawn: ' + (e as Error).message }); }
  const cols = columns(g.nodes, g.edges);
  const byCol = new Map<number, GNode[]>();
  for (const n of g.nodes) { const c = cols.get(n.id) ?? 0; byCol.set(c, [...(byCol.get(c) ?? []), n]); }
  const pos = new Map<string, { x: number; y: number }>();
  for (const [c, ns] of byCol) ns.forEach((n, i) => pos.set(n.id, { x: c * (W + GX), y: i * (H + GY) }));
  const width = (Math.max(0, ...byCol.keys()) + 1) * (W + GX) - GX + 4;
  const height = Math.max(1, ...[...byCol.values()].map(v => v.length)) * (H + GY) - GY + 4;
  return createElement('figure', { className: 'as-block as-block-graph' },
    createElement('div', { className: 'as-block-scroll', ref: box },
      createElement('svg', { viewBox: `-2 -2 ${width} ${height}`, width, height, role: 'img', 'aria-label': `A graph of ${g.nodes.length} nodes and ${g.edges.length} edges; the edges follow as a list` },
        createElement('defs', null, createElement('marker', { id: 'as-arrow', viewBox: '0 0 8 8', refX: 8, refY: 4, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' },
          createElement('path', { d: 'M0,0 L8,4 L0,8 z', className: 'as-block-arrow' }))),
        ...g.edges.filter(e => pos.has(e.from) && pos.has(e.to)).map((e, i) => {
          const a = pos.get(e.from)!; const b = pos.get(e.to)!;
          return createElement('path', { key: 'e' + i, className: 'as-block-edge', markerEnd: 'url(#as-arrow)',
            d: `M${a.x + W},${a.y + H / 2} C${a.x + W + GX / 2},${a.y + H / 2} ${b.x - GX / 2},${b.y + H / 2} ${b.x},${b.y + H / 2}` });
        }),
        ...g.nodes.map(n => { const p = pos.get(n.id)!; return createElement('g', { key: 'n' + n.id, className: 'as-block-node', transform: `translate(${p.x},${p.y})` },
          createElement('rect', { width: W, height: H, rx: 6 }), createElement('text', { x: 8, y: 20 }, n.label.length > 19 ? n.label.slice(0, 18) + '…' : n.label)); }))),
    createElement('details', { className: 'as-block-source' }, createElement('summary', null, `The ${g.edges.length} edges`),
      createElement('ul', null, ...g.edges.map((e, i) => createElement('li', { key: i }, `${e.from} → ${e.to}${e.label ? ': ' + e.label : ''}`)))));
}
