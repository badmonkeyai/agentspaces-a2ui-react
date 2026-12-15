/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// Loads the drawings of the deprecated Chart, Map and Graph on first use (./deprecated-views.ts, a chunk of its own). The
// catalog's components (../../components/viz) are small wrappers: the first one a page draws loads the chunk and shows a loading state until
// it arrives; once loaded, every wrapper draws at once. A page may load it ahead (loadDeprecatedViews).
import { useEffect, useState } from 'react';

type Views = typeof import('./deprecated-views');
let views: Views | undefined;
let pending: Promise<Views> | undefined;

/** Loads the deprecated drawings; resolves at once when they are loaded. A failed load is tried again on the next call. */
export function loadDeprecatedViews(): Promise<Views> {
  if (views) return Promise.resolve(views);
  pending ??= import('./deprecated-views').then(m => (views = m), e => { pending = undefined; throw e; });
  return pending;
}

/** The deprecated drawings, or nothing until they load (the component re-renders when they do); failed is true when the load failed. */
export function useDeprecatedViews(): { views?: Views; failed: boolean } {
  const [v, setV] = useState<Views | undefined>(views);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (v) return;
    let alive = true;
    void loadDeprecatedViews().then(m => { if (alive) setV(m); }, () => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [v]);
  return { views: v, failed };
}

/**
 * A deprecated component's place while its drawing loads: a status a screen reader announces, with the component's
 * data-component, so a page and its tests find it; a failed load says so in the same place.
 */
export function Pending({ component, what, failed }: { component: string; what: string; failed: boolean }) {
  return (
    <div className="as-pending" data-component={component} data-state={failed ? 'failed' : 'loading'} role="status" aria-live="polite" aria-busy={!failed}>
      <span className="bma-muted bma-small">{failed ? `The ${what} could not load. Reload the page to try again.` : `Loading the ${what}…`}</span>
    </div>
  );
}
