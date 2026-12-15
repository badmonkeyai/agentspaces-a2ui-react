/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-viz/Drawer: a panel over the surface from its side holding one child, open while the value at open is true
// (a page value such as /_page/drawer, which setValue writes, or the surface's data). It is a dialog: the close button
// takes the focus as it opens, Tab stays inside, and Escape or Close writes false and gives the focus back.
import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { define, useData } from '../../renderer/implementation';
import type { DrawerProps } from '../../generated/props';
import { useText } from './Badge';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const Drawer = define<DrawerProps>('Drawer', ({ props, ctx }) => {
  const path = typeof props.open === 'string' && props.open.startsWith('/') ? props.open : undefined;
  const open = useData<unknown>(ctx, path) === true;
  const title = useText(ctx, props.title) || 'Details';
  const box = useRef<HTMLDivElement | null>(null);
  const before = useRef<Element | null>(null);
  useEffect(() => {
    if (!open) return undefined;
    before.current = document.activeElement;
    box.current?.querySelector<HTMLElement>('.as-drawer-close')?.focus();
    return () => { const b = before.current as HTMLElement | null; if (b?.isConnected) b.focus(); };
  }, [open]);
  const close = () => { if (path) ctx.set(path, false); };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key !== 'Tab' || !box.current) return;
    const all = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (!all.length) return;
    if (e.shiftKey && document.activeElement === all[0]) { e.preventDefault(); all[all.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === all[all.length - 1]) { e.preventDefault(); all[0].focus(); }
  };
  const style = typeof props.width === 'string' ? ({ '--as-overlay-w': props.width } as CSSProperties) : undefined;
  return (
    <div className="as-drawer-host" data-component="Drawer">
      {open ? <div className="as-overlay-scrim" aria-hidden="true" onClick={close} /> : null}
      <div ref={box} className={'as-drawer as-drawer-' + (props.side === 'left' ? 'left' : 'right')} role="dialog" aria-modal="true" aria-label={title} hidden={!open} style={style} onKeyDown={onKey}>
        <div className="as-overlay-bar"><h2 className="as-overlay-title">{title}</h2><button type="button" className="bma-btn as-drawer-close as-overlay-close" onClick={close}>Close</button></div>
        <div className="as-overlay-body">{ctx.child(props.child)}</div>
      </div>
    </div>
  );
}, ['child']);
