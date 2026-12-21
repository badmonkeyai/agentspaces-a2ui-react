/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The look and feel on the tree: a wrapper element carrying the CSS variables, and a context so a chart finds
// the categorical hues in their fixed order without reading the DOM. The wrapper's colour scheme follows the surface
// drawn, so a native select or date field matches a light-only look under a dark system setting. A look that names
// breakpoints (version 2) draws the density, type scale and radius of its wrapper's own width: mobile below 768 px,
// desktop from 768 px; a look without them draws exactly as before.
import { createContext, useContext, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { LookAndFeel, ModeTokens } from '../generated/look';
import { cssVariables, DEFAULT_LOOK, isDarkSurface, modeTokens } from './css';
import { breakpointTokens, widthClass } from './brand';
import { useWidth } from '../frame/size';

export interface LookContextValue { look: LookAndFeel; mode: 'light' | 'dark'; tokens: ModeTokens }
const LookContext = createContext<LookContextValue>({ look: DEFAULT_LOOK, mode: 'light', tokens: DEFAULT_LOOK.tokens });

export function LookAndFeelProvider({ look, mode = 'light', children }: { look?: LookAndFeel; mode?: 'light' | 'dark'; children: ReactNode }) {
  if (look?.breakpoints && typeof look.breakpoints === 'object') return <BreakpointLook look={look} mode={mode}>{children}</BreakpointLook>;
  return <Wrapper look={look} mode={mode}>{children}</Wrapper>;
}

/** The wrapper of a look with breakpoints: its tokens at its own width. */
function BreakpointLook({ look, mode, children }: { look: LookAndFeel; mode: 'light' | 'dark'; children: ReactNode }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const width = useWidth(el);
  const cls = widthClass(width);
  const sized = useMemo<LookAndFeel>(() => ({
    ...look, tokens: breakpointTokens(look.tokens, look.breakpoints, width),
    ...(look.dark?.color ? { dark: breakpointTokens(look.dark, look.breakpoints, width) } : {}),
  }), [look, cls]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Wrapper look={sized} mode={mode} width={cls} refEl={setEl}>{children}</Wrapper>;
}

function Wrapper({ look, mode, width, refEl, children }: { look?: LookAndFeel; mode: 'light' | 'dark'; width?: string; refEl?: (el: HTMLDivElement | null) => void; children: ReactNode }) {
  const value = useMemo(() => ({ look: look ?? DEFAULT_LOOK, mode, tokens: modeTokens(look, mode) }), [look, mode]);
  const style = useMemo(() => cssVariables(look, mode) as CSSProperties, [look, mode]);
  return (
    <LookContext.Provider value={value}>
      <div ref={refEl} className="bma-look" data-mode={mode} data-look={value.look.id} data-width={width} style={{ ...style, color: value.tokens.color.ink, background: value.tokens.color.surface, fontFamily: 'var(--bma-font-family)', colorScheme: isDarkSurface(value.tokens.color.surface) ? 'dark' : 'light' }}>{children}</div>
    </LookContext.Provider>
  );
}

/** The look in force: the tokens of the current mode. */
export function useLook(): LookContextValue {
  return useContext(LookContext);
}
