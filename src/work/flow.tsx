/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The body of agentspaces-work/FlowCanvas (RMX-K-06), a chunk of its own loaded the first time a canvas
// draws: plain React over SVG, no diagram library. A palette (a toolbar: one Tab stop, the arrow keys between its buttons)
// adds a node of a type at the middle of the view, snapped to the grid. Each node is a button: a press selects it, the
// arrow keys nudge it a grid step (with Shift, four), N and Shift+N (or Home and End) step to the next, previous, first
// and last node, Delete takes it out; a pointer drags it, snapped. The edges join an output port (right) to an input
// port (left) of the same type or any: a pointer presses an output and lets go (or presses again) on an input, and the
// inspector's Connect does the same from the keyboard. The inspector edits the selected node (its label, position, size
// and its type's fields) or the selected edge (its label), lists the node's connections, and removes either. Zoom and pan:
// the tools (zoom out, zoom in, fit, and the four pan steps), Ctrl or Cmd and the wheel, a drag on the empty canvas, and
// on the focused canvas the arrow keys pan, + and - zoom, 0 fits. Every change writes {nodes, edges} at the value, and
// runs changeAction with them. Drag is never the only way; a read-only canvas shows the same and changes nothing.
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useData, type Ctx } from '../renderer/implementation';
import { useLook } from '../look/provider';
import { useWidth } from '../frame/size';
import type { FlowCanvasProps } from '../generated/props';
import { addNode, connect, fit, moveNode, patchNode, portPoint, portsOf, readFlow, refusal, removeEdge, removeNode, sizeOf, snapTo, typeOf,
  type Flow, type FlowNode, type NodeType, type Plain } from './graph';

type View = { zoom: number; x: number; y: number };
type Pick = { kind: 'node' | 'edge'; id: string } | undefined;
const ZOOMS = { min: 0.25, max: 4, step: 1.25 };
const PAN = 48;
const clamp = (z: number) => Math.max(ZOOMS.min, Math.min(ZOOMS.max, z));
const nameOf = (n: FlowNode, t?: NodeType) => n.label || t?.label || n.type;

/** A number the inspector edits: a draft while a person types, written when they leave the field or press Enter. */
function NumberField({ label, value, step = 1, min, readOnly, onCommit }: { label: string; value: number | undefined; step?: number; min?: number; readOnly: boolean; onCommit(v: number): void }) {
  const shown = value === undefined ? '' : String(Math.round(value * 100) / 100);
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const commit = () => {
    if (draft === undefined) return;
    const v = Number(draft);
    if (draft.trim() !== '' && Number.isFinite(v)) onCommit(min !== undefined ? Math.max(min, v) : v);
    setDraft(undefined);
  };
  return (
    <label className="as-flow-field">{label} <input type="number" value={draft ?? shown} step={step} min={min} readOnly={readOnly}
      onChange={e => setDraft(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }} /></label>
  );
}

export default function FlowBody({ props, ctx }: { props: FlowCanvasProps; ctx: Ctx }) {
  const uid = useId();
  const { tokens } = useLook();
  const stored = useData<unknown>(ctx, props.value);
  const flow = useMemo(() => readFlow(stored), [stored]);
  const palette = useMemo(() => (Array.isArray(props.palette) ? props.palette as unknown as NodeType[] : []).filter(t => t && typeof t.type === 'string' && t.type), [props.palette]);
  const types = useMemo(() => new Map(palette.map(t => [t.type, t])), [palette]);
  const grid = typeof props.grid === 'number' && props.grid >= 4 ? props.grid : 16;
  const snap = props.snap !== false;
  const height = typeof props.height === 'number' ? Math.max(200, Math.min(1200, props.height)) : 420;
  const maxNodes = typeof props.maxNodes === 'number' && props.maxNodes > 0 ? Math.min(500, props.maxNodes) : 200;
  const readOnly = props.readOnly === true;
  const title = props.title || 'Flow';
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  const measured = useWidth(viewport);
  const width = measured > 0 ? measured : 800;
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const [pick, setPick] = useState<Pick>(undefined);
  const [said, setSaid] = useState('');
  // a node being dragged: its id and where it is now (committed when the pointer lets go)
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | undefined>(undefined);
  // an output port pressed, waiting for an input: the node, the port, and the pointer's place on the canvas
  const [pending, setPending] = useState<{ node: string; port: string; x?: number; y?: number } | undefined>(undefined);
  const gesture = useRef<{ kind: 'node' | 'pan'; id?: string; sx: number; sy: number; ox: number; oy: number; moved: boolean } | undefined>(undefined);
  const buttons = useRef(new Map<string, HTMLButtonElement | null>());
  const tools = useRef<Array<HTMLButtonElement | null>>([]);
  const [toolFocus, setToolFocus] = useState(0);
  const [connectFrom, setConnectFrom] = useState('');
  const [connectTo, setConnectTo] = useState('');

  const hue = (type: string) => { const i = palette.findIndex(t => t.type === type); return i >= 0 ? tokens.color.categorical[i % tokens.color.categorical.length] : 'var(--bma-color-line-strong, var(--bma-color-line))'; };
  const shown = (n: FlowNode) => (drag && drag.id === n.id ? { ...n, x: drag.x, y: drag.y } : n);
  const nodes = flow.nodes.map(shown);
  const selected = pick?.kind === 'node' ? nodes.find(n => n.id === pick.id) : undefined;
  const selectedEdge = pick?.kind === 'edge' ? flow.edges.find(e => e.id === pick.id) : undefined;
  const focusId = selected?.id ?? nodes[0]?.id;

  /** Writes the flow at the value and runs changeAction with it. */
  const write = (next: Flow) => {
    if (readOnly) return;
    ctx.set(props.value, next);
    if (props.changeAction) void ctx.act(props.changeAction, { nodes: next.nodes, edges: next.edges });
  };
  const focusNode = (id: string) => setTimeout(() => buttons.current.get(id)?.focus(), 0);
  /** Brings a node into view when it sits outside it (a keyboard move or a step to it), so focus never leaves the view. */
  const reveal = (n: FlowNode) => {
    const { w, h } = sizeOf(n, types.get(n.type));
    setView(v => {
      const left = n.x * v.zoom + v.x, top = n.y * v.zoom + v.y, right = left + w * v.zoom, bottom = top + h * v.zoom;
      const dx = left < 8 ? 8 - left : right > width - 8 ? width - 8 - right : 0;
      const dy = top < 8 ? 8 - top : bottom > height - 8 ? height - 8 - bottom : 0;
      return dx || dy ? { ...v, x: v.x + dx, y: v.y + dy } : v;
    });
  };
  const select = (id: string) => { setPick({ kind: 'node', id }); setConnectFrom(''); setConnectTo(''); };

  const add = (t: NodeType) => {
    if (readOnly) return;
    if (flow.nodes.length >= maxNodes) { setSaid(`The canvas holds at most ${maxNodes} nodes.`); return; }
    const { w, h } = { w: t.width ?? 144, h: t.height ?? 56 };
    const { flow: next, node } = addNode(flow, t, (width / 2 - view.x) / view.zoom - w / 2, (height / 2 - view.y) / view.zoom - h / 2, grid, snap);
    write(next);
    select(node.id);
    setSaid(`Added ${nameOf(node, t)} at ${node.x}, ${node.y}.`);
    focusNode(node.id);
  };
  const nudge = (n: FlowNode, dx: number, dy: number) => {
    const next = moveNode(flow, n.id, n.x + dx, n.y + dy, grid, snap);
    write(next);
    const moved = next.nodes.find(x => x.id === n.id)!;
    reveal(moved);
    setSaid(`${nameOf(moved, types.get(moved.type))} at ${moved.x}, ${moved.y}.`);
  };
  const remove = (n: FlowNode) => {
    const i = flow.nodes.findIndex(x => x.id === n.id);
    const next = removeNode(flow, n.id);
    write(next);
    setPick(undefined);
    setSaid(`Removed ${nameOf(n, types.get(n.type))}${flow.edges.length - next.edges.length ? ` and its ${flow.edges.length - next.edges.length} connection${flow.edges.length - next.edges.length > 1 ? 's' : ''}` : ''}.`);
    const after = next.nodes[Math.min(i, next.nodes.length - 1)];
    if (after) { select(after.id); focusNode(after.id); } else setTimeout(() => viewport?.focus(), 0);
  };
  const join = (from: string, fromPort: string, to: string, toPort: string) => {
    const r = connect(flow, types, from, fromPort, to, toPort);
    if (r.refused) { setSaid(r.refused); return false; }
    write(r.flow);
    const a = flow.nodes.find(n => n.id === from)!, b = flow.nodes.find(n => n.id === to)!;
    setSaid(`Connected ${nameOf(a, types.get(a.type))} to ${nameOf(b, types.get(b.type))}.`);
    return true;
  };

  const onNodeKey = (e: KeyboardEvent, n: FlowNode) => {
    const at = nodes.findIndex(x => x.id === n.id);
    const step = e.shiftKey ? grid * 4 : grid;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const go = (i: number) => { const to = nodes[(i + nodes.length) % nodes.length]; if (to) { select(to.id); reveal(to); focusNode(to.id); } };
    if (arrows[e.key]) { e.preventDefault(); e.stopPropagation(); if (!readOnly) nudge(n, ...arrows[e.key]); }
    else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); e.stopPropagation(); go(at + (e.shiftKey ? -1 : 1)); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); e.stopPropagation(); go(e.key === 'Home' ? 0 : nodes.length - 1); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && !readOnly) { e.preventDefault(); e.stopPropagation(); remove(n); }
    else if (e.key === 'Escape') { e.stopPropagation(); setPick(undefined); setPending(undefined); }
  };
  const zoomBy = (f: number, cx = width / 2, cy = height / 2) => setView(v => { const z = clamp(v.zoom * f); return { zoom: z, x: cx - ((cx - v.x) * z) / v.zoom, y: cy - ((cy - v.y) * z) / v.zoom }; });
  const fitAll = () => setView(fit(flow, types, width, height));
  const panBy = (dx: number, dy: number) => setView(v => ({ ...v, x: v.x + dx, y: v.y + dy }));
  const onCanvasKey = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    const pans: Record<string, [number, number]> = { ArrowLeft: [PAN, 0], ArrowRight: [-PAN, 0], ArrowUp: [0, PAN], ArrowDown: [0, -PAN] };
    if (pans[e.key]) { e.preventDefault(); panBy(...pans[e.key]); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomBy(ZOOMS.step); }
    else if (e.key === '-') { e.preventDefault(); zoomBy(1 / ZOOMS.step); }
    else if (e.key === '0') { e.preventDefault(); fitAll(); }
    else if (e.key === 'Escape') { setPending(undefined); setPick(undefined); }
  };
  // Ctrl or Cmd and the wheel zooms about the pointer; a plain wheel scrolls the page as ever
  useEffect(() => {
    if (!viewport) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = viewport.getBoundingClientRect();
      zoomBy(e.deltaY < 0 ? ZOOMS.step : 1 / ZOOMS.step, e.clientX - r.left, e.clientY - r.top);
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // the pointer: a drag on a node moves it (snapped, committed on release); a drag on the empty canvas pans
  const capture = (e: ReactPointerEvent) => { try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* a synthetic pointer */ } };
  const onNodeDown = (e: ReactPointerEvent, n: FlowNode) => {
    if (readOnly || e.button > 0) return;
    e.stopPropagation();
    gesture.current = { kind: 'node', id: n.id, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y, moved: false };
    capture(e);
  };
  const onCanvasDown = (e: ReactPointerEvent) => {
    if (e.button > 0) return;
    gesture.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y, moved: false };
    capture(e);
  };
  const toCanvas = (e: { clientX: number; clientY: number }) => { const r = viewport?.getBoundingClientRect(); return { x: (e.clientX - (r?.left ?? 0) - view.x) / view.zoom, y: (e.clientY - (r?.top ?? 0) - view.y) / view.zoom }; };
  const onMove = (e: ReactPointerEvent) => {
    if (pending) { const p = toCanvas(e); setPending(q => (q ? { ...q, x: p.x, y: p.y } : q)); }
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
    if (Math.abs(dx) + Math.abs(dy) > 3) g.moved = true;
    if (!g.moved) return;
    if (g.kind === 'pan') setView(v => ({ ...v, x: g.ox + dx, y: g.oy + dy }));
    else setDrag({ id: g.id!, x: snapTo(g.ox + dx / view.zoom, grid, snap), y: snapTo(g.oy + dy / view.zoom, grid, snap) });
  };
  const onUp = () => {
    const g = gesture.current;
    gesture.current = undefined;
    if (g?.kind === 'node' && g.moved && drag) {
      const n = flow.nodes.find(x => x.id === g.id);
      if (n) { write(moveNode(flow, n.id, drag.x, drag.y, grid, snap)); select(n.id); setSaid(`${nameOf(n, types.get(n.type))} at ${drag.x}, ${drag.y}.`); }
    }
    setDrag(undefined);
  };
  const onPortDown = (e: ReactPointerEvent, n: FlowNode, port: string) => { if (readOnly) return; e.stopPropagation(); setPending({ node: n.id, port }); setSaid(`Choose an input to connect ${nameOf(n, types.get(n.type))} to.`); };
  const onPortUp = (e: ReactPointerEvent, n: FlowNode, port: string) => {
    if (!pending) return;
    e.stopPropagation();
    join(pending.node, pending.port, n.id, port);
    setPending(undefined);
  };
  const onCanvasUp = () => { onUp(); if (pending && pending.x !== undefined) setPending(undefined); };

  const onToolKey = (e: KeyboardEvent, i: number, count: number) => {
    const to = e.key === 'ArrowRight' ? (i + 1) % count : e.key === 'ArrowLeft' ? (i - 1 + count) % count : e.key === 'Home' ? 0 : e.key === 'End' ? count - 1 : -1;
    if (to >= 0) { e.preventDefault(); setToolFocus(to); tools.current[to]?.focus(); }
  };

  // the edges as SVG paths from an output's point to an input's, a curve that leaves and arrives level
  const byId = new Map(nodes.map(n => [n.id, n]));
  const edgePaths = flow.edges.map(e => {
    const a = byId.get(e.from), b = byId.get(e.to);
    if (!a || !b) return null;
    const p = portPoint(a, types.get(a.type), e.fromPort, 'out'), q = portPoint(b, types.get(b.type), e.toPort, 'in');
    const c = Math.max(24, Math.abs(q.x - p.x) / 2);
    return { e, d: `M${p.x},${p.y} C${p.x + c},${p.y} ${q.x - c},${q.y} ${q.x},${q.y}`, mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2 };
  }).filter(Boolean) as { e: Flow['edges'][number]; d: string; mx: number; my: number }[];
  const pendingFrom = pending && byId.get(pending.node);
  const pendingPoint = pendingFrom ? portPoint(pendingFrom, types.get(pendingFrom.type), pending!.port, 'out') : undefined;

  const toolList: { label: string; key: string; run(): void }[] = [
    { label: 'Zoom out', key: '−', run: () => zoomBy(1 / ZOOMS.step) }, { label: 'Zoom in', key: '+', run: () => zoomBy(ZOOMS.step) },
    { label: 'Fit the flow in view', key: '⤢', run: fitAll },
    { label: 'Pan left', key: '←', run: () => panBy(PAN, 0) }, { label: 'Pan right', key: '→', run: () => panBy(-PAN, 0) },
    { label: 'Pan up', key: '↑', run: () => panBy(0, PAN) }, { label: 'Pan down', key: '↓', run: () => panBy(0, -PAN) },
  ];
  const paletteOffset = readOnly ? 0 : palette.length;
  const toolCount = paletteOffset + toolList.length;
  const hintId = uid + '-hint';
  const arrowId = 'as-flow-arrow-' + uid.replace(/[^A-Za-z0-9_-]/g, '');
  const countText = `${flow.nodes.length} node${flow.nodes.length === 1 ? '' : 's'}, ${flow.edges.length} connection${flow.edges.length === 1 ? '' : 's'}`;

  // the inspector's connect: the selected node's outputs, and the inputs of other nodes that take their type
  const outputs = selected ? portsOf(types.get(selected.type)).filter(p => p.direction === 'out') : [];
  const fromPort = connectFrom || outputs[0]?.id || '';
  const targets = selected && fromPort ? flow.nodes.filter(n => n.id !== selected.id).flatMap(n => portsOf(types.get(n.type)).filter(p => p.direction === 'in')
    .filter(p => !refusal(flow, types, selected.id, fromPort, n.id, p.id)).map(p => ({ value: n.id + '\u0000' + p.id, label: `${nameOf(n, types.get(n.type))}: ${p.label || p.id} (${typeOf(p)})` }))) : [];
  const target = connectTo && targets.some(t => t.value === connectTo) ? connectTo : targets[0]?.value ?? '';
  const nodeEdges = selected ? flow.edges.filter(e => e.from === selected.id || e.to === selected.id) : [];
  const setData = (n: FlowNode, name: string, v: Plain) => write(patchNode(flow, n.id, { data: { ...(n.data ?? {}), [name]: v } }));

  return (
    <div className="as-flow" data-read-only={readOnly || undefined}>
      <div className="as-flow-head">
        {props.title ? <h3 className="as-flow-title" id={uid + '-title'}>{props.title}</h3> : null}
        <span className="as-flow-count bma-small bma-muted">{countText}</span>
      </div>
      <div role="toolbar" aria-label={`${title} tools`} className="as-flow-tools">
        {readOnly ? null : palette.map((t, i) => (
          <button key={'add:' + t.type} ref={b => { tools.current[i] = b; }} type="button" className="bma-btn as-flow-add" tabIndex={i === toolFocus ? 0 : -1}
            onClick={() => add(t)} onKeyDown={e => onToolKey(e, i, toolCount)}>
            <span className="as-flow-swatch" aria-hidden="true" style={{ background: hue(t.type) }} />Add {t.label || t.type}
          </button>
        ))}
        {toolList.map((t, k) => {
          const i = paletteOffset + k;
          return <button key={t.label} ref={b => { tools.current[i] = b; }} type="button" className="bma-btn as-flow-tool" tabIndex={i === toolFocus ? 0 : -1} title={t.label}
            onClick={t.run} onKeyDown={e => onToolKey(e, i, toolCount)}><span aria-hidden="true">{t.key}</span><span className="as-visually-hidden">{t.label}</span></button>;
        })}
        <span className="as-flow-zoom bma-small bma-muted" aria-hidden="true">{Math.round(view.zoom * 100)}%</span>
      </div>
      <div className="as-flow-main">
        <div ref={setViewport} className="as-flow-viewport" role="region" tabIndex={0} aria-label={`${title}, canvas`} aria-describedby={uid + '-canvas-hint'}
          style={{ height, backgroundSize: `${grid * view.zoom}px ${grid * view.zoom}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
          onKeyDown={onCanvasKey} onPointerDown={onCanvasDown} onPointerMove={onMove} onPointerUp={onCanvasUp} onPointerCancel={onUp}>
          <div className="as-flow-stage" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
            <svg className="as-flow-edges" aria-hidden="true" width="1" height="1" overflow="visible">
              <defs><marker id={arrowId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="currentColor" /></marker></defs>
              {edgePaths.map(({ e, d, mx, my }) => (
                <g key={e.id} className={'as-flow-edge' + (selectedEdge?.id === e.id ? ' picked' : '')} data-edge={e.id}>
                  <path d={d} className="as-flow-edge-hit" onPointerDown={ev => { ev.stopPropagation(); setPick({ kind: 'edge', id: e.id }); }} />
                  <path d={d} className="as-flow-edge-line" markerEnd={`url(#${arrowId})`} />
                  {e.label ? <text x={mx} y={my - 6} className="as-flow-edge-label" textAnchor="middle">{e.label}</text> : null}
                </g>
              ))}
              {pendingPoint && pending?.x !== undefined ? <path className="as-flow-edge-line pending" d={`M${pendingPoint.x},${pendingPoint.y} L${pending.x},${pending.y}`} /> : null}
            </svg>
            {nodes.map(n => {
              const t = types.get(n.type);
              const { w, h } = sizeOf(n, t);
              const ports = portsOf(t);
              const side = (dir: 'in' | 'out') => ports.filter(p => p.direction === dir);
              const ins = side('in'), outs = side('out');
              const links = flow.edges.filter(e => e.from === n.id || e.to === n.id).length;
              return (
                <div key={n.id} className={'as-flow-node shape-' + (t?.shape ?? 'rounded') + (selected?.id === n.id ? ' picked' : '') + (drag?.id === n.id ? ' dragging' : '')} data-node={n.id}
                  style={{ left: n.x, top: n.y, width: w, height: h, ['--as-flow-hue' as string]: hue(n.type) }}>
                  <button ref={b => { buttons.current.set(n.id, b); }} type="button" className="as-flow-node-body" tabIndex={n.id === focusId ? 0 : -1} aria-pressed={selected?.id === n.id}
                    aria-describedby={hintId} onClick={() => { if (!drag) select(n.id); }} onFocus={() => { if (pick?.id !== n.id) select(n.id); }} onKeyDown={e => onNodeKey(e, n)} onPointerDown={e => onNodeDown(e, n)}>
                    <span className="as-flow-node-label">{nameOf(n, t)}</span>
                    <span className="as-flow-node-type">{t?.label || n.type}{links ? `, ${links} connection${links > 1 ? 's' : ''}` : ''}</span>
                  </button>
                  {[...ins.map((p, i) => ({ p, i, n: ins.length })), ...outs.map((p, i) => ({ p, i, n: outs.length }))].map(({ p, i, n: count }) => (
                    <span key={p.direction + ':' + p.id} className={'as-flow-port ' + p.direction + (pending && p.direction === 'in' ? ' open' : '') + (pending?.node === n.id && pending.port === p.id ? ' active' : '')}
                      aria-hidden="true" data-port={p.id} title={`${p.label || p.id} (${typeOf(p)})`} style={{ top: `${((i + 1) * 100) / (count + 1)}%` }}
                      onPointerDown={e => { if (p.direction === 'out') onPortDown(e, n, p.id); else e.stopPropagation(); }}
                      onPointerUp={e => { if (p.direction === 'in') onPortUp(e, n, p.id); }} />
                  ))}
                </div>
              );
            })}
          </div>
          {!flow.nodes.length ? <p className="as-flow-empty bma-muted">{readOnly ? 'No node yet.' : 'No node yet: add one from the tools above.'}</p> : null}
        </div>
        <section className="as-flow-inspector" aria-label={`${title}, inspector`}>
          {selected ? (() => {
            const t = types.get(selected.type);
            const { w, h } = sizeOf(selected, t);
            return (
              <>
                <h4 className="as-flow-inspector-head">{nameOf(selected, t)}</h4>
                <p className="bma-small bma-muted">{t?.label || selected.type}</p>
                <label className="as-flow-field">Label <input type="text" value={selected.label ?? ''} readOnly={readOnly} maxLength={200}
                  onChange={e => write(patchNode(flow, selected.id, { label: e.target.value }))} /></label>
                <div className="as-flow-pair">
                  {/* a position typed is the position kept: the grid snaps drags and additions, not what a person writes */}
                  <NumberField key={selected.id + ':x'} label="X" value={selected.x} step={grid} readOnly={readOnly} onCommit={v => write(moveNode(flow, selected.id, v, selected.y, grid, false))} />
                  <NumberField key={selected.id + ':y'} label="Y" value={selected.y} step={grid} readOnly={readOnly} onCommit={v => write(moveNode(flow, selected.id, selected.x, v, grid, false))} />
                </div>
                <div className="as-flow-pair">
                  <NumberField key={selected.id + ':w'} label="Width" value={w} min={24} readOnly={readOnly} onCommit={v => write(patchNode(flow, selected.id, { w: v }))} />
                  <NumberField key={selected.id + ':h'} label="Height" value={h} min={24} readOnly={readOnly} onCommit={v => write(patchNode(flow, selected.id, { h: v }))} />
                </div>
                {(t?.fields ?? []).map(f => {
                  const v = selected.data?.[f.name];
                  const label = f.label || f.name;
                  if (f.type === 'checkbox') return <label key={f.name} className="as-flow-field as-flow-check"><input type="checkbox" checked={v === true} disabled={readOnly} onChange={e => setData(selected, f.name, e.target.checked)} /> {label}</label>;
                  if (f.type === 'select') return <label key={f.name} className="as-flow-field">{label} <select value={v === undefined ? '' : String(v)} disabled={readOnly} onChange={e => setData(selected, f.name, e.target.value)}>
                    <option value="">—</option>{(f.options ?? []).map(o => <option key={o} value={o}>{o}</option>)}</select></label>;
                  if (f.type === 'number') return <NumberField key={selected.id + ':' + f.name} label={label} value={typeof v === 'number' ? v : undefined} readOnly={readOnly} onCommit={x => setData(selected, f.name, x)} />;
                  return <label key={f.name} className="as-flow-field">{label} <input type="text" value={v === undefined ? '' : String(v)} readOnly={readOnly} maxLength={500} onChange={e => setData(selected, f.name, e.target.value)} /></label>;
                })}
                {!readOnly && outputs.length ? (
                  <fieldset className="as-flow-connect">
                    <legend>Connect</legend>
                    {outputs.length > 1 ? <label className="as-flow-field">From <select value={fromPort} onChange={e => { setConnectFrom(e.target.value); setConnectTo(''); }}>
                      {outputs.map(p => <option key={p.id} value={p.id}>{`${p.label || p.id} (${typeOf(p)})`}</option>)}</select></label> : null}
                    {targets.length ? <>
                      <label className="as-flow-field">To <select value={target} onChange={e => setConnectTo(e.target.value)}>
                        {targets.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}</select></label>
                      <button type="button" className="bma-btn" onClick={() => { const [to, port] = target.split('\u0000'); if (join(selected.id, fromPort, to, port)) setConnectTo(''); }}>Connect</button>
                    </> : <p className="bma-small bma-muted">No other node has an input that takes this output.</p>}
                  </fieldset>
                ) : null}
                {nodeEdges.length ? (
                  <ul className="as-flow-links" aria-label="Connections">
                    {nodeEdges.map(e => {
                      const other = byId.get(e.from === selected.id ? e.to : e.from);
                      const words = `${e.from === selected.id ? 'To' : 'From'} ${other ? nameOf(other, types.get(other.type)) : '?'}${e.label ? ` (${e.label})` : ''}`;
                      return <li key={e.id}><span>{words}</span>{readOnly ? null : <button type="button" className="bma-btn" onClick={() => { write(removeEdge(flow, e.id)); setSaid(`Removed the connection: ${words}.`); }}>Remove<span className="as-visually-hidden"> the connection {words}</span></button>}</li>;
                    })}
                  </ul>
                ) : null}
                {readOnly ? null : <button type="button" className="bma-btn as-flow-remove" onClick={() => remove(selected)}>Remove {nameOf(selected, t)}</button>}
              </>
            );
          })() : selectedEdge ? (() => {
            const a = byId.get(selectedEdge.from), b = byId.get(selectedEdge.to);
            const words = `${a ? nameOf(a, types.get(a.type)) : '?'} to ${b ? nameOf(b, types.get(b.type)) : '?'}`;
            return (
              <>
                <h4 className="as-flow-inspector-head">Connection</h4>
                <p className="bma-small">{words}</p>
                <label className="as-flow-field">Label <input type="text" value={selectedEdge.label ?? ''} readOnly={readOnly} maxLength={200}
                  onChange={e => write({ nodes: flow.nodes, edges: flow.edges.map(x => (x.id === selectedEdge.id ? { ...x, label: e.target.value } : x)) })} /></label>
                {readOnly ? null : <button type="button" className="bma-btn as-flow-remove" onClick={() => { write(removeEdge(flow, selectedEdge.id)); setPick(undefined); setSaid(`Removed the connection ${words}.`); }}>Remove the connection</button>}
              </>
            );
          })() : <p className="bma-small bma-muted">Select a node to inspect it. {countText}.</p>}
        </section>
      </div>
      <span id={hintId} className="as-visually-hidden">{readOnly ? 'N and Shift+N step between the nodes.' : 'Arrow keys move the node, Shift for bigger steps; N and Shift+N step between the nodes; Delete removes it; the inspector connects it.'}</span>
      <span id={uid + '-canvas-hint'} className="as-visually-hidden">Arrow keys pan, plus and minus zoom, 0 fits the flow in view.</span>
      <span className="as-visually-hidden" role="status">{said}</span>
    </div>
  );
}
