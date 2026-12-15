/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// Visualize's heatmap draws from a chunk of its own (./HeatmapView), loaded the first time a page draws one, or ahead by a
// page that calls loadHeatmap; until it arrives the heatmap's place shows a loading status a screen reader announces.
import type { Ctx } from '../renderer/implementation';
import { lazyModule } from '../renderer/lazy';
import { Pending } from './deprecated/load';
import type { VisualizeProps } from '../generated/props';

const heatmap = lazyModule(() => import('./HeatmapView'));

/** Loads the heatmap's drawing ahead; resolves at once when it is loaded. */
export const loadHeatmap = heatmap.load;

/** The drawing of Visualize mark: heatmap, once its chunk loads (./HeatmapView has the drawing). */
export function HeatmapView(p: { props: VisualizeProps; ctx: Ctx; rows: readonly Record<string, unknown>[]; state?: 'loading' | 'error'; path?: string }) {
  const { views, failed } = heatmap.use();
  return views ? <views.HeatmapView {...p} /> : <Pending component="Visualize" what="heatmap" failed={failed} />;
}
