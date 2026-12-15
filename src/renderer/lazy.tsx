/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// A drawing loaded on first use, from a chunk of its own: the conversation, workspace and split layouts
// (../frame/layout-views), the heatmap (../viz/HeatmapView) and the file tree (../files/tree-view). The exported
// component is a small wrapper: the first one a page draws loads the chunk and shows a loading status
// (../viz/deprecated/load's Pending) until it arrives; once loaded, every wrapper draws at once. A page may load a chunk
// ahead with its loader. The deprecated Chart, Map and Graph follow the same pattern in ../viz/deprecated/load.
import { useEffect, useState } from 'react';

export interface LazyModule<M> {
  /** Loads the module; resolves at once when it is loaded. A failed load is tried again on the next call. */
  load(): Promise<M>;
  /** The module, or nothing until it loads (the component re-renders when it does); failed is true when the load failed. */
  use(): { views?: M; failed: boolean };
}

/** A module loaded on first use. `load` must call import() with a literal path, so the bundler splits it out. */
export function lazyModule<M>(load: () => Promise<M>): LazyModule<M> {
  let views: M | undefined;
  let pending: Promise<M> | undefined;
  const get = (): Promise<M> => {
    if (views) return Promise.resolve(views);
    pending ??= load().then(m => (views = m), e => { pending = undefined; throw e; });
    return pending;
  };
  const use = () => {
    const [v, setV] = useState<M | undefined>(views);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
      if (v) return undefined;
      let alive = true;
      void get().then(m => { if (alive) setV(m); }, () => { if (alive) setFailed(true); });
      return () => { alive = false; };
    }, [v]);
    return { views: v, failed };
  };
  return { load: get, use };
}
