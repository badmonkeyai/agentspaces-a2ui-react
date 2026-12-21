/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// A look's brand and breakpoints (look-and-feel version 2), read defensively, as a page draws them:
//   brand        a title (the wordmark), a mark drawn as an <img> (never inlined, so an SVG mark runs nothing), and the
//                header's colours. A mark's src is a path on the page's own origin (one leading slash, no "..", no
//                backslash) or an https URL; anything else (javascript:, data:, http:, a protocol-relative //host) is
//                dropped with the mark, and the title still draws. The header's colours are used only when the header
//                ink reads on the header at 4.5:1 (WCAG 2.2 AA text); otherwise the page's bar colours stay.
//   breakpoints  the density, type scale and radius of the mobile (narrower than 768 px) and desktop (768 px and wider)
//                widths of the box the look wraps, the width where the shell's rail becomes a bottom bar
import type { LookAndFeel, ModeTokens } from '../generated/look';
import { contrast } from './palette';

/** The width below which a look's mobile breakpoint applies (the shell's and the portal's bottom bar too). */
export const BREAKPOINT_PX = 768;
/** The longest brand title drawn. */
export const BRAND_TITLE_MAX = 60;

export interface DrawnBrand { title: string; mark?: { src: string; alt: string }; header?: string; headerInk?: string }

const HEX = /^#[0-9a-fA-F]{6}$/;
/** A path on the page's own origin: one leading slash, no whitespace, control character or backslash, no ".." segment. */
const SAME_ORIGIN = /^\/(?!\/)[^\s\\\u0000-\u001f\u007f]*$/;
const HTTPS = /^https:\/\/[^\s\\\u0000-\u001f\u007f/]+(\/[^\s\\\u0000-\u001f\u007f]*)?$/;

/** Whether a mark's address may be drawn: a same-origin path or an https URL, nothing else. */
export function safeMarkSrc(src: unknown): src is string {
  if (typeof src !== 'string' || !src || src.length > 2048) return false;
  // a ".." segment, plain or percent-encoded (a browser reads %2e%2e as ..), would leave the path the host meant
  if (SAME_ORIGIN.test(src)) { const path = src.split(/[?#]/)[0]; return !/%2e/i.test(path) && !/(^|\/)\.\.(\/|$)/.test(path); }
  return HTTPS.test(src);
}

/** The brand a look names, ready to draw, or nothing when it names none (or no title). */
export function brandOf(look: LookAndFeel | undefined): DrawnBrand | undefined {
  const b = look?.brand as { title?: unknown; mark?: { src?: unknown; alt?: unknown }; colors?: { header?: unknown; headerInk?: unknown } } | undefined;
  if (!b || typeof b !== 'object' || typeof b.title !== 'string') return undefined;
  const title = b.title.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, BRAND_TITLE_MAX);
  if (!title) return undefined;
  const out: DrawnBrand = { title };
  const m = b.mark;
  if (m && typeof m === 'object' && safeMarkSrc(m.src)) out.mark = { src: m.src, alt: typeof m.alt === 'string' && m.alt.trim() ? m.alt.trim().slice(0, 120) : title };
  const c = b.colors;
  if (c && typeof c.header === 'string' && typeof c.headerInk === 'string' && HEX.test(c.header) && HEX.test(c.headerInk) && contrast(c.headerInk, c.header) >= 4.5) {
    out.header = c.header;
    out.headerInk = c.headerInk;
  }
  return out;
}

type Breakpoint = { density?: unknown; scale?: unknown; radius?: unknown };

/**
 * A mode's tokens at a width: the look's mobile breakpoint below 768 px, its desktop one from 768 px, each overriding
 * the density, the type scale (five positive sizes) and the radius (0 to 24) it names. No breakpoints, or no width yet,
 * gives the tokens unchanged.
 */
export function breakpointTokens(tokens: ModeTokens, breakpoints: LookAndFeel['breakpoints'] | undefined, width: number): ModeTokens {
  if (!breakpoints || typeof breakpoints !== 'object' || !(width > 0)) return tokens;
  const bp = (width < BREAKPOINT_PX ? breakpoints.mobile : breakpoints.desktop) as Breakpoint | undefined;
  if (!bp || typeof bp !== 'object') return tokens;
  const out: ModeTokens = { ...tokens };
  if (bp.density === 'compact' || bp.density === 'comfortable') out.space = { ...(tokens.space ?? {}), density: bp.density };
  if (Array.isArray(bp.scale) && bp.scale.length === 5 && bp.scale.every(n => typeof n === 'number' && n > 0 && n < 200)) out.type = { ...(tokens.type ?? {}), scale: bp.scale as number[] };
  if (typeof bp.radius === 'number' && bp.radius >= 0 && bp.radius <= 24) out.radius = bp.radius;
  return out;
}

/** The width class a width falls in, for a data attribute: mobile, desktop, or nothing while the width is unknown. */
export function widthClass(width: number): 'mobile' | 'desktop' | undefined {
  return width > 0 ? (width < BREAKPOINT_PX ? 'mobile' : 'desktop') : undefined;
}
