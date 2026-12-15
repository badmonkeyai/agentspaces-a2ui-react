/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-viz/Chart, deprecated (Visualize replaces it): one chart of one kind over series bound to the data model.
// Its drawing is ../../viz/deprecated/chart.tsx, in the chunk of the deprecated components, loaded the first time one draws
// (../../viz/deprecated/load.tsx); until then the chart's place shows a loading status.
import { define } from '../../renderer/implementation';
import type { ChartProps } from '../../generated/props';
import { Pending, useDeprecatedViews } from '../../viz/deprecated/load';

export const Chart = define<ChartProps>('Chart', ({ props, ctx }) => {
  const { views, failed } = useDeprecatedViews();
  if (!views) return <Pending component="Chart" what="chart" failed={failed} />;
  return <views.ChartView props={props} ctx={ctx} />;
});

/** The bar mark, now with the scales (Visualize draws its bars with it); kept here for imports of this module. */
export { bar } from '../../viz/scale';
