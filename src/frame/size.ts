/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The width a layout has: its own box's, not the window's, so a layout behaves the same full page, in a studio's
// preview and in an MCP App's frame. Where the box has no width yet (a page still laying out, a test's DOM), the
// window's width stands in.
import { useEffect, useState } from 'react';

const viewport = () => (typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 0);

/** The width of an element in pixels, following its resizes; the window's while the element has none. */
export function useWidth(el: Element | null): number {
  const read = () => (el && el.getBoundingClientRect().width > 0 ? el.getBoundingClientRect().width : viewport());
  const [width, setWidth] = useState(read);
  useEffect(() => {
    const on = () => setWidth(read());
    on();
    window.addEventListener('resize', on);
    let ro: ResizeObserver | undefined;
    if (el && typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(on); ro.observe(el); }
    return () => { window.removeEventListener('resize', on); ro?.disconnect(); };
  }, [el]); // eslint-disable-line react-hooks/exhaustive-deps
  return width;
}

/** Whether an element is narrower than {@code px} (an unknown width is not narrow). */
export function useNarrowerThan(el: Element | null, px: number): boolean {
  const w = useWidth(el);
  return w > 0 && w < px;
}
