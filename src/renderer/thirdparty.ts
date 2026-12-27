/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The contract of a third-party catalog pack (@agentspaces/a2ui-react/thirdparty): a catalog of components written by
// someone else, often over an external library, drawn beside the open catalogs without being trusted like them.
//
// - Its catalog is checked when the pack is defined: an id of lower-case letters, digits and hyphens; each component's
//   name a UAX #31 identifier (as A2UI 1.0 keys an extension); each component a closed object schema; one
//   implementation per declared component and none undeclared.
// - Every time a component draws, its properties are checked against its schema; a property that fails is a fault.
// - Each component draws inside an error boundary of its own, so a fault (in the pack or in its library) draws a short
//   notice naming the component and its siblings keep working.
// - Each component draws in a shadow root of its own: a pack's styles cannot reach the page and the page's cannot reach
//   it. The look reaches it through the --as-* tokens (the token bridge), custom properties that cross the shadow
//   boundary, and as `tokens`, ready-made var() values for inline styles and SVG paint.
// - A pack's style sheet is refused if it would reach out (@import, url(), @font-face, :root, html, body, a closing
//   </style>) or run anything (expression(), javascript:).
// - A component gets a narrow context: read, follow and write the data model, run an action its catalog declares. It
//   cannot call the agent, upload, read files or draw other components.
//
// The host decides which packs a page may use and loads each pack's code only when a surface first draws one of its
// components (registerPack, in ./pack-register: an entry of its own, so a host's start-up carries only the
// registration and the contract comes with the first pack it loads). Vetting a pack's licence, SBOM, lockfile and code is the host's build's job, not this
// module's: this module is the boundary a vetted pack still runs inside.
import { createElement, useLayoutEffect, useRef, useState, type FC, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { type ComponentProps, type Ctx } from './implementation';
import { ErrorBoundary } from './ErrorBoundary';

import { PACK_ID, PACK_NAME, PackError } from './pack-register';
export { PACK_ID, PACK_NAME, PackError, registerPack, type PackModule } from './pack-register';
/** The largest style sheet a component may carry. */
export const PACK_CSS_MAX = 16 * 1024;

/**
 * The token bridge: each --as-* token a pack may read, and the look's variable it stands for. The pack host sets them on
 * its element, so they reach the component's shadow root by inheritance; the fallback is the default look's value.
 */
export const PACK_TOKENS = {
  surface: ['--bma-color-surface', '#ffffff'], ink: ['--bma-color-ink', '#1a1a1a'], 'ink-muted': ['--bma-color-ink-muted', '#5a5a5a'],
  accent: ['--bma-color-accent', '#2f6fed'], 'accent-ink': ['--bma-color-accent-ink', '#ffffff'], line: ['--bma-color-line', '#d0d0d0'],
  panel: ['--bma-color-panel', '#f7f7f7'], field: ['--bma-color-field', '#ffffff'], highlight: ['--bma-color-highlight', '#dfe8fc'],
  good: ['--bma-color-good', '#2a9d6e'], warning: ['--bma-color-warning', '#d4a517'], serious: ['--bma-color-serious', '#e07a1f'], critical: ['--bma-color-critical', '#c2322d'],
  font: ['--bma-font-family', 'system-ui, sans-serif'], mono: ['--bma-font-mono', 'ui-monospace, monospace'],
  'font-s': ['--bma-font-s', '14px'], 'font-m': ['--bma-font-m', '16px'], 'font-l': ['--bma-font-l', '20px'],
  'space-s': ['--bma-space-s', '8px'], 'space-m': ['--bma-space-m', '16px'], radius: ['--bma-radius', '4px'],
} as const satisfies Record<string, readonly [string, string]>;
export type PackToken = keyof typeof PACK_TOKENS;

/** Each token as a var() value, for a component's inline styles and SVG paint: tokens.accent is 'var(--as-accent)'. */
export const tokens: Readonly<Record<PackToken, string>> = Object.freeze(
  Object.fromEntries(Object.keys(PACK_TOKENS).map(k => [k, `var(--as-${k})`])) as Record<PackToken, string>);

/** The style a pack host sets on its element: every --as-* token as the look's variable, with the default look's value behind it. */
export function tokenBridge(): Record<string, string> {
  return Object.fromEntries(Object.entries(PACK_TOKENS).map(([k, [v, fallback]]) => [`--as-${k}`, `var(${v}, ${fallback})`]));
}

/**
 * What a pack's component may do with its surface: read and write the data model, follow a value as it changes (a
 * component draws again only when its own properties change, so a value another component writes or the agent sends
 * later reaches it through subscribe), and run an action its catalog declares.
 */
export interface PackCtx {
  readonly surfaceId: string;
  readonly componentId: string;
  get<T = unknown>(path: string | undefined): T | undefined;
  /** Calls onChange with the value at a pointer each time it changes; returns the unsubscribe. */
  subscribe(path: string, onChange: (value: unknown) => void): () => void;
  set(path: string, value: unknown): void;
  act(action: unknown, scope?: Record<string, unknown>): Promise<void>;
}

/** What a pack's component is drawn with: its checked properties, its narrow context, and the look's tokens. */
export interface PackProps<P = Record<string, unknown>> { props: P & { id: string; component: string }; ctx: PackCtx; tokens: Readonly<Record<PackToken, string>> }

/** One component of a pack: how it draws, and its style sheet (scoped to its shadow root). */
export interface PackComponent<P = Record<string, unknown>> { render: FC<PackProps<P>>; css?: string }

/** The subset of JSON Schema a pack's property may use. */
export interface PackSchema {
  type?: 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array';
  const?: unknown; enum?: readonly unknown[]; minimum?: number; maximum?: number; minLength?: number; maxLength?: number; pattern?: string;
  maxItems?: number; items?: PackSchema; properties?: Record<string, PackSchema>; required?: readonly string[]; additionalProperties?: boolean;
  oneOf?: readonly PackSchema[]; description?: string; [extension: `x-${string}`]: unknown;
}

/** A pack's catalog: its id, its version, and each component's closed object schema (the same document its host's validator reads). */
export interface PackCatalog { catalogId: string; version?: string; title?: string; components: Record<string, PackSchema> }

/** A pack as its author writes it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface PackDefinition { catalog: PackCatalog; components: Record<string, PackComponent<any>> }

/** A pack, checked: its catalog id, its component names, and each component's drawing (inside its boundary and shadow root). */
export interface Pack { readonly catalogId: string; readonly names: readonly string[]; readonly hosts: Readonly<Record<string, FC<ComponentProps<Record<string, unknown> & { id: string; component: string }>>>> }


/** The constructs a pack's style sheet may not hold: anything that reaches outside its shadow root or runs code. */
const CSS_REFUSED: ReadonlyArray<[RegExp, string]> = [
  [/@import/i, '@import (a style sheet may load nothing)'],
  [/url\s*\(/i, 'url() (a style sheet may load nothing)'],
  [/@font-face/i, '@font-face (a style sheet may load nothing)'],
  [/@namespace/i, '@namespace'],
  [/expression\s*\(/i, 'expression()'],
  [/javascript\s*:/i, 'a javascript: address'],
  [/-moz-binding|behavior\s*:/i, 'a binding'],
  [/<\/?\s*style/i, 'a style tag'],
  [/(^|[\s,}>~+(])(:root|html|body)(?![\w-])/i, 'a global selector (:root, html or body): style the component with :host'],
];

/** The problems of a component's style sheet; empty when it stays in its shadow root. */
export function cssProblems(css: string | undefined): string[] {
  if (css === undefined) return [];
  if (typeof css !== 'string') return ['a style sheet is text'];
  const out: string[] = [];
  if (css.length > PACK_CSS_MAX) out.push(`a style sheet is at most ${PACK_CSS_MAX} characters`);
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, ' ');
  for (const [re, what] of CSS_REFUSED) if (re.test(bare)) out.push(`the style sheet holds ${what}`);
  return out;
}

const SCHEMA_TYPES = new Set(['string', 'number', 'integer', 'boolean', 'object', 'array']);
const COMMON = new Set(['id', 'component', '@catalogId', '@accessibility', '@metadata']);

/** The problems of one component's schema in a pack's catalog. */
function schemaProblems(name: string, s: PackSchema | undefined): string[] {
  if (!s || typeof s !== 'object') return [`${name} has no schema`];
  const out: string[] = [];
  if (s.type !== 'object') out.push(`${name}'s schema is an object schema (type: object)`);
  if (s.additionalProperties !== false) out.push(`${name}'s schema is closed (additionalProperties: false)`);
  const props = s.properties ?? {};
  for (const [k, p] of Object.entries(props)) {
    if (COMMON.has(k)) continue;
    if (!p || typeof p !== 'object') { out.push(`${name}.${k} has no schema`); continue; }
    if (p.type !== undefined && !SCHEMA_TYPES.has(p.type)) out.push(`${name}.${k}'s type is one of ${[...SCHEMA_TYPES].join(', ')}`);
    if ('$ref' in p) out.push(`${name}.${k} refers elsewhere ($ref): a pack's schema is self-contained`);
  }
  for (const r of s.required ?? []) if (!(r in props)) out.push(`${name} requires ${r}, which it does not declare`);
  return out;
}

/** Every problem of a pack against the contract; empty when it keeps it. */
export function checkPack(def: PackDefinition): string[] {
  const out: string[] = [];
  const catalog = def?.catalog;
  if (!catalog || typeof catalog !== 'object') return ['the pack has no catalog'];
  if (typeof catalog.catalogId !== 'string' || !PACK_ID.test(catalog.catalogId)) out.push(`the catalog id ${String(catalog.catalogId)} is 2 to 63 lower-case letters, digits and hyphens`);
  const declared = Object.keys(catalog.components ?? {});
  const drawn = Object.keys(def.components ?? {});
  if (declared.length === 0) out.push('the catalog declares no component');
  for (const name of declared) {
    if (!PACK_NAME.test(name)) out.push(`the component name ${name} is not an identifier (UAX #31)`);
    out.push(...schemaProblems(name, catalog.components[name]));
    if (!drawn.includes(name)) out.push(`${name} is declared but not implemented`);
  }
  for (const name of drawn) {
    if (!declared.includes(name)) out.push(`${name} is implemented but not declared`);
    const c = def.components[name];
    if (typeof c?.render !== 'function') out.push(`${name} has no render function`);
    out.push(...cssProblems(c?.css).map(p => `${name}: ${p}`));
  }
  return out;
}

const typeOf = (v: unknown): string => Array.isArray(v) ? 'array' : v === null ? 'null' : Number.isInteger(v) ? 'integer' : typeof v;
const fits = (type: string | undefined, v: unknown): boolean => type === undefined || typeOf(v) === type || (type === 'number' && typeOf(v) === 'integer');

/** The problems of a value against a property's schema, named by its path. */
function valueProblems(at: string, s: PackSchema, v: unknown, depth = 0): string[] {
  if (depth > 8) return [`${at} is nested too deep`];
  if (s.oneOf) return s.oneOf.some(o => valueProblems(at, o, v, depth + 1).length === 0) ? [] : [`${at} fits none of its shapes`];
  if (!fits(s.type, v)) return [`${at} is ${s.type === 'integer' ? 'an integer' : s.type === 'array' || s.type === 'object' ? `an ${s.type}` : `a ${s.type}`}`];
  if (s.const !== undefined && v !== s.const) return [`${at} is ${JSON.stringify(s.const)}`];
  if (s.enum && !s.enum.includes(v)) return [`${at} is one of ${s.enum.map(e => JSON.stringify(e)).join(', ')}`];
  const out: string[] = [];
  if (typeof v === 'number') {
    if (s.minimum !== undefined && v < s.minimum) out.push(`${at} is at least ${s.minimum}`);
    if (s.maximum !== undefined && v > s.maximum) out.push(`${at} is at most ${s.maximum}`);
  }
  if (typeof v === 'string') {
    if (s.minLength !== undefined && v.length < s.minLength) out.push(`${at} is at least ${s.minLength} characters`);
    if (s.maxLength !== undefined && v.length > s.maxLength) out.push(`${at} is at most ${s.maxLength} characters`);
    if (s.pattern !== undefined && !new RegExp(s.pattern, 'u').test(v)) out.push(`${at} does not match ${s.pattern}`);
  }
  if (Array.isArray(v)) {
    if (s.maxItems !== undefined && v.length > s.maxItems) out.push(`${at} holds at most ${s.maxItems} items`);
    if (s.items) v.forEach((x, i) => out.push(...valueProblems(`${at}[${i}]`, s.items as PackSchema, x, depth + 1)));
  }
  if (typeOf(v) === 'object' && s.properties) {
    const o = v as Record<string, unknown>;
    for (const r of s.required ?? []) if (!(r in o)) out.push(`${at}.${r} is required`);
    for (const [k, x] of Object.entries(o)) {
      const p = s.properties[k];
      if (p) out.push(...valueProblems(`${at}.${k}`, p, x, depth + 1));
      else if (s.additionalProperties === false) out.push(`${at} has no property ${k}`);
    }
  }
  return out;
}

/**
 * The problems of a component's properties against its schema: each required property present, no property the schema
 * does not declare (A2UI 1.0's common ones aside), each value of its declared type and bounds. Empty when they fit.
 */
export function checkProps(name: string, schema: PackSchema, props: Record<string, unknown>): string[] {
  const out: string[] = [];
  const declared = schema.properties ?? {};
  for (const r of schema.required ?? []) if (!COMMON.has(r) && props[r] === undefined) out.push(`${name} requires ${r}`);
  for (const [k, v] of Object.entries(props)) {
    if (COMMON.has(k) || v === undefined) continue;
    const s = declared[k];
    if (!s) { out.push(`${name} has no property ${k}`); continue; }
    out.push(...valueProblems(`${name}.${k}`, s, v));
  }
  return out;
}

/** The narrow context a pack's component gets from the renderer's. */
function narrow(ctx: Ctx): PackCtx {
  return Object.freeze({ surfaceId: ctx.surfaceId, componentId: ctx.componentId, get: ctx.get.bind(ctx), subscribe: ctx.subscribe.bind(ctx), set: ctx.set.bind(ctx), act: ctx.act.bind(ctx) }) as PackCtx;
}

/** Draws its children in a shadow root of its own element, which carries the token bridge. */
function ShadowHost({ catalogId, name, css, children }: { catalogId: string; name: string; css?: string; children?: ReactNode }) {
  const host = useRef<HTMLDivElement | null>(null);
  const [root, setRoot] = useState<ShadowRoot | null>(null);
  useLayoutEffect(() => {
    const el = host.current;
    if (el) setRoot(el.shadowRoot ?? el.attachShadow({ mode: 'open' }));
  }, []);
  const base = ':host{display:block;color:var(--as-ink);font-family:var(--as-font);font-size:var(--as-font-s)}';
  return createElement('div', { ref: host, className: 'as-pack', 'data-as-pack': catalogId, 'data-as-component': name, style: tokenBridge() },
    root ? createPortal([createElement('style', { key: 's' }, base + (css ?? '')), createElement('div', { key: 'c', className: 'as-pack-body' }, children)], root) : null);
}

/** The drawing of one checked component: its properties checked, then its render. */
function checked(catalogId: string, name: string, schema: PackSchema, c: PackComponent): FC<{ props: Record<string, unknown> & { id: string; component: string }; ctx: PackCtx }> {
  const Inner: FC<{ props: Record<string, unknown> & { id: string; component: string }; ctx: PackCtx }> = ({ props, ctx }) => {
    const problems = checkProps(name, schema, props);
    if (problems.length) throw new Error(`the ${catalogId} ${name} ${props.id}: ${problems.join('; ')}`);
    return createElement(c.render, { props, ctx, tokens });
  };
  Inner.displayName = `${catalogId}/${name}`;
  return Inner;
}

/**
 * Checks a pack against the contract and makes its components: each draws in its own error boundary and shadow root,
 * with its properties checked first. Throws a {@link PackError} naming every problem.
 */
export function definePack(def: PackDefinition): Pack {
  const problems = checkPack(def);
  if (problems.length) throw new PackError(problems);
  const { catalogId } = def.catalog;
  const hosts: Record<string, FC<ComponentProps<Record<string, unknown> & { id: string; component: string }>>> = {};
  for (const [name, c] of Object.entries(def.components)) {
    const Inner = checked(catalogId, name, def.catalog.components[name], c);
    const Host: FC<ComponentProps<Record<string, unknown> & { id: string; component: string }>> = ({ props, ctx }) =>
      createElement(ShadowHost, { catalogId, name, css: c.css },
        createElement(ErrorBoundary, { id: props.id, type: `${catalogId}/${name}`, resetKey: props },
          createElement(Inner, { props, ctx: narrow(ctx) })));
    Host.displayName = `Pack(${catalogId}/${name})`;
    hosts[name] = Host;
  }
  return Object.freeze({ catalogId, names: Object.freeze(Object.keys(def.components)), hosts: Object.freeze(hosts) });
}

