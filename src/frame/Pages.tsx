/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The surfaces of one app as a page, from the Publish's options:
//   navigation  { kind: tabs | rail, pages: [{ page, title, icon }] } draws the named surfaces as pages a person moves
//               between, the current page in the URL fragment (#page=<id>); a surface it does not name stays below
//   layout      { kind: split, panes: [{ page, size, min, collapsible }] } places whole surfaces in the panes of a split;
//               { kind: conversation, chat, size, kicker, banner, areas: [{ page, label, icon }] } is the standard page of the advanced
//               apps (2026-11-11): a top bar with the app's title and its areas, the chat on the left growing down the
//               page, and the current area's surface on the right, kept in view while the chat grows (kicker, optional:
//               a short line above the title in the bar; banner, optional: one line of plain text, centred, at the very
//               top of the page above the bar and again at its very foot, read once by a screen reader);
//               { kind: geo, map, kicker, windows: [{ page, label, icon, open, dock }] } is the GeoLayout (srad/agentspaces-geo.md
//               §3.3, ./geo): the map full screen under a bar, and each window's surface a card over it;
//               { kind: workspace, menu?: { page, size, collapsible }, chat: { page }, details: { size, collapsible, areas },
//               kicker, banner } is the workspace: a menu on the left, the chat in the centre and the current area of the
//               details on the right, each scrolling on its own under one bar; the menu and the details collapse and
//               resize, and below 900 px they open as drawers from the bar
// A layout takes the page when both are set. With neither, the surfaces stack, as they did before these options. Every surface stays
// mounted, so a page a person left keeps its stream, its drafts and its place.
//
// The composable shell (./Shell) takes the page when the options carry a shell ({ nav: { kind: tabs | rail | topbar |
// bottom-bar, pages }, urlState: { keys } }), a page's own layout (pageLayouts: { <page>: grid | master-detail }), or a grid
// or master-detail layout: navigation then wraps each page's layout, an app-level grid or master-detail is the layout of
// every page without one of its own, and the shell keeps the URL state. Options without any of these draw as above, unchanged.
//
// The conversation, workspace and split layouts draw from a chunk of their own (./layout-views), loaded the first time a
// page draws one of them, or ahead by a page that calls loadLayouts; until it arrives the page shows a loading status.
//
// A portal layout ({ kind: portal, pages, hero, footer, maxWidth, brand, kicker }, ./PortalLayout) takes the page whole:
// a centred, mobile-first page for visitors with its own navigation, which a bottom bar replaces on a narrow page. A portal's
// page with its own layout (pageLayouts: a grid or a master-detail) draws through it inside the portal.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from './icons';
import { GeoPages, type GeoLayout } from './geo';
import { Shell, PageLayoutView, isPageLayout, type PageLayout, type ShellSpec } from './Shell';
import type { GridLayoutSpec } from './GridLayout';
import type { MasterDetailSpec } from './MasterDetailLayout';
import { currentPage, fromHash } from './page-parts';
import { lazyModule } from '../renderer/lazy';
import { PortalLayout, isPortal, type PortalLayoutSpec } from './PortalLayout';

export { currentPage, bannerOf, BANNER_MAX, WORKSPACE_WIDTHS, WORKSPACE_NARROW, workspaceWidth } from './page-parts';

export type { GeoLayout, GeoWindowSpec, Dock } from './geo';

export interface NavPage { page: string; title?: string; icon?: string }
export interface Navigation { kind: 'tabs' | 'rail'; pages: NavPage[] }
export interface LayoutPane { page: string; size: number; min?: number; collapsible?: boolean }
export interface SplitLayout { kind: 'split'; panes: LayoutPane[] }
export interface Area { page: string; label: string; icon?: string }
export interface ConversationLayout {
  kind: 'conversation'; chat: string; size?: number; areas: Area[];
  /** A short line above the app's title in the bar (a section, a place, a mode). */
  kicker?: string;
  /** One line of plain text at the very top of the page, above the bar, and again at its very foot; empty draws nothing. */
  banner?: string;
}
/** A column of a workspace: its surface, its width in pixels, and whether a person may close it. */
export interface WorkspaceRegion { page: string; size?: number; collapsible?: boolean }
export interface WorkspaceLayout {
  kind: 'workspace';
  /** The surface on the left (a conversation list, a menu); none for a workspace without one. */
  menu?: WorkspaceRegion;
  chat: { page: string };
  details: { size?: number; collapsible?: boolean; areas: Area[] };
  kicker?: string;
  banner?: string;
}
export type Layout = SplitLayout | ConversationLayout | GeoLayout | WorkspaceLayout | GridLayoutSpec | MasterDetailSpec | PortalLayoutSpec;

export interface PagesProps {
  /** The surfaces in the Publish's order. */
  surfaces: readonly string[];
  /** Draws one surface. */
  render(surfaceId: string): ReactNode;
  navigation?: Navigation;
  layout?: Layout;
  /** The key the browser keeps a layout's sizes under. */
  persist?: string;
  /** The app's title and lede, which a conversation draws in its top bar. */
  title?: string;
  lede?: string;
  /** The composable shell: its navigation (any of four kinds) and the page values mirrored in the URL. */
  shell?: ShellSpec;
  /** Each page's own layout (a grid or a master-detail), by page id, which the shell's navigation wraps. */
  pageLayouts?: Readonly<Record<string, PageLayout>>;
}

const layouts = lazyModule(() => import('./layout-views'));

/** Loads the conversation, workspace and split layouts ahead; resolves at once when they are loaded. */
export const loadLayouts = layouts.load;

/** A conversation, workspace or split layout: drawn once its chunk loads, a loading status a screen reader announces until then. */
function LazyLayout(p: { kind: 'conversation' | 'workspace' | 'split'; surfaces: readonly string[]; render(id: string): ReactNode; layout: Layout; title?: string; lede?: string; persist?: string }) {
  const { views, failed } = layouts.use();
  if (!views) {
    return (
      <div className="as-pending as-layout-pending" data-layout={p.kind} data-state={failed ? 'failed' : 'loading'} role="status" aria-live="polite" aria-busy={!failed}>
        <span className="bma-muted bma-small">{failed ? 'The page could not load. Reload the page to try again.' : 'Loading the page…'}</span>
      </div>
    );
  }
  if (p.kind === 'conversation') return <views.ConversationPages surfaces={p.surfaces} render={p.render} layout={p.layout as ConversationLayout} title={p.title} lede={p.lede} />;
  if (p.kind === 'workspace') return <views.WorkspacePages surfaces={p.surfaces} render={p.render} layout={p.layout as WorkspaceLayout} title={p.title} lede={p.lede} persist={p.persist} />;
  return <views.LayoutPages surfaces={p.surfaces} render={p.render} layout={p.layout as SplitLayout} persist={p.persist} />;
}

export function Pages({ surfaces, render, navigation, layout, persist, title, lede, shell, pageLayouts }: PagesProps) {
  const ownLayouts = pageLayouts && typeof pageLayouts === 'object' ? Object.fromEntries(Object.entries(pageLayouts).filter(([, l]) => isPageLayout(l))) : {};
  // a portal's page with a layout of its own (a master-detail of visits, a grid) draws through that layout, as under the
  // shell (FIT run 152: the field adjuster's Visits, a master-detail page with no components, drew nothing)
  if (isPortal(layout)) return <PortalLayout surfaces={surfaces} render={id => (ownLayouts[id] ? <PageLayoutView layout={ownLayouts[id]} render={render} /> : render(id))} layout={layout} title={title} lede={lede} />;
  if ((shell && typeof shell === 'object') || Object.keys(ownLayouts).length || isPageLayout(layout)) {
    // a shell whose own nav is absent takes the navigation the options carry (a v2 host's tabs or rail)
    const spec: ShellSpec = { ...(shell ?? {}), nav: shell?.nav ?? (navigation && navigation.pages.length ? { kind: navigation.kind, pages: navigation.pages } : undefined) };
    return <Shell surfaces={surfaces} render={render} shell={spec} layout={isPageLayout(layout) ? layout : undefined} pageLayouts={ownLayouts} />;
  }
  if (layout?.kind === 'geo' && layout.map) return <GeoPages surfaces={surfaces} render={render} layout={{ ...layout, windows: Array.isArray(layout.windows) ? layout.windows : [] }} title={title} lede={lede} persist={persist} />;
  if (layout?.kind === 'conversation' && layout.chat && layout.areas?.length) return <LazyLayout kind="conversation" surfaces={surfaces} render={render} layout={layout} title={title} lede={lede} />;
  if (layout?.kind === 'workspace' && layout.chat?.page && layout.details?.areas?.length) return <LazyLayout kind="workspace" surfaces={surfaces} render={render} layout={layout} title={title} lede={lede} persist={persist} />;
  if (layout?.kind === 'split' && layout.panes.length >= 2) return <LazyLayout kind="split" surfaces={surfaces} render={render} layout={layout} persist={persist} />;
  if (navigation && navigation.pages.length) return <NavigatedPages surfaces={surfaces} render={render} navigation={navigation} />;
  return <>{surfaces.map(s => <div key={s} className="as-page-stacked">{render(s)}</div>)}</>;
}

function NavigatedPages({ surfaces, render, navigation }: { surfaces: readonly string[]; render(id: string): ReactNode; navigation: Navigation }) {
  const pages = navigation.pages;
  const [current, setCurrent] = useState(() => currentPage(pages, fromHash()));
  useEffect(() => {
    const onHash = () => setCurrent(currentPage(pages, fromHash()));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [JSON.stringify(pages)]); // eslint-disable-line react-hooks/exhaustive-deps
  const tabs = useRef<Array<HTMLElement | null>>([]);
  const go = (page: string, focus = false) => {
    setCurrent(page);
    if (typeof history !== 'undefined' && typeof location !== 'undefined') history.replaceState(null, '', '#page=' + encodeURIComponent(page));
    if (focus) tabs.current[pages.findIndex(p => p.page === page)]?.focus();
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const next: Record<string, number> = navigation.kind === 'tabs' ? { ArrowRight: 1, ArrowLeft: -1 } : { ArrowDown: 1, ArrowUp: -1 };
    const step = next[e.key];
    if (step) { e.preventDefault(); go(pages[(i + step + pages.length) % pages.length].page, true); }
    else if (e.key === 'Home') { e.preventDefault(); go(pages[0].page, true); }
    else if (e.key === 'End') { e.preventDefault(); go(pages[pages.length - 1].page, true); }
  };
  const rest = surfaces.filter(s => !pages.some(p => p.page === s));
  const panel = (p: NavPage) => (
    <section key={p.page} id={'as-page-' + p.page} className="as-page" role={navigation.kind === 'tabs' ? 'tabpanel' : undefined} aria-label={p.title ?? p.page}
      hidden={p.page !== current} data-page={p.page}>
      {render(p.page)}
    </section>
  );
  if (navigation.kind === 'tabs') {
    return (
      <div className="as-pages as-pages-tabs">
        <div role="tablist" className="as-tabs" aria-label="Pages">
          {pages.map((p, i) => (
            <button key={p.page} ref={el => { tabs.current[i] = el; }} type="button" role="tab" aria-selected={p.page === current} aria-controls={'as-page-' + p.page}
              tabIndex={p.page === current ? 0 : -1} className={p.page === current ? 'as-tab current' : 'as-tab'} onClick={() => go(p.page)} onKeyDown={e => onKey(e, i)}>
              <Icon name={p.icon} />{p.title ?? p.page}
            </button>
          ))}
        </div>
        {pages.map(panel)}
        {rest.map(s => <div key={s} className="as-page-stacked">{render(s)}</div>)}
      </div>
    );
  }
  return (
    <div className="as-pages as-pages-rail">
      <nav className="as-rail" aria-label="Pages">
        <ul>
          {pages.map((p, i) => (
            <li key={p.page}>
              <a ref={el => { tabs.current[i] = el; }} href={'#page=' + encodeURIComponent(p.page)} aria-current={p.page === current ? 'page' : undefined}
                className={p.page === current ? 'as-rail-item current' : 'as-rail-item'} onClick={e => { e.preventDefault(); go(p.page); }} onKeyDown={e => onKey(e, i)}>
                <Icon name={p.icon} />{p.title ?? p.page}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="as-rail-pages">{pages.map(panel)}{rest.map(s => <div key={s} className="as-page-stacked">{render(s)}</div>)}</div>
    </div>
  );
}
