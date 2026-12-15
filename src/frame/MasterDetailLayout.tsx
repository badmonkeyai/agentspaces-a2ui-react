/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The master-detail layout: a list beside a dossier. The master's surface sets the selection (a page value, by default
// /_page/selectedId, which a row's setValue writes); the detail's surface shows what is selected. Three modes:
//   split   the two side by side, the detail saying emptyDetail until something is selected
//   drawer  the master alone, the detail sliding over it as a dialog while something is selected
//   auto    split where the layout is 960 px wide or more, drawer below (the layout's own width, not the window's)
// A drawer takes the focus when it opens (its close button), keeps Tab inside it, closes on Escape or its close button,
// clears the selection as it closes, and gives the focus back to where it was. Both surfaces stay mounted.
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { PAGE_PATH, pageGet, pageSet, pageSubscribe } from '../renderer/implementation';
import { useWidth } from './size';

export interface MasterDetailSpec {
  kind: 'master-detail';
  master: string;
  detail: string;
  mode?: 'split' | 'drawer' | 'auto';
  /** The master's width in split mode: a share such as 38% or a length such as 320px. */
  masterSize?: string | number;
  /** The page value that holds the selection; /_page/selectedId by default. */
  selectionPath?: string;
  /** What the detail says while nothing is selected. */
  emptyDetail?: string;
  /** Names for the two regions (their pages' titles). */
  masterLabel?: string;
  detailLabel?: string;
}

/** The width from which auto mode draws the two side by side. */
export const MASTER_DETAIL_SPLIT_PX = 960;

/** The selection's pointer: the design's when it is a page value, else /_page/selectedId. */
export function selectionPathOf(spec: Pick<MasterDetailSpec, 'selectionPath'>): string {
  const p = spec.selectionPath;
  return typeof p === 'string' && p.startsWith(PAGE_PATH) && p.length > PAGE_PATH.length ? p : PAGE_PATH + 'selectedId';
}

/** The master's width as CSS: a share or a length the design gave, else 38%. */
export function masterSizeOf(size: unknown): string {
  if (typeof size === 'number' && size > 0) return size <= 1 ? `${Math.round(size * 100)}%` : `${Math.round(size)}px`;
  return typeof size === 'string' && /^\d{1,4}(\.\d+)?(%|px|rem)$/.test(size) ? size : '38%';
}

const selected = (v: unknown) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length);

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function MasterDetailLayout({ layout, render }: { layout: MasterDetailSpec; render(surfaceId: string): ReactNode }) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const width = useWidth(host);
  const mode = layout.mode === 'split' || layout.mode === 'drawer' ? layout.mode : width >= MASTER_DETAIL_SPLIT_PX || width === 0 ? 'split' : 'drawer';
  const path = selectionPathOf(layout);
  const [selection, setSelection] = useState<unknown>(() => pageGet(path));
  useEffect(() => { setSelection(pageGet(path)); return pageSubscribe(path, setSelection); }, [path]);
  const open = selected(selection);
  const drawer = useRef<HTMLDivElement | null>(null);
  const close = useRef<HTMLButtonElement | null>(null);
  const before = useRef<Element | null>(null);
  const drawerOpen = mode === 'drawer' && open;
  // the drawer takes the focus as it opens, and gives it back as it closes
  useEffect(() => {
    if (!drawerOpen) return undefined;
    before.current = typeof document === 'undefined' ? null : document.activeElement;
    close.current?.focus();
    return () => {
      const back = before.current as HTMLElement | null;
      if (back && typeof back.focus === 'function' && back.isConnected) back.focus();
    };
  }, [drawerOpen]);
  const dismiss = () => pageSet(path, undefined);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dismiss(); return; }
    if (e.key !== 'Tab' || !drawer.current) return;
    const all = [...drawer.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => !el.closest('[hidden]'));
    if (!all.length) return;
    const first = all[0]; const last = all[all.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  const detailLabel = layout.detailLabel || layout.detail;
  const style = { '--as-md-master': masterSizeOf(layout.masterSize) } as CSSProperties;
  return (
    <div ref={setHost} className={`as-md as-md-${mode}${drawerOpen ? ' drawer-open' : ''}`} style={style} data-mode={mode}>
      <div className="as-md-master" role="group" aria-label={layout.masterLabel || layout.master} data-page={layout.master} inert={drawerOpen ? true : undefined}>
        <h2 className="as-visually-hidden">{layout.masterLabel || layout.master}</h2>
        {render(layout.master)}
      </div>
      {mode === 'split' ? (
        <div className="as-md-detail" role="group" aria-label={detailLabel} data-page={layout.detail}>
          <h2 className="as-visually-hidden">{detailLabel}</h2>
          {open ? null : <p className="as-md-empty">{layout.emptyDetail || 'Select an item to see it here.'}</p>}
          <div hidden={!open}>{render(layout.detail)}</div>
        </div>
      ) : (
        <>
          {drawerOpen ? <div className="as-md-scrim" aria-hidden="true" onClick={dismiss} /> : null}
          <div ref={drawer} className="as-md-sheet" role="dialog" aria-modal="true" aria-label={detailLabel} hidden={!drawerOpen} data-page={layout.detail} onKeyDown={onKey}>
            <div className="as-md-drawer-bar">
              <h2 className="as-md-drawer-title">{detailLabel}</h2>
              <button ref={close} type="button" className="bma-btn as-md-close" onClick={dismiss}>Close</button>
            </div>
            <div className="as-md-drawer-body">{render(layout.detail)}</div>
          </div>
        </>
      )}
    </div>
  );
}
