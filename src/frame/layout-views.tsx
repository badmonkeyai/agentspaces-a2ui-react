/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The drawings of the conversation, workspace and split layouts (./Pages), a chunk of their own a page loads the first
// time it draws one of them (loadLayouts): the main entry keeps Pages, the navigation, the shell and the geo layout.
import { createElement, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useBarClaim } from './frame';
import { useNarrowerThan } from './size';
import { defineSplit } from '../elements/split';
import { Icon } from './icons';
import { kickerOf } from './geo';
import { bannerOf, currentPage, fromHash, workspaceWidth, WORKSPACE_NARROW, WORKSPACE_WIDTHS } from './page-parts';
import type { ConversationLayout, NavPage, SplitLayout, WorkspaceLayout } from './Pages';

export function LayoutPages({ surfaces, render, layout, persist }: { surfaces: readonly string[]; render(id: string): ReactNode; layout: SplitLayout; persist?: string }) {
  defineSplit();
  const panes = layout.panes.slice(0, 3);
  const rest = surfaces.filter(s => !panes.some(p => p.page === s));
  return (
    <>
      {createElement('agentspaces-split', { class: 'as-split as-page-split', persist: persist ? 'layout/' + persist : undefined,
        panes: JSON.stringify(panes.map(p => ({ id: p.page, size: p.size, min: p.min ?? 0, collapsible: Boolean(p.collapsible), label: p.page }))) },
      panes.map((p, i) => <div key={p.page} slot={'pane-' + i} className="as-split-pane" role="group" aria-label={p.page} data-page={p.page}>{render(p.page)}</div>))}
      {rest.map(s => <div key={s} className="as-page-stacked">{render(s)}</div>)}
    </>
  );
}

/**
 * The conversation (2026-11-11): one top bar (the title, the lede, the areas as tabs, the page's tools: it claims the
 * frame's bar as a TitleBar does), the chat's surface on the left growing down the page, and the current area's surface
 * on the right, sticky under the bar. The chat stays the same across areas; the current area is in #page=. Below 900 px
 * the halves stack, the chat first. A new line of the chat brings its message box back into view. A banner draws above
 * the bar and again under the body (AF-18). The title is the page's h1 (D-F11), so a screen reader's outline starts at
 * the app.
 */
export function ConversationPages({ surfaces, render, layout, title, lede }: { surfaces: readonly string[]; render(id: string): ReactNode; layout: ConversationLayout; title?: string; lede?: string }) {
  const areas = layout.areas;
  const pages: NavPage[] = areas.map(a => ({ page: a.page, title: a.label, icon: a.icon }));
  const [current, setCurrent] = useState(() => currentPage(pages, fromHash()));
  useEffect(() => {
    const onHash = () => setCurrent(currentPage(pages, fromHash()));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [JSON.stringify(pages)]); // eslint-disable-line react-hooks/exhaustive-deps
  const { held, tools } = useBarClaim();
  const tabs = useRef<Array<HTMLElement | null>>([]);
  const chat = useRef<HTMLElement | null>(null);
  const go = (page: string, focus = false) => {
    setCurrent(page);
    if (typeof history !== 'undefined') history.replaceState(null, '', '#page=' + encodeURIComponent(page));
    if (focus) tabs.current[pages.findIndex(p => p.page === page)]?.focus();
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const step = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    if (step) { e.preventDefault(); go(pages[(i + step + pages.length) % pages.length].page, true); }
    else if (e.key === 'Home') { e.preventDefault(); go(pages[0].page, true); }
    else if (e.key === 'End') { e.preventDefault(); go(pages[pages.length - 1].page, true); }
  };
  // the thread grows down the page: a new line brings the message box back into view (never when the person scrolled up)
  useEffect(() => {
    const el = chat.current;
    if (!el || typeof MutationObserver === 'undefined') return undefined;
    let atEnd = true;
    const onScroll = () => { atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 160; };
    window.addEventListener('scroll', onScroll, { passive: true });
    const seen = new MutationObserver(() => {
      if (!atEnd) return;
      const box = el.querySelector('form') ?? el.lastElementChild;
      box?.scrollIntoView?.({ block: 'nearest' });
    });
    seen.observe(el, { childList: true, subtree: true });
    return () => { seen.disconnect(); window.removeEventListener('scroll', onScroll); };
  }, []);
  const size = typeof layout.size === 'number' && layout.size >= 0.2 && layout.size <= 0.6 ? layout.size : 0.4;
  const rest = surfaces.filter(s => s !== layout.chat && !areas.some(a => a.page === s));
  return (
    <div className="as-conversation" style={{ '--as-chat-size': `${Math.round(size * 100)}%` } as CSSProperties}>
      {bannerOf(layout.banner, 'top')}
      <header className="as-conversation-bar">
        <div className="as-conversation-title">
          {kickerOf(layout.kicker)}
          <h1 className="as-conversation-name">{title ?? ''}</h1>
          {lede ? <span className="as-conversation-lede">{lede}</span> : null}
        </div>
        {areas.length > 1 ? (
          <div role="tablist" className="as-conversation-areas" aria-label="Areas">
            {pages.map((p, i) => (
              <button key={p.page} ref={b => { tabs.current[i] = b; }} type="button" role="tab" aria-selected={p.page === current} aria-controls={'as-area-' + p.page}
                tabIndex={p.page === current ? 0 : -1} className={p.page === current ? 'as-area-tab current' : 'as-area-tab'} onClick={() => go(p.page)} onKeyDown={e => onKey(e, i)}>
                <Icon name={p.icon} />{p.title}
              </button>
            ))}
          </div>
        ) : null}
        {held ? <span className="as-conversation-tools">{tools}</span> : null}
      </header>
      <div className="as-conversation-body">
        <section ref={chat} className="as-conversation-chat" aria-label="Chat" data-page={layout.chat}>{render(layout.chat)}</section>
        <section className="as-conversation-area" aria-label={pages.find(p => p.page === current)?.title ?? 'Area'}>
          {pages.map(p => (
            <div key={p.page} id={'as-area-' + p.page} role={areas.length > 1 ? 'tabpanel' : undefined} hidden={p.page !== current} data-page={p.page}>{render(p.page)}</div>
          ))}
          {rest.map(s => <div key={s} className="as-page-stacked">{render(s)}</div>)}
        </section>
      </div>
      {bannerOf(layout.banner, 'foot')}
    </div>
  );
}

interface WorkspaceKept { menu?: number; details?: number; menuClosed?: boolean; detailsClosed?: boolean }

const readKept = (k?: string): WorkspaceKept => {
  if (!k) return {};
  try { const v = JSON.parse(localStorage.getItem('layout/' + k) ?? '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
};
const writeKept = (k: string | undefined, v: WorkspaceKept) => { if (!k) return; try { localStorage.setItem('layout/' + k, JSON.stringify(v)); } catch { /* no storage: the sizes last the page */ } };

/** A column's edge a person drags, or moves with the arrow keys (16 px a press, Home and End to the bounds), to resize it. */
function Divider({ label, width, bounds, side, onWidth }: { label: string; width: number; bounds: readonly [number, number]; side: 'left' | 'right'; onWidth(w: number, done: boolean): void }) {
  const clamp = (w: number) => Math.min(bounds[1], Math.max(bounds[0], Math.round(w)));
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const startX = e.clientX; const start = width;
    const el = e.currentTarget; el.setPointerCapture?.(e.pointerId);
    const move = (m: PointerEvent) => onWidth(clamp(start + (side === 'left' ? m.clientX - startX : startX - m.clientX)), false);
    const up = (u: PointerEvent) => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); onWidth(clamp(start + (side === 'left' ? u.clientX - startX : startX - u.clientX)), true); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
  };
  const onKey = (e: KeyboardEvent) => {
    const grow = side === 'left' ? { ArrowRight: 16, ArrowLeft: -16 } : { ArrowLeft: 16, ArrowRight: -16 };
    const step = (grow as Record<string, number>)[e.key];
    if (step) { e.preventDefault(); onWidth(clamp(width + step), true); }
    else if (e.key === 'Home') { e.preventDefault(); onWidth(bounds[0], true); }
    else if (e.key === 'End') { e.preventDefault(); onWidth(bounds[1], true); }
  };
  return <div className={'as-workspace-divider as-workspace-divider-' + side} role="separator" aria-orientation="vertical" aria-label={label} tabIndex={0}
    aria-valuenow={width} aria-valuemin={bounds[0]} aria-valuemax={bounds[1]} onPointerDown={onPointerDown} onKeyDown={onKey} />;
}

/**
 * The workspace: one bar with the app's title and the buttons that show or hide the
 * menu and the details, then three columns that each scroll on their own: the menu's surface on the left, the chat's
 * in the centre (a new line brings its end into view unless the person scrolled up), and the details on the right with
 * the areas as tabs (the current one in #page=). A person resizes the menu and the details by their edges and closes
 * either from the bar; with a persist key the browser keeps the widths and what is closed. Where the workspace is 900 px
 * wide or less (its own width: it fills its container, never the window) the chat takes
 * the page and the menu and the details open over it as drawers, which Escape closes. Every surface stays mounted.
 */
export function WorkspacePages({ surfaces, render, layout, title, lede, persist }: { surfaces: readonly string[]; render(id: string): ReactNode; layout: WorkspaceLayout; title?: string; lede?: string; persist?: string }) {
  const areas = layout.details.areas;
  const pages: NavPage[] = areas.map(a => ({ page: a.page, title: a.label, icon: a.icon }));
  const [current, setCurrent] = useState(() => currentPage(pages, fromHash()));
  useEffect(() => {
    const onHash = () => setCurrent(currentPage(pages, fromHash()));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [JSON.stringify(pages)]); // eslint-disable-line react-hooks/exhaustive-deps
  const kept0 = readKept(persist);
  const [kept, setKept] = useState<WorkspaceKept>(kept0);
  const [menuW, setMenuW] = useState(() => workspaceWidth('menu', kept0.menu ?? layout.menu?.size));
  const [detailsW, setDetailsW] = useState(() => workspaceWidth('details', kept0.details ?? layout.details.size));
  // narrow by the workspace's own width, not the window's, so it reads the same in a preview or an MCP App's frame
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const narrow = useNarrowerThan(root, WORKSPACE_NARROW + 1);
  const [drawer, setDrawer] = useState<'' | 'menu' | 'details'>('');
  const { held, tools } = useBarClaim();
  const tabs = useRef<Array<HTMLElement | null>>([]);
  const chat = useRef<HTMLElement | null>(null);
  const keep = (next: WorkspaceKept) => { const v = { ...kept, ...next }; setKept(v); writeKept(persist, v); };
  const menu = layout.menu?.page ? layout.menu : undefined;
  const menuClosable = menu ? menu.collapsible !== false : false;
  const detailsClosable = layout.details.collapsible !== false;
  const menuShown = menu ? (narrow ? drawer === 'menu' : !(menuClosable && kept.menuClosed)) : false;
  const detailsShown = narrow ? drawer === 'details' : !(detailsClosable && kept.detailsClosed);
  const toggle = (which: 'menu' | 'details') => {
    if (narrow) { setDrawer(d => (d === which ? '' : which)); return; }
    keep(which === 'menu' ? { menuClosed: menuShown } : { detailsClosed: detailsShown });
  };
  const go = (page: string, focus = false) => {
    setCurrent(page);
    if (typeof history !== 'undefined') history.replaceState(null, '', '#page=' + encodeURIComponent(page));
    if (focus) tabs.current[pages.findIndex(p => p.page === page)]?.focus();
  };
  const onTabKey = (e: KeyboardEvent, i: number) => {
    const step = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    if (step) { e.preventDefault(); go(pages[(i + step + pages.length) % pages.length].page, true); }
    else if (e.key === 'Home') { e.preventDefault(); go(pages[0].page, true); }
    else if (e.key === 'End') { e.preventDefault(); go(pages[pages.length - 1].page, true); }
  };
  useEffect(() => {
    if (!drawer) return undefined;
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setDrawer(''); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);
  // the chat's own scroll: a new line brings its end into view, never when the person scrolled up
  useEffect(() => {
    const el = chat.current;
    if (!el || typeof MutationObserver === 'undefined') return undefined;
    let atEnd = true;
    const onScroll = () => { atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 120; };
    el.addEventListener('scroll', onScroll, { passive: true });
    const seen = new MutationObserver(() => { if (atEnd) el.scrollTop = el.scrollHeight; });
    seen.observe(el, { childList: true, subtree: true });
    return () => { seen.disconnect(); el.removeEventListener('scroll', onScroll); };
  }, []);
  const rest = surfaces.filter(s => s !== layout.chat.page && s !== menu?.page && !areas.some(a => a.page === s));
  const classes = ['as-workspace', narrow ? 'narrow' : '', menuShown ? 'menu-shown' : '', detailsShown ? 'details-shown' : '', drawer ? 'drawer-open' : ''].filter(Boolean).join(' ');
  const style = { '--as-ws-menu': (menuShown && !narrow ? menuW : 0) + 'px', '--as-ws-details': (detailsShown && !narrow ? detailsW : 0) + 'px' } as CSSProperties;
  return (
    <div ref={setRoot} className={classes} style={style}>
      {bannerOf(layout.banner, 'top')}
      <header className="as-workspace-bar">
        {menu && (menuClosable || narrow) ? (
          <button type="button" className="bma-btn as-workspace-toggle" aria-expanded={menuShown} aria-controls="as-workspace-menu" onClick={() => toggle('menu')}>
            <Icon name="list" />{menuShown ? 'Hide menu' : 'Menu'}
          </button>
        ) : null}
        <div className="as-workspace-title">
          {kickerOf(layout.kicker)}
          <h1 className="as-workspace-name">{title ?? ''}</h1>
          {lede ? <span className="as-workspace-lede">{lede}</span> : null}
        </div>
        {held ? <span className="as-workspace-tools">{tools}</span> : null}
        {detailsClosable || narrow ? (
          <button type="button" className="bma-btn as-workspace-toggle" aria-expanded={detailsShown} aria-controls="as-workspace-details" onClick={() => toggle('details')}>
            <Icon name="window" />{detailsShown ? 'Hide details' : 'Details'}
          </button>
        ) : null}
      </header>
      <div className="as-workspace-body">
        {menu ? (
          <aside id="as-workspace-menu" className="as-workspace-menu" aria-label="Menu" hidden={!menuShown} data-page={menu.page}>{render(menu.page)}</aside>
        ) : null}
        {menu && menuShown && !narrow ? <Divider label="Resize the menu" width={menuW} bounds={[WORKSPACE_WIDTHS.menu[1], WORKSPACE_WIDTHS.menu[2]]} side="left"
          onWidth={(w, done) => { setMenuW(w); if (done) keep({ menu: w }); }} /> : null}
        <section ref={chat} className="as-workspace-chat" aria-label="Chat" data-page={layout.chat.page}>{render(layout.chat.page)}</section>
        {detailsShown && !narrow ? <Divider label="Resize the details" width={detailsW} bounds={[WORKSPACE_WIDTHS.details[1], WORKSPACE_WIDTHS.details[2]]} side="right"
          onWidth={(w, done) => { setDetailsW(w); if (done) keep({ details: w }); }} /> : null}
        <aside id="as-workspace-details" className="as-workspace-details" aria-label="Details" hidden={!detailsShown}>
          {areas.length > 1 ? (
            <div role="tablist" className="as-workspace-areas" aria-label="Details">
              {pages.map((p, i) => (
                <button key={p.page} ref={b => { tabs.current[i] = b; }} type="button" role="tab" aria-selected={p.page === current} aria-controls={'as-area-' + p.page}
                  tabIndex={p.page === current ? 0 : -1} className={p.page === current ? 'as-area-tab current' : 'as-area-tab'} onClick={() => go(p.page)} onKeyDown={e => onTabKey(e, i)}>
                  <Icon name={p.icon} />{p.title}
                </button>
              ))}
            </div>
          ) : null}
          <div className="as-workspace-area" aria-label={pages.find(p => p.page === current)?.title ?? 'Area'}>
            {pages.map(p => (
              <div key={p.page} id={'as-area-' + p.page} role={areas.length > 1 ? 'tabpanel' : undefined} hidden={p.page !== current} data-page={p.page}>{render(p.page)}</div>
            ))}
            {rest.map(s => <div key={s} className="as-page-stacked">{render(s)}</div>)}
          </div>
        </aside>
        {narrow && drawer ? <div className="as-workspace-scrim" aria-hidden="true" onClick={() => setDrawer('')} /> : null}
      </div>
      {bannerOf(layout.banner, 'foot')}
    </div>
  );
}

