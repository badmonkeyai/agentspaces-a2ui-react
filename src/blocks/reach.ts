/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// A block's scroll box (a code block's pre, a graph's or a table's frame) scrolls when its content is wider than the
// answer, and a scrolling region needs a keyboard way in (WCAG 2.1.1; axe scrollable-region-focusable, found by the
// gallery at 375 px once the blocks' examples joined it, 2026-12-15). As a split's overflowing pane does, the box becomes a
// named group in the tab order while it overflows (a group, not a region: two blocks may be named alike, and a landmark's
// name must be unique), and gives that up when its content fits again.
import { useEffect, useRef } from 'react';

export function useReach<T extends HTMLElement>(label: string) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const judge = () => {
      const scrolls = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
      if (scrolls) {
        el.setAttribute('tabindex', '0');
        el.setAttribute('role', 'group');
        el.setAttribute('aria-label', label);
      } else if (el.hasAttribute('tabindex')) {
        el.removeAttribute('tabindex');
        el.removeAttribute('role');
        el.removeAttribute('aria-label');
      }
    };
    judge();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const seen = new ResizeObserver(judge);
    seen.observe(el);
    if (el.firstElementChild) seen.observe(el.firstElementChild);
    return () => seen.disconnect();
  });
  return ref;
}
