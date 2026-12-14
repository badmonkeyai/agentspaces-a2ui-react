/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The client functions of agentspaces-viz: A2UI 1.0 catalog functions the renderer runs on a person's press, called
// through an action's functionCall. They change what the page shows and never reach the agent:
//
//   setValue      writes a value under /_page/ (the page's state) or /form/ (the surface's form)
//   toggleFilter  adds or removes a value in /_page/filters/<field>
//   clearFilters  empties one, some or all filters
//   openPage      moves to a page of the shell, with page values to set
//   openOverlay   opens a surface over the page, as a drawer or a modal
//   closeOverlay  closes the top overlay
//   copy          copies text to the clipboard
//   export        saves a binding's rows as CSV, or a chart as PNG
//   sequence      runs steps in order (a function, or an event for the agent last); a failure stops the rest
//
// The names are closed and each argument has a schema; nothing an agent writes is evaluated as code. Each function
// needs a person's press (requiresUserActivation), so none runs while a surface draws or a check evaluates. The catalog
// declares each as returning nothing; copy, export and sequence return their promise here, so a failure stops a sequence.
import { createFunctionImplementation, type FunctionImplementation } from '@a2ui/web_core/v1_0';
import { z } from 'zod';
import { pageGet, pageSet } from './implementation';

/** The catalog that declares the client functions. */
export const CLIENT_FUNCTIONS_CATALOG = 'agentspaces-viz';
/** The client functions' names, in the catalog's order. */
export const CLIENT_FUNCTION_NAMES = ['setValue', 'toggleFilter', 'clearFilters', 'openPage', 'openOverlay', 'closeOverlay', 'copy', 'export', 'sequence'] as const;
export type ClientFunctionName = typeof CLIENT_FUNCTION_NAMES[number];
/** The most steps a sequence runs. */
export const SEQUENCE_MAX = 16;

/** An overlay a page draws over itself: a surface in a drawer or a modal. */
export interface OverlaySpec { surface: string; as: 'drawer' | 'modal'; title?: string; width?: string }

/**
 * What the page's shell does for the client functions: move to a page, open and close overlays. The shell registers
 * itself while it is drawn ({@link setPageHost}); without one, these functions fail and say why.
 */
export interface PageHost {
  openPage(page: string, params?: Record<string, unknown>): boolean;
  openOverlay(overlay: OverlaySpec): boolean;
  closeOverlay(): boolean;
}
let host: PageHost | undefined;
/** Registers the page's shell; returns the release. */
export function setPageHost(h: PageHost): () => void {
  host = h;
  return () => { if (host === h) host = undefined; };
}

/** The rows of a binding as the host exports them (a server-paged binding goes to the feed's export door). */
export type Exporter = (binding: string, format: 'csv' | 'png', name: string) => Promise<boolean> | boolean;
/** A host's exporter per surface, as for uploads: true when the host handled it, false to export in the browser. */
export const exporters = new Map<string, Exporter>();

const PAGE = '/_page';
const FILTERS = '/_page/filters';
/** A pointer setValue may write: the page's state or a form's values, never the data an agent wrote. */
export const WRITABLE = /^\/(?:_page|form)(?:\/[^/]+)+$/;
/** A filter's field: an identifier, as a column names it. */
const FIELD = /^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/;

interface Ctx { set?(path: string, value: unknown): void; dataModel?: { get(path: string): unknown }; surface?: { id?: string; dispatchAction?(action: unknown, source: string): Promise<void> } }

function writeValue(path: string, value: unknown, ctx: Ctx): void {
  if (!WRITABLE.test(path)) throw new Error(`setValue writes under /_page/ or /form/ only: ${path}`);
  if (path.startsWith(PAGE + '/')) { pageSet(path, value); return; }
  if (!ctx.set) throw new Error('this surface takes no form values');
  ctx.set(path, value);
}

function toggle(field: string, value: unknown): void {
  if (!FIELD.test(field)) throw new Error(`a filter's field is a name: ${field}`);
  const at = `${FILTERS}/${field}`;
  const was = pageGet<unknown>(at);
  const list = Array.isArray(was) ? was.slice() : was === undefined || was === null || was === '' ? [] : [was];
  const i = list.findIndex(v => same(v, value));
  if (i >= 0) list.splice(i, 1); else list.push(value);
  pageSet(at, list.length ? list : undefined);
}

function clear(fields?: readonly string[]): void {
  if (!fields || !fields.length) { pageSet(FILTERS, undefined); return; }
  for (const f of fields) if (FIELD.test(f)) pageSet(`${FILTERS}/${f}`, undefined);
}

const same = (a: unknown, b: unknown) => a === b || (typeof a !== 'object' && typeof b !== 'object' && String(a) === String(b));

/** Whether a page filter admits a value: no filter, or a filter holding it. */
export function filterAdmits(field: string, value: unknown): boolean {
  const f = pageGet<unknown>(`${FILTERS}/${field}`);
  if (f === undefined || f === null || (Array.isArray(f) && !f.length)) return true;
  return Array.isArray(f) ? f.some(v => same(v, value)) : same(f, value);
}

function needHost(what: string): PageHost {
  if (!host) throw new Error(`${what} needs the page's shell; this page draws none`);
  return host;
}

/**
 * A spreadsheet cell an export writes: a text that starts as a formula (=, +, -, @, tab, CR) gets a leading ' so a
 * spreadsheet shows it as text; a number stays a number; quoted where it must be.
 */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (typeof v !== 'number' && typeof v !== 'bigint' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/** Rows as CSV: the columns of the rows in first-seen order, the renderer's own fields (a leading _) left out. */
export function toCsv(rows: readonly Record<string, unknown>[]): string {
  const cols: string[] = [];
  for (const r of rows) for (const k of Object.keys(r ?? {})) if (!k.startsWith('_') && !cols.includes(k)) cols.push(k);
  return [cols.map(csvCell).join(','), ...rows.map(r => cols.map(c => csvCell(r?.[c])).join(','))].join('\r\n') + '\r\n';
}

/** Hands the browser a file to save. */
export function download(name: string, blob: Blob): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') throw new Error('this page cannot save files');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** A file name from a label: letters, digits, dot, dash and underscore. */
const fileName = (s: string, ext: string) => (s.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'export') + '.' + ext;

/** The rows at a binding's pointer: the page's or the surface's data. */
function rowsAt(binding: string, ctx: Ctx): Record<string, unknown>[] {
  const v = binding.startsWith(PAGE + '/') ? pageGet(binding) : ctx.dataModel?.get(binding);
  if (Array.isArray(v)) return v as Record<string, unknown>[];
  if (v && typeof v === 'object') return Object.values(v as Record<string, Record<string, unknown>>);
  return [];
}

/** A chart as PNG: the first drawing of the surface (or of the element named), rasterized at twice its size. */
export async function chartPng(svg: SVGSVGElement): Promise<Blob> {
  const box = svg.getBoundingClientRect();
  const w = Math.max(1, Math.round(box.width || Number(svg.getAttribute('width')) || 640));
  const h = Math.max(1, Math.round(box.height || Number(svg.getAttribute('height')) || 360));
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('width', String(w)); copy.setAttribute('height', String(h));
  const text = new XMLSerializer().serializeToString(copy);
  const img = new Image();
  const loaded = new Promise<void>((ok, fail) => { img.onload = () => ok(); img.onerror = () => fail(new Error('the chart did not rasterize')); });
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
  await loaded;
  const canvas = document.createElement('canvas');
  canvas.width = w * 2; canvas.height = h * 2;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('this page cannot draw a PNG');
  g.scale(2, 2);
  g.drawImage(img, 0, 0, w, h);
  return new Promise((ok, fail) => canvas.toBlob(b => (b ? ok(b) : fail(new Error('the chart did not rasterize'))), 'image/png'));
}

async function exportBinding(binding: string, format: 'csv' | 'png', name: string | undefined, ctx: Ctx): Promise<void> {
  const sid = ctx.surface?.id ?? '';
  const label = name || binding.split('/').filter(Boolean).pop() || sid || 'export';
  const viaHost = exporters.get(sid);
  if (viaHost && await viaHost(binding, format, label)) return;
  if (format === 'csv') {
    download(fileName(label, 'csv'), new Blob([toCsv(rowsAt(binding, ctx))], { type: 'text/csv;charset=utf-8' }));
    return;
  }
  const scope = typeof document === 'undefined' ? null : document.querySelector(`[data-surface-id="${CSS.escape(sid)}"]`);
  const svg = scope?.querySelector('svg') as SVGSVGElement | null;
  if (!svg) throw new Error('export: no chart to save as PNG on this surface');
  download(fileName(label, 'png'), await chartPng(svg));
}

const anyValue = z.unknown();
const step = z.union([
  z.object({ call: z.enum(CLIENT_FUNCTION_NAMES.filter(n => n !== 'sequence') as [string, ...string[]]), args: z.record(z.unknown()).optional() }).strict(),
  z.object({ event: z.object({ name: z.string().min(1), context: z.record(z.unknown()).optional() }).strict() }).strict(),
]);

/** Runs one client function by name with settled arguments (a sequence's step). */
async function run(name: string, args: Record<string, unknown>, ctx: Ctx): Promise<void> {
  const fn = BY_NAME.get(name);
  if (!fn || name === 'sequence') throw new Error(`sequence runs the client functions only: ${name}`);
  await fn.execute.call(fn, fn.schema.parse(args ?? {}), ctx as never, undefined as never);
}

const fns: FunctionImplementation[] = [
  createFunctionImplementation({ name: 'setValue', returnType: 'void', allowedCallers: 'rendererOnly', requiresUserActivation: true,
    description: 'writes a value under /_page/ or /form/', schema: z.object({ path: z.string().regex(WRITABLE), value: anyValue.optional() }).strict() },
  (args, ctx) => { writeValue(args.path, args.value, ctx as Ctx); }),
  createFunctionImplementation({ name: 'toggleFilter', returnType: 'void', allowedCallers: 'rendererOnly', requiresUserActivation: true,
    description: 'adds or removes a value in /_page/filters/<field>', schema: z.object({ field: z.string().regex(FIELD), value: anyValue }).strict() },
  args => { toggle(args.field, args.value); }),
  createFunctionImplementation({ name: 'clearFilters', returnType: 'void', allowedCallers: 'rendererOnly', requiresUserActivation: true,
    description: 'clears the filters named, or all', schema: z.object({ fields: z.array(z.string()).optional() }).strict() },
  args => { clear(args.fields); }),
  createFunctionImplementation({ name: 'openPage', returnType: 'void', allowedCallers: 'rendererOnly', requiresUserActivation: true,
    description: 'moves to a page and sets page values', schema: z.object({ page: z.string().min(1), params: z.record(z.unknown()).optional() }).strict() },
  args => { if (!needHost('openPage').openPage(args.page, args.params)) throw new Error(`openPage: this page has no page ${args.page}`); }),
  createFunctionImplementation({ name: 'openOverlay', returnType: 'void', allowedCallers: 'rendererOnly', requiresUserActivation: true,
    description: 'opens a surface as a drawer or a modal',
    schema: z.object({ surface: z.string().min(1), as: z.enum(['drawer', 'modal']), title: z.string().optional(), width: z.string().regex(/^\d{1,4}(px|rem|%)$/).optional() }).strict() },
  args => { if (!needHost('openOverlay').openOverlay(args as OverlaySpec)) throw new Error(`openOverlay: this page has no surface ${args.surface}`); }),
  createFunctionImplementation({ name: 'closeOverlay', returnType: 'void', allowedCallers: 'rendererOnly', requiresUserActivation: true,
    description: 'closes the top overlay', schema: z.object({}).strict() },
  () => { needHost('closeOverlay').closeOverlay(); }),
  createFunctionImplementation({ name: 'copy', returnType: 'any', allowedCallers: 'rendererOnly', requiresUserActivation: true,
    description: 'copies text to the clipboard', schema: z.object({ value: anyValue }).strict() },
  async args => {
    const clip = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
    if (!clip?.writeText) throw new Error('copy: this page has no clipboard');
    await clip.writeText(args.value === null || args.value === undefined ? '' : typeof args.value === 'object' ? JSON.stringify(args.value) : String(args.value));
  }),
  createFunctionImplementation({ name: 'export', returnType: 'any', allowedCallers: 'rendererOnly', requiresUserActivation: true,
    description: 'saves a binding as CSV, or a chart as PNG', schema: z.object({ binding: z.string().min(1), format: z.enum(['csv', 'png']), name: z.string().optional() }).strict() },
  (args, ctx) => exportBinding(args.binding, args.format, args.name, ctx as Ctx)),
  createFunctionImplementation({ name: 'sequence', returnType: 'any', allowedCallers: 'rendererOnly', requiresUserActivation: true,
    description: 'runs steps in order; a failure stops the rest', schema: z.object({ calls: z.array(step).min(1).max(SEQUENCE_MAX), source: z.string().optional() }).strict() },
  async (args, ctx) => {
    const c = ctx as Ctx;
    for (const s of args.calls) {
      if ('call' in s) { await run(s.call, s.args ?? {}, c); continue; }
      if (!c.surface?.dispatchAction) throw new Error('sequence: this surface sends no events');
      await c.surface.dispatchAction({ event: { name: s.event.name, context: s.event.context ?? {} } }, args.source ?? '');
    }
  }),
];
const BY_NAME = new Map(fns.map(f => [f.name, f]));

/** The client functions, for a catalog that runs them (agentspaces-viz, and the catalogs that draw its components). */
export const CLIENT_FUNCTIONS: readonly FunctionImplementation[] = fns;
