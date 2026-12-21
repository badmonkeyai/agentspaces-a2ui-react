/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The flow of agentspaces-work/FlowCanvas (RMX-K-06) as plain functions over {nodes, edges}: read a
// stored value defensively, add, move, connect and remove, each giving a new flow (the stored one is never changed in
// place). An edge joins a node's output port to another node's input port of the same type, or of type any. What the
// canvas stores is plain data (the catalog's FlowGraph): ids, numbers and strings, and a node's data of plain values.

export type Direction = 'in' | 'out';
export interface Port { id: string; label?: string; direction: Direction; type?: string }
export interface FlowField { name: string; label?: string; type?: 'text' | 'number' | 'select' | 'checkbox'; options?: string[] }
export interface NodeType { type: string; label?: string; shape?: 'rounded' | 'rect' | 'ellipse' | 'diamond'; width?: number; height?: number; ports?: Port[]; fields?: FlowField[] }
export type Plain = string | number | boolean;
export interface FlowNode { id: string; type: string; x: number; y: number; w?: number; h?: number; label?: string; data?: Record<string, Plain> }
export interface FlowEdge { id: string; from: string; fromPort?: string; to: string; toPort?: string; label?: string }
export interface Flow { nodes: FlowNode[]; edges: FlowEdge[] }

/** The most nodes and edges a stored flow is read with (the catalog's FlowGraph bounds). */
export const MAX_NODES = 500;
export const MAX_EDGES = 1000;
/** The ports of a node type that declares none: one input and one output of type any. */
export const DEFAULT_PORTS: Port[] = [{ id: 'in', direction: 'in', type: 'any' }, { id: 'out', direction: 'out', type: 'any' }];

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

/** A stored value as a flow: anything else reads as an empty one; a node needs an id and a type, an edge its two ends among the nodes. */
export function readFlow(v: unknown): Flow {
  const o = v && typeof v === 'object' ? v as Record<string, unknown> : {};
  const seen = new Set<string>();
  const nodes: FlowNode[] = [];
  for (const n of Array.isArray(o.nodes) ? o.nodes.slice(0, MAX_NODES) : []) {
    if (!n || typeof n !== 'object') continue;
    const r = n as Record<string, unknown>;
    const id = str(r.id), type = str(r.type);
    if (!id || !type || seen.has(id)) continue;
    seen.add(id);
    const node: FlowNode = { id, type, x: num(r.x), y: num(r.y) };
    if (r.w !== undefined) node.w = Math.max(24, num(r.w, 144));
    if (r.h !== undefined) node.h = Math.max(24, num(r.h, 56));
    if (typeof r.label === 'string') node.label = r.label;
    if (r.data && typeof r.data === 'object' && !Array.isArray(r.data)) {
      const data: Record<string, Plain> = {};
      for (const [k, x] of Object.entries(r.data as Record<string, unknown>)) if (typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean') data[k] = x;
      node.data = data;
    }
    nodes.push(node);
  }
  const edges: FlowEdge[] = [];
  const edgeIds = new Set<string>();
  for (const e of Array.isArray(o.edges) ? o.edges.slice(0, MAX_EDGES) : []) {
    if (!e || typeof e !== 'object') continue;
    const r = e as Record<string, unknown>;
    const id = str(r.id), from = str(r.from), to = str(r.to);
    if (!id || edgeIds.has(id) || !seen.has(from) || !seen.has(to)) continue;
    edgeIds.add(id);
    const edge: FlowEdge = { id, from, to };
    if (typeof r.fromPort === 'string') edge.fromPort = r.fromPort;
    if (typeof r.toPort === 'string') edge.toPort = r.toPort;
    if (typeof r.label === 'string') edge.label = r.label;
    edges.push(edge);
  }
  return { nodes, edges };
}

/** A node type's ports: its own, or an input and an output of type any when it declares none. */
export const portsOf = (t: NodeType | undefined): Port[] => (t && Array.isArray(t.ports) ? t.ports : DEFAULT_PORTS);
/** A port's type, any when it names none. */
export const typeOf = (p: Port | undefined) => p?.type || 'any';
/** A value snapped to the grid when snapping is on. */
export const snapTo = (v: number, grid: number, snap: boolean) => (snap ? Math.round(v / grid) * grid : Math.round(v));
/** A node's size: its own, else its type's, else 144 by 56. */
export const sizeOf = (n: FlowNode, t: NodeType | undefined) => ({ w: n.w ?? t?.width ?? 144, h: n.h ?? t?.height ?? 56 });

/** A fresh id with this prefix, one past the highest number the ids of that prefix carry. */
export function nextId(ids: readonly string[], prefix: string): string {
  let n = 0;
  for (const id of ids) { const m = new RegExp('^' + prefix + '-(\\d+)$').exec(id); if (m) n = Math.max(n, Number(m[1])); }
  return `${prefix}-${n + 1}`;
}

/** A node of this type added at (x, y), snapped, moved on a grid step at a time until no node sits exactly there. */
export function addNode(flow: Flow, t: NodeType, x: number, y: number, grid: number, snap: boolean): { flow: Flow; node: FlowNode } {
  let nx = snapTo(x, grid, snap), ny = snapTo(y, grid, snap);
  for (let i = 0; i < 64 && flow.nodes.some(n => n.x === nx && n.y === ny); i++) { nx += grid; ny += grid; }
  const node: FlowNode = { id: nextId(flow.nodes.map(n => n.id), 'n'), type: t.type, x: nx, y: ny, label: t.label || t.type };
  return { flow: { nodes: [...flow.nodes, node], edges: flow.edges }, node };
}

/** A node moved to (x, y), snapped when snapping is on. */
export function moveNode(flow: Flow, id: string, x: number, y: number, grid: number, snap: boolean): Flow {
  return { nodes: flow.nodes.map(n => (n.id === id ? { ...n, x: snapTo(x, grid, snap), y: snapTo(y, grid, snap) } : n)), edges: flow.edges };
}

/** A node changed by a patch (its label, size or data); the id and type stay. */
export function patchNode(flow: Flow, id: string, patch: Partial<Omit<FlowNode, 'id' | 'type'>>): Flow {
  return { nodes: flow.nodes.map(n => (n.id === id ? { ...n, ...patch } : n)), edges: flow.edges };
}

/** A node and every edge that touches it taken out. */
export function removeNode(flow: Flow, id: string): Flow {
  return { nodes: flow.nodes.filter(n => n.id !== id), edges: flow.edges.filter(e => e.from !== id && e.to !== id) };
}

export function removeEdge(flow: Flow, id: string): Flow {
  return { nodes: flow.nodes, edges: flow.edges.filter(e => e.id !== id) };
}

/**
 * Why an edge from a node's output to another node's input may not be made, or '' when it may: the ports exist and face
 * the right ways, their types match (or one is any), the nodes differ, and no edge joins those two ports already.
 */
export function refusal(flow: Flow, types: ReadonlyMap<string, NodeType>, from: string, fromPort: string, to: string, toPort: string): string {
  const a = flow.nodes.find(n => n.id === from), b = flow.nodes.find(n => n.id === to);
  if (!a || !b) return 'That node is gone.';
  if (a.id === b.id) return 'A node cannot connect to itself.';
  const out = portsOf(types.get(a.type)).find(p => p.id === fromPort && p.direction === 'out');
  const inn = portsOf(types.get(b.type)).find(p => p.id === toPort && p.direction === 'in');
  if (!out) return `${a.label || a.id} has no output ${fromPort}.`;
  if (!inn) return `${b.label || b.id} has no input ${toPort}.`;
  if (typeOf(out) !== 'any' && typeOf(inn) !== 'any' && typeOf(out) !== typeOf(inn)) return `That input takes ${typeOf(inn)}, not ${typeOf(out)}.`;
  if (flow.edges.some(e => e.from === from && (e.fromPort ?? '') === fromPort && e.to === to && (e.toPort ?? '') === toPort)) return 'Those ports are connected already.';
  return '';
}

/** An edge from a node's output to another's input, or the reason it may not be made. */
export function connect(flow: Flow, types: ReadonlyMap<string, NodeType>, from: string, fromPort: string, to: string, toPort: string): { flow: Flow; edge?: FlowEdge; refused?: string } {
  const why = refusal(flow, types, from, fromPort, to, toPort);
  if (why) return { flow, refused: why };
  const edge: FlowEdge = { id: nextId(flow.edges.map(e => e.id), 'e'), from, fromPort, to, toPort };
  return { flow: { nodes: flow.nodes, edges: [...flow.edges, edge] }, edge };
}

/** Where a port sits on its node, in canvas units: the inputs down the left side, the outputs down the right. */
export function portPoint(n: FlowNode, t: NodeType | undefined, portId: string | undefined, direction: Direction): { x: number; y: number } {
  const { w, h } = sizeOf(n, t);
  const side = portsOf(t).filter(p => p.direction === direction);
  const i = Math.max(0, side.findIndex(p => p.id === portId));
  return { x: n.x + (direction === 'out' ? w : 0), y: n.y + (h * (i + 1)) / (side.length + 1) };
}

/** The view that shows every node: a zoom between 0.25 and 1 and the offset that centres them, with a margin. */
export function fit(flow: Flow, types: ReadonlyMap<string, NodeType>, width: number, height: number): { zoom: number; x: number; y: number } {
  if (!flow.nodes.length) return { zoom: 1, x: 0, y: 0 };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of flow.nodes) { const { w, h } = sizeOf(n, types.get(n.type)); x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + w); y1 = Math.max(y1, n.y + h); }
  const m = 32;
  const zoom = Math.max(0.25, Math.min(1, (width - 2 * m) / Math.max(1, x1 - x0), (height - 2 * m) / Math.max(1, y1 - y0)));
  return { zoom, x: (width - (x1 - x0) * zoom) / 2 - x0 * zoom, y: (height - (y1 - y0) * zoom) / 2 - y0 * zoom };
}
