/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The portal's drawing, a chunk loaded on first use (./PortalLayout is the light part): the header (the brand or the
// title, the kicker, the page's tools), the navigation (under the header on a wide page, a bottom bar below 768 px of
// the portal's own width), and one scrolling column of at most maxWidth holding the hero, the current page and the
// footer. Every page stays mounted, so a page a visitor left keeps its stream and its drafts. The styles are this chunk's
// own, put on the document once when it first draws (a constructed stylesheet where the browser has them, so a page
// whose policy allows no inline style still gets them; else one style element), so a page without a portal carries none.
//
// The chunk imports nothing of the main entry: the parts it shares with it (the brand, the bar claim, the fragment, the
// width, the look) come in the kit the light part hands it, so loading the portal splits no module of the entry into a
// chunk of its own (each such split was a file more, and bytes more, at every page's start).
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { PortalKit, PortalProps } from './PortalLayout';

const BREAKPOINT_PX = 768;

/** The portal's styles. Below 768 px of its own width the navigation moves to the foot, as a bottom bar. */
export const PORTAL_CSS = `
.as-portal-host{container:as-portal/inline-size;height:100%;min-height:0;flex:1 1 auto;box-sizing:border-box}
.as-portal{display:grid;height:100%;min-height:0;box-sizing:border-box;grid-template-rows:auto auto minmax(0,1fr);grid-template-areas:"head" "nav" "body";background:var(--bma-color-surface);color:var(--bma-color-ink)}
.as-portal [hidden]{display:none!important}
.as-portal-head{grid-area:head;display:flex;align-items:center;gap:var(--bma-space-s,8px);flex-wrap:wrap;padding:calc(var(--bma-space-s,8px) + env(safe-area-inset-top,0px)) max(var(--bma-space-m,16px),env(safe-area-inset-right,0px)) var(--bma-space-s,8px) max(var(--bma-space-m,16px),env(safe-area-inset-left,0px));background:var(--as-portal-head,var(--bma-color-bar,var(--bma-color-surface)));color:var(--as-portal-head-ink,var(--bma-color-ink));border-bottom:1px solid var(--bma-color-line)}
.as-portal-title{font-weight:600;font-size:var(--bma-font-l,20px);margin:0}
.as-portal-kicker{font-size:var(--bma-font-s,14px)}
.as-portal-tools{margin-left:auto;display:flex;align-items:center;gap:var(--bma-space-s,8px)}
.as-portal-nav{grid-area:nav;background:var(--bma-color-bar,var(--bma-color-surface));border-bottom:1px solid var(--bma-color-line)}
.as-portal-nav ul{list-style:none;margin:0 auto;padding:4px max(8px,env(safe-area-inset-left,0px));display:flex;gap:2px;max-width:var(--as-portal-max,960px);box-sizing:border-box;overflow-x:auto;scrollbar-width:none}
.as-portal-link{display:flex;align-items:center;gap:6px;min-height:44px;min-width:44px;box-sizing:border-box;padding:8px 14px;border-radius:var(--bma-radius);color:var(--bma-color-ink-muted);text-decoration:none;font-size:var(--bma-font-s,14px)}
.as-portal-link:hover{color:var(--bma-color-ink);background:color-mix(in srgb,var(--bma-color-ink) 5%,transparent)}
.as-portal-link.current{color:var(--bma-color-ink);font-weight:600;box-shadow:inset 0 -2px var(--bma-color-accent)}
.as-portal-link:focus-visible{outline:2px solid var(--bma-color-accent);outline-offset:-2px}
.as-portal-body{grid-area:body;min-height:0;overflow:auto}
.as-portal-col{max-width:var(--as-portal-max,960px);margin:0 auto;box-sizing:border-box;padding:var(--bma-space-m,16px) max(var(--bma-space-m,16px),env(safe-area-inset-right,0px)) var(--bma-space-l,24px) max(var(--bma-space-m,16px),env(safe-area-inset-left,0px));display:flex;flex-direction:column;gap:var(--bma-space-m,16px)}
.as-portal-lede{margin:0;color:var(--bma-color-ink-muted)}
.as-portal-hero{border-radius:var(--bma-radius-l,6px);background:var(--bma-color-panel,transparent)}
.as-portal-foot{border-top:1px solid var(--bma-color-line);padding-top:var(--bma-space-m,16px);font-size:var(--bma-font-s,14px)}
@container as-portal (max-width:${BREAKPOINT_PX - 1}px){
.as-portal{grid-template-rows:auto minmax(0,1fr) auto;grid-template-areas:"head" "body" "nav"}
.as-portal-nav{border-bottom:0;border-top:1px solid var(--bma-color-line);padding-bottom:env(safe-area-inset-bottom,0px)}
.as-portal-nav ul{justify-content:space-around;padding:4px max(4px,env(safe-area-inset-left,0px))}
.as-portal-nav li{flex:1 1 0;min-width:44px}
.as-portal-link{flex-direction:column;justify-content:center;gap:2px;min-height:48px;padding:4px 6px;font-size:12px;line-height:14px;text-align:center}
.as-portal-link.current{box-shadow:inset 0 2px var(--bma-color-accent)}
.as-portal-tools .bma-btn,.as-portal-tools button,.as-portal-tools a{min-height:44px;min-width:44px}
}`;

let styled = false;

/** Puts the portal's styles on the document, once. */
export function ensurePortalStyles(doc: Document | undefined = typeof document === 'undefined' ? undefined : document): void {
  if (styled || !doc) return;
  styled = true;
  const Sheet = (doc.defaultView as (Window & { CSSStyleSheet?: typeof CSSStyleSheet }) | null)?.CSSStyleSheet;
  try {
    if (Sheet && 'adoptedStyleSheets' in doc && typeof Sheet.prototype.replaceSync === 'function') {
      const sheet = new Sheet();
      sheet.replaceSync(PORTAL_CSS);
      doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
      return;
    }
  } catch { /* a browser without constructed stylesheets: the style element below */ }
  const el = doc.createElement('style');
  el.setAttribute('data-as-portal', '');
  el.textContent = PORTAL_CSS;
  doc.head.appendChild(el);
}

/** The page the fragment names when it is one of the portal's, else the first. */
const pick = (pages: readonly { page: string }[], fragment: Map<string, string>) => { const p = fragment.get('page') ?? ''; return pages.some(x => x.page === p) ? p : pages[0]?.page ?? ''; };

export function PortalPages({ surfaces, render, layout, title, lede, kit }: PortalProps & { kit: PortalKit }) {
  const { Icon, Brand, useBarClaim, readFragment, setFragmentParam, useWidth, useLook, brandOf, portalPages, portalWidth } = kit;
  ensurePortalStyles();
  const pages = portalPages(layout, surfaces);
  const [current, setCurrent] = useState(() => pick(pages, readFragment()));
  const key = pages.map(p => p.page).join('\u0000');
  useEffect(() => {
    const on = () => setCurrent(pick(pages, readFragment()));
    on();
    window.addEventListener('hashchange', on);
    window.addEventListener('popstate', on);
    return () => { window.removeEventListener('hashchange', on); window.removeEventListener('popstate', on); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const links = useRef<Array<HTMLAnchorElement | null>>([]);
  const go = (page: string, focus = false) => {
    setCurrent(page);
    setFragmentParam('page', page, false);
    if (focus) links.current[pages.findIndex(p => p.page === page)]?.focus();
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
    if (step) { e.preventDefault(); go(pages[(i + step + pages.length) % pages.length].page, true); }
    else if (e.key === 'Home') { e.preventDefault(); go(pages[0].page, true); }
    else if (e.key === 'End') { e.preventDefault(); go(pages[pages.length - 1].page, true); }
  };
  const { held, tools } = useBarClaim();
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const width = useWidth(host);
  const foot = width > 0 && width < BREAKPOINT_PX;
  const { look } = useLook();
  const brand = layout.brand === true ? brandOf(look) : undefined;
  const style = { '--as-portal-max': portalWidth(layout.maxWidth) + 'px' } as CSSProperties;
  const headStyle = brand?.header ? ({ '--as-portal-head': brand.header, '--as-portal-head-ink': brand.headerInk } as CSSProperties) : undefined;
  const label = (p: { page: string; label?: string }) => p.label ?? p.page;
  const kicker = typeof layout.kicker === 'string' ? layout.kicker.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  return (
    <div className="as-portal-host" ref={setHost}>
      <div className="as-portal" style={style} data-nav={pages.length > 1 ? (foot ? 'bottom' : 'top') : 'none'} data-width={foot ? 'mobile' : 'desktop'}>
        <header className="as-portal-head" style={headStyle}>
          {layout.brand === true ? <Brand fallback={title} /> : title ? <p className="as-portal-title">{title}</p> : null}
          {kicker ? <span className="as-portal-kicker">{kicker}</span> : null}
          {held && tools ? <span className="as-portal-tools">{tools}</span> : null}
        </header>
        {pages.length > 1 ? (
          <nav className="as-portal-nav" aria-label="Pages">
            <ul>
              {pages.map((p, i) => (
                <li key={p.page}>
                  <a ref={el => { links.current[i] = el; }} href={'#page=' + encodeURIComponent(p.page)} aria-current={p.page === current ? 'page' : undefined}
                    tabIndex={p.page === current ? 0 : -1} className={p.page === current ? 'as-portal-link current' : 'as-portal-link'}
                    onClick={e => { e.preventDefault(); go(p.page); }} onKeyDown={e => onKey(e, i)}>
                    <Icon name={p.icon} /><span>{label(p)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <div className="as-portal-body">
          <div className="as-portal-col">
            {lede ? <p className="as-portal-lede">{lede}</p> : null}
            {layout.hero ? <section className="as-portal-hero" aria-label="Introduction" data-page={layout.hero}>{render(layout.hero)}</section> : null}
            {pages.map(p => (
              <section key={p.page} id={'as-page-' + p.page} className="as-page as-portal-page" aria-label={label(p)} hidden={p.page !== current} data-page={p.page}>
                {render(p.page)}
              </section>
            ))}
            {layout.footer ? <footer className="as-portal-foot" data-page={layout.footer}>{render(layout.footer)}</footer> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
