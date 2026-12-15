/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The parts the pages (./Pages) and the layouts loaded on first use (./layout-views) share: the current page from the
// URL fragment, the banner, and the workspace's column widths.
import type { ReactNode } from 'react';
import type { NavPage } from './Pages';

/** The page the URL fragment names (#page=<id>), or empty. */
export const fromHash = () => (typeof location === 'undefined' ? '' : decodeURIComponent((/(?:^#|&)page=([^&]*)/.exec(location.hash) ?? [])[1] ?? ''));

/** The current page: the fragment's when it names one of the pages, else the first. */
export function currentPage(pages: readonly NavPage[], hash: string): string {
  return pages.some(p => p.page === hash) ? hash : pages[0]?.page ?? '';
}

/** The longest banner drawn, in characters, as the Publish builder allows: one line on a narrow page. */
export const BANNER_MAX = 120;

/**
 * A layout's banner at the top (a note a screen reader reads) or at the foot (the same words, hidden from a screen
 * reader so they are read once); nothing for an empty or absent one. Plain text: React escapes it.
 */
export function bannerOf(banner: unknown, at: 'top' | 'foot'): ReactNode {
  // a control character (C0, DEL or C1, such as U+0085 NEL) reads as a space too, as the Publish builder refuses one
  const one = typeof banner === 'string' ? banner.replace(/[\s\p{Cc}]+/gu, ' ').trim() : '';
  const words = one.length > BANNER_MAX ? one.slice(0, BANNER_MAX - 1) + '…' : one;
  if (!words) return null;
  return at === 'top'
    ? <div className="as-banner as-banner-top" role="note">{words}</div>
    : <div className="as-banner as-banner-foot" aria-hidden="true">{words}</div>;
}

/** The widths a workspace's columns take, in pixels: the default, the least and the most. */
export const WORKSPACE_WIDTHS = { menu: [260, 180, 420], details: [360, 280, 640] } as const;
/** The width below which a workspace's menu and details open as drawers. */
export const WORKSPACE_NARROW = 900;

/** A column's width: the design's within its bounds, else the default. */
export function workspaceWidth(which: 'menu' | 'details', size: unknown): number {
  const [d, lo, hi] = WORKSPACE_WIDTHS[which];
  return typeof size === 'number' && Number.isFinite(size) ? Math.min(hi, Math.max(lo, Math.round(size))) : d;
}
