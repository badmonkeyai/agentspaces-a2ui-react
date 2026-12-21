/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The portal layout: a centred, mobile-first branded page for visitors (a survey, an intake, a self-service page).
//   { kind: portal, pages: [{ page, label?, icon? }], hero?, footer?, maxWidth?, brand?, kicker? }
// The pages are whole surfaces a visitor moves between (the current one in the URL fragment, #page=<id>); the hero is a
// surface drawn above them, the footer a surface drawn below them; maxWidth is the column's width in pixels (480 to
// 1440, 960 by default); brand draws the look's mark and title in the header (else the app's title). The navigation sits
// under the header on a wide page and becomes a bottom bar below 768 px of the portal's own width (a container query:
// nothing is fixed to the window), with the safe-area insets of a phone. The portal claims the page's bar, so the page's
// tools (Sign out, the mode switch) ride in its header.
//
// This file is the light part the main entry carries; the drawing and its styles are a chunk of their own
// (./portal-view), loaded the first time a page draws a portal, or ahead by loadPortal.
import type { ReactNode } from 'react';
import { lazyModule } from '../renderer/lazy';
import { Icon } from './icons';
import { Brand } from './Brand';
import { useBarClaim } from './frame';
import { readFragment, setFragmentParam } from './UrlState';
import { useWidth } from './size';
import { useLook } from '../look/provider';
import { brandOf } from '../look/brand';

export interface PortalPage { page: string; label?: string; icon?: string }
export interface PortalLayoutSpec {
  kind: 'portal';
  pages?: PortalPage[];
  /** A surface drawn above the pages: a welcome, a picture, what the visitor may do. */
  hero?: string;
  /** A surface drawn below the pages: the contact, the terms, the opening hours. */
  footer?: string;
  /** The column's width in pixels, 480 to 1440; 960 when absent. */
  maxWidth?: number;
  /** Draw the look's brand (its mark and title) in the header. */
  brand?: boolean;
  /** A short line beside the title. */
  kicker?: string;
}

/** The width of a portal's column, the least and the most. */
export const PORTAL_WIDTHS = [960, 480, 1440] as const;

/** A portal's column width: the design's within its bounds, else the default. */
export function portalWidth(maxWidth: unknown): number {
  const [d, lo, hi] = PORTAL_WIDTHS;
  return typeof maxWidth === 'number' && Number.isFinite(maxWidth) ? Math.min(hi, Math.max(lo, Math.round(maxWidth))) : d;
}

/** Whether a layout is a portal. */
export function isPortal(l: unknown): l is PortalLayoutSpec {
  return !!l && typeof l === 'object' && (l as { kind?: unknown }).kind === 'portal';
}

/** The portal's pages: the ones it names (each a string id once), else every surface but its hero and its footer. */
export function portalPages(layout: PortalLayoutSpec, surfaces: readonly string[]): PortalPage[] {
  const seen = new Set<string>([layout.hero, layout.footer].filter((s): s is string => typeof s === 'string' && !!s));
  const named = Array.isArray(layout.pages) ? layout.pages.filter(p => p && typeof p.page === 'string' && p.page && !seen.has(p.page) && (seen.add(p.page), true)) : [];
  if (named.length) return named.map(p => ({ page: p.page, label: typeof p.label === 'string' && p.label.trim() ? p.label : undefined, icon: typeof p.icon === 'string' ? p.icon : undefined }));
  return surfaces.filter(s => !seen.has(s)).map(page => ({ page }));
}

/** Every surface a portal draws: its hero, its pages and its footer. */
export function portalSurfaces(layout: PortalLayoutSpec, surfaces: readonly string[] = []): string[] {
  return [...new Set([layout.hero, ...portalPages(layout, surfaces).map(p => p.page), layout.footer].filter((s): s is string => typeof s === 'string' && !!s))];
}

const portal = lazyModule(() => import('./portal-view'));

/** Loads the portal's drawing ahead; resolves at once when it is loaded. */
export const loadPortal = portal.load;

export interface PortalProps { surfaces: readonly string[]; render(surfaceId: string): ReactNode; layout: PortalLayoutSpec; title?: string; lede?: string }

/** What the portal's chunk draws with, handed in so the chunk imports nothing of the main entry. */
const KIT = { Icon, Brand, useBarClaim, readFragment, setFragmentParam, useWidth, useLook, brandOf, portalPages, portalWidth };
export type PortalKit = typeof KIT;

/** The portal, drawn once its chunk loads; a loading status a screen reader announces until then. */
export function PortalLayout(p: PortalProps) {
  const { views, failed } = portal.use();
  if (!views) {
    return (
      <div className="as-pending as-layout-pending" data-layout="portal" data-state={failed ? 'failed' : 'loading'} role="status" aria-live="polite" aria-busy={!failed}>
        <span className="bma-muted bma-small">{failed ? 'The page could not load. Reload the page to try again.' : 'Loading the page…'}</span>
      </div>
    );
  }
  return <views.PortalPages {...p} kit={KIT} />;
}
