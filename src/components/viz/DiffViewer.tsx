/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-viz/DiffViewer: two texts or two JSON documents compared, unified or side by side (../../viz/diff, a chunk
// of its own loaded the first time a DiffViewer draws, so a page without one never carries it).
import { Suspense, lazy } from 'react';
import { define } from '../../renderer/implementation';
import type { DiffViewerProps } from '../../generated/props';

const Body = lazy(() => import('../../viz/diff'));

export const DiffViewer = define<DiffViewerProps>('DiffViewer', ({ props, ctx }) => (
  <div data-component="DiffViewer"><Suspense fallback={<p className="bma-muted" aria-busy="true">Comparing…</p>}><Body props={props} ctx={ctx} /></Suspense></div>
));
