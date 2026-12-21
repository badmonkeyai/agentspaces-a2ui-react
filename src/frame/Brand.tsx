/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The look's brand as a page's header draws it (look-and-feel version 2): the mark as an image beside the title. A
// design asks for it (a shell's nav.brand, a portal's brand); the look in force supplies it (../look/brand). With no
// brand in the look, the brand is the fallback title given (the app's), or nothing.
import { useState, type CSSProperties, type ReactNode } from 'react';
import { useLook } from '../look/provider';
import { brandOf, BREAKPOINT_PX } from '../look/brand';
import { useWidth } from './size';

const ROW: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, padding: '4px 8px', fontWeight: 600 };
const MARK: CSSProperties = { height: 28, width: 'auto', maxWidth: 120, flex: '0 0 auto', objectFit: 'contain' };

/** The brand's mark and title; {@code fallback} is the title drawn when the look names no brand. */
export function Brand({ fallback, className }: { fallback?: string; className?: string }) {
  const { look } = useLook();
  const brand = brandOf(look);
  const title = brand?.title ?? fallback;
  if (!title) return null;
  const colours = brand?.header ? { background: brand.header, color: brand.headerInk } : null;
  return (
    <div className={'as-brand' + (className ? ' ' + className : '')} data-brand={brand ? 'look' : 'title'} style={colours ? { ...ROW, ...colours, borderRadius: 'var(--bma-radius)' } : ROW}>
      {/* the title beside it names the brand, so a mark whose words are the title's is not read twice */}
      {brand?.mark ? <img className="as-brand-mark" src={brand.mark.src} alt={brand.mark.alt === title ? '' : brand.mark.alt} style={MARK} decoding="async" referrerPolicy="no-referrer" /> : null}
      <span className="as-brand-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
    </div>
  );
}

/**
 * A shell's bar with the brand before its navigation (a design's shell.nav.brand): a row over tabs and a top bar, a
 * column over a rail. A rail at the page's foot (below 768 px of the shell's width) draws its navigation alone, so the
 * brand never takes a page's target from the bar; a bottom bar is never wrapped (the shell draws it alone).
 */
export function BrandBar({ kind, children }: { kind: string; children: ReactNode }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const width = useWidth(el?.closest('.as-shell-host') ?? el);
  const foot = kind === 'rail' && width > 0 && width < BREAKPOINT_PX;
  const column = kind === 'rail' && !foot;
  return (
    <div ref={setEl} className="as-shell-nav as-brand-bar" data-brand-shown={foot ? 'false' : 'true'}
      style={{ display: 'flex', flexDirection: column ? 'column' : 'row', alignItems: column ? 'stretch' : 'center', minWidth: 0, background: 'var(--bma-color-bar, var(--bma-color-surface))', ...(foot ? { borderTop: '1px solid var(--bma-color-line)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' } : {}) }}>
      {foot ? null : <Brand />}
      <div style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column' }}>{children}</div>
    </div>
  );
}
