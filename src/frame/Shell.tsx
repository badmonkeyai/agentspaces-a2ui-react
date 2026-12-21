/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The composable shell: navigation (tabs, a rail, a top bar or a bottom bar) around pages, each page drawn whole or
// through its own layout (a grid of surfaces, or a master beside its detail), overlays (a drawer or a modal over the
// page) the client functions open, and the URL state the design names. The rail becomes a bottom bar where the shell is
// narrower than 768 px (the stylesheet's as-shell container query; no script measures it). Every part sizes itself to
// the shell's box, which sizes itself to its container: nothing is fixed to the window, so the shell draws the same full
// page, in a studio's preview and in an MCP App's frame.
//
// The pages the navigation names are drawn in place and stay mounted, so a page a person left keeps its stream. A page
// a layout composes (a grid's area, a master or a detail) is drawn by that layout only. Any other surface is drawn when
// a client function opens it (openPage, openOverlay), and stays mounted from then on.
//
// An app-level grid or master-detail under navigation is the layout of every page that has no layout of its own. It is
// drawn once, below the current page, whenever that page has none of its own, so its surfaces are mounted once and keep
// their streams as a person moves between pages. A page it composes draws inside it and nowhere else (the page's panel
// stays, empty, for its tab); a page it does not compose draws its own surface first, above the layout, so no page loses
// what it shows. A page with its own layout draws that layout alone.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from './icons';
import { GridLayout, type GridLayoutSpec } from './GridLayout';
import { MasterDetailLayout, type MasterDetailSpec } from './MasterDetailLayout';
import { readFragment, setFragmentParam, useUrlState, type UrlStateSpec } from './UrlState';
import { setPageHost, type OverlaySpec } from '../renderer/functions';
import { pageSet } from '../renderer/implementation';
import { BrandBar } from './Brand';

export interface ShellNavPage { page: string; title?: string; icon?: string }
export interface ShellNav { kind: 'tabs' | 'rail' | 'topbar' | 'bottom-bar'; pages: ShellNavPage[]; brand?: boolean }
export interface ShellSpec { nav?: ShellNav; urlState?: UrlStateSpec }
/** A layout a page may have of its own. */
export type PageLayout = GridLayoutSpec | MasterDetailSpec;
export const SHELL_NAV_KINDS = ['tabs', 'rail', 'topbar', 'bottom-bar'] as const;

export interface ShellProps {
  surfaces: readonly string[];
  render(surfaceId: string): ReactNode;
  shell?: ShellSpec;
  /** An app-level grid or master-detail: the page without navigation, and under navigation every page that has no layout of its own. */
  layout?: PageLayout;
  /** Each page's own layout, by page id. */
  pageLayouts?: Readonly<Record<string, PageLayout>>;
}

/** The surfaces a layout draws itself. */
export function composedBy(layout: PageLayout | undefined): string[] {
  if (!layout) return [];
  if (layout.kind === 'grid') return (Array.isArray(layout.areas) ? layout.areas : []).map(a => a?.surface).filter((s): s is string => typeof s === 'string' && !!s);
  if (layout.kind === 'master-detail') return [layout.master, layout.detail].filter((s): s is string => typeof s === 'string' && !!s);
  return [];
}

/** Whether a layout is one the shell draws (a grid or a master-detail). */
export function isPageLayout(l: unknown): l is PageLayout {
  const k = (l as { kind?: unknown } | null | undefined)?.kind;
  return (k === 'grid' && Array.isArray((l as GridLayoutSpec).areas)) || (k === 'master-detail' && !!(l as MasterDetailSpec).master && !!(l as MasterDetailSpec).detail);
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const PARAM = /^[A-Za-z_][A-Za-z0-9_-]{0,63}$/;

export function Shell({ surfaces, render, shell, layout, pageLayouts }: ShellProps) {
  const layouts = pageLayouts ?? {};
  const nav = shell?.nav && SHELL_NAV_KINDS.includes(shell.nav.kind) && Array.isArray(shell.nav.pages) && shell.nav.pages.length ? shell.nav : undefined;
  const pages = nav?.pages ?? [];
  const appLayout = isPageLayout(layout) ? layout : undefined;
  const composed = useMemo(() => new Set([...Object.values(layouts).flatMap(composedBy), ...composedBy(appLayout)]), [layouts, appLayout]);
  const known = (p: string) => pages.some(x => x.page === p) || Boolean(layouts[p]) || surfaces.includes(p);
  const fromFragment = () => { const p = readFragment().get('page') ?? ''; return known(p) ? p : pages[0]?.page ?? ''; };
  const [current, setCurrent] = useState(fromFragment);
  const [visited, setVisited] = useState<string[]>([]);
  const [overlays, setOverlays] = useState<OverlaySpec[]>([]);
  const [opened, setOpened] = useState<OverlaySpec[]>([]);
  const pushes = Boolean(shell?.urlState?.keys?.length);
  useUrlState(shell?.urlState);
  useEffect(() => {
    const on = () => setCurrent(fromFragment());
    window.addEventListener('hashchange', on);
    window.addEventListener('popstate', on);
    return () => { window.removeEventListener('hashchange', on); window.removeEventListener('popstate', on); };
  }, [JSON.stringify(pages), surfaces.join('\u0000')]); // eslint-disable-line react-hooks/exhaustive-deps
  const links = useRef<Array<HTMLElement | null>>([]);
  const go = (page: string, focus = false) => {
    setCurrent(page);
    if (!pages.some(p => p.page === page)) setVisited(v => (v.includes(page) ? v : [...v, page]));
    // a shell with URL state adds an entry, so Back returns to the page before; else the page changes in place
    setFragmentParam('page', page, pushes);
    if (focus) links.current[pages.findIndex(p => p.page === page)]?.focus();
  };
  // the page's shell for the client functions: openPage, openOverlay, closeOverlay
  const goRef = useRef(go);
  goRef.current = go;
  const knownRef = useRef(known);
  knownRef.current = known;
  useEffect(() => setPageHost({
    openPage: (page, params) => {
      if (!knownRef.current(page)) return false;
      for (const [k, v] of Object.entries(params ?? {})) if (PARAM.test(k)) pageSet('/_page/' + k, v);
      goRef.current(page);
      return true;
    },
    openOverlay: spec => {
      if (!knownRef.current(spec.surface)) return false;
      setOpened(o => (o.some(x => x.surface === spec.surface) ? o.map(x => (x.surface === spec.surface ? spec : x)) : [...o, spec]));
      setOverlays(o => [...o.filter(x => x.surface !== spec.surface), spec]);
      return true;
    },
    closeOverlay: () => { setOverlays(o => o.slice(0, -1)); return true; },
  }), []);
  const onKey = (e: KeyboardEvent, i: number) => {
    const vertical = nav?.kind === 'rail';
    const step = ((vertical ? { ArrowDown: 1, ArrowUp: -1 } : { ArrowRight: 1, ArrowLeft: -1 }) as Record<string, number>)[e.key];
    if (step) { e.preventDefault(); go(pages[(i + step + pages.length) % pages.length].page, true); }
    else if (e.key === 'Home') { e.preventDefault(); go(pages[0].page, true); }
    else if (e.key === 'End') { e.preventDefault(); go(pages[pages.length - 1].page, true); }
  };
  const draw = (page: string) => (layouts[page] ? <PageLayoutView layout={layouts[page]} render={render} /> : render(page));
  // under navigation: a page the app layout composes draws inside it, below its panel
  const inApp = new Set(composedBy(appLayout));
  const drawPage = (page: string) => (layouts[page] || !inApp.has(page) ? draw(page) : null);
  const top = overlays[overlays.length - 1];
  const overlayLayer = <Overlays opened={opened} top={top} shown={overlays} render={render} onClose={() => setOverlays(o => o.slice(0, -1))} />;

  if (!nav) {
    // no navigation: the app's grid or master-detail, else the surfaces in order, each through its own layout
    const loose = surfaces.filter(s => !composed.has(s));
    return (
      <div className="as-shell-host">
        <div className="as-shell as-shell-plain">
          <div className="as-shell-content" inert={top ? true : undefined}>
            {appLayout ? <PageLayoutView layout={appLayout} render={render} /> : null}
            {loose.map(s => <div key={s} className="as-page-stacked" data-page={s}>{draw(s)}</div>)}
          </div>
          {overlayLayer}
        </div>
      </div>
    );
  }
  const extra = [...new Set([...visited, ...(pages.some(p => p.page === current) ? [] : [current])])].filter(p => p && !composed.has(p));
  const tabs = nav.kind === 'tabs';
  const panel = (p: ShellNavPage) => (
    <section key={p.page} id={'as-page-' + p.page} className="as-page" role={tabs ? 'tabpanel' : undefined} aria-label={p.title ?? p.page}
      hidden={p.page !== current} data-page={p.page}>
      {drawPage(p.page)}
    </section>
  );
  // the app layout, once, shown under the current page when that page has no layout of its own (and mounted only when some page has none)
  const usesApp = (page: string) => Boolean(appLayout) && !layouts[page];
  const appShown = Boolean(current) && usesApp(current);
  const appUsed = [...pages.map(p => p.page), ...extra].some(usesApp);
  const menu = tabs ? (
    <div role="tablist" className="as-tabs as-shell-nav" aria-label="Pages">
      {pages.map((p, i) => (
        <button key={p.page} ref={el => { links.current[i] = el; }} type="button" role="tab" aria-selected={p.page === current} aria-controls={'as-page-' + p.page}
          tabIndex={p.page === current ? 0 : -1} className={p.page === current ? 'as-tab current' : 'as-tab'} onClick={() => go(p.page)} onKeyDown={e => onKey(e, i)}>
          <Icon name={p.icon} />{p.title ?? p.page}
        </button>
      ))}
    </div>
  ) : (
    <nav className={'as-shell-nav as-nav-' + nav.kind} aria-label="Pages">
      <ul>
        {pages.map((p, i) => (
          <li key={p.page}>
            <a ref={el => { links.current[i] = el; }} href={'#page=' + encodeURIComponent(p.page)} aria-current={p.page === current ? 'page' : undefined}
              className={p.page === current ? 'as-nav-item current' : 'as-nav-item'} onClick={e => { e.preventDefault(); go(p.page); }} onKeyDown={e => onKey(e, i)}>
              <Icon name={p.icon} /><span className="as-nav-label">{p.title ?? p.page}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
  // a design's nav.brand (look-and-feel version 2): the look's mark and title before the navigation; a bottom bar keeps its targets
  const bar = nav.brand === true && nav.kind !== 'bottom-bar' ? <BrandBar kind={nav.kind}>{menu}</BrandBar> : menu;
  return (
    <div className="as-shell-host">
      <div className={'as-shell as-shell-' + nav.kind}>
        {bar}
        <div className="as-shell-content" inert={top ? true : undefined}>
          {pages.map(panel)}
          {extra.map(p => <section key={p} className="as-page" aria-label={p} hidden={p !== current} data-page={p}>{drawPage(p)}</section>)}
          {appLayout && appUsed ? <div className="as-page as-page-app" data-app-layout="" hidden={!appShown}><PageLayoutView layout={appLayout} render={render} /></div> : null}
        </div>
        {overlayLayer}
      </div>
    </div>
  );
}

/** A page's own layout. */
export function PageLayoutView({ layout, render }: { layout: PageLayout; render(surfaceId: string): ReactNode }) {
  if (layout.kind === 'grid') return <GridLayout layout={layout} render={render} />;
  return <MasterDetailLayout layout={layout} render={render} />;
}

/**
 * The overlays: every surface a client function opened, the open ones shown (a drawer or a modal), the closed ones
 * kept mounted and hidden. The top one takes the focus, keeps Tab inside it and closes on Escape, giving the focus back.
 */
function Overlays({ opened, shown, top, render, onClose }: { opened: OverlaySpec[]; shown: OverlaySpec[]; top?: OverlaySpec; render(id: string): ReactNode; onClose(): void }) {
  const boxes = useRef(new Map<string, HTMLDivElement | null>());
  const before = useRef<Element | null>(null);
  const topId = top?.surface;
  useEffect(() => {
    if (!topId) return undefined;
    before.current = typeof document === 'undefined' ? null : document.activeElement;
    boxes.current.get(topId)?.querySelector<HTMLElement>('.as-overlay-close')?.focus();
    return () => {
      const back = before.current as HTMLElement | null;
      if (back && typeof back.focus === 'function' && back.isConnected) back.focus();
    };
  }, [topId]);
  if (!opened.length) return null;
  const onKey = (e: KeyboardEvent<HTMLDivElement>, id: string) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); return; }
    const box = boxes.current.get(id);
    if (e.key !== 'Tab' || !box) return;
    const all = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => !el.closest('[hidden]'));
    if (!all.length) return;
    if (e.shiftKey && document.activeElement === all[0]) { e.preventDefault(); all[all.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === all[all.length - 1]) { e.preventDefault(); all[0].focus(); }
  };
  return (
    <>
      {top ? <div className="as-overlay-scrim" aria-hidden="true" onClick={onClose} /> : null}
      {opened.map(o => {
        const open = shown.some(s => s.surface === o.surface);
        const spec = shown.find(s => s.surface === o.surface) ?? o;
        const style = spec.width ? ({ '--as-overlay-w': spec.width } as CSSProperties) : undefined;
        return (
          <div key={o.surface} ref={el => { boxes.current.set(o.surface, el); }} className={'as-overlay as-overlay-' + spec.as} role="dialog" aria-modal="true"
            aria-label={spec.title || o.surface} hidden={!open} inert={open && spec.surface !== topId ? true : undefined} style={style} data-page={o.surface}
            onKeyDown={e => onKey(e, o.surface)}>
            <div className="as-overlay-bar">
              <h2 className="as-overlay-title">{spec.title || o.surface}</h2>
              <button type="button" className="bma-btn as-overlay-close" onClick={onClose}>Close</button>
            </div>
            <div className="as-overlay-body">{render(o.surface)}</div>
          </div>
        );
      })}
    </>
  );
}
