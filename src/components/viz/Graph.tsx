/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-viz/Graph, deprecated (GraphView replaces it): nodes and edges bound to the data model. Its drawing is
// ../../viz/deprecated/graph.tsx, in the chunk of the deprecated components, loaded the first time one draws
// (../../viz/deprecated/load.tsx); until then the graph's place shows a loading status.
import { define } from '../../renderer/implementation';
import type { GraphProps } from '../../generated/props';
import { Pending, useDeprecatedViews } from '../../viz/deprecated/load';

export const Graph = define<GraphProps>('Graph', ({ props, ctx }) => {
  const { views, failed } = useDeprecatedViews();
  if (!views) return <Pending component="Graph" what="graph" failed={failed} />;
  return <views.GraphV1View props={props} ctx={ctx} />;
});
