/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-work/FlowCanvas (RMX-K-06): typed nodes from a palette joined by edges between their
// ports, on a canvas with a grid, an inspector, zoom and pan, stored as {nodes, edges} at its value. This is the light
// part the work entry carries: the canvas itself (../../work/flow) is a chunk of its own, loaded the first time a
// FlowCanvas draws, so a page without one never fetches it. Until it loads, the title and the flow's counts show,
// labelled as loading.
import { Suspense, lazy } from 'react';
import { define, useData } from '../../renderer/implementation';
import type { FlowCanvasProps } from '../../generated/props';

const Body = lazy(() => import('../../work/flow'));

export const FlowCanvas = define<FlowCanvasProps>('FlowCanvas', ({ props, ctx }) => {
  const value = useData<{ nodes?: unknown[]; edges?: unknown[] }>(ctx, props.value);
  const nodes = Array.isArray(value?.nodes) ? value!.nodes.length : 0, edges = Array.isArray(value?.edges) ? value!.edges.length : 0;
  const fallback = (
    <div className="as-flow" aria-busy="true">
      {props.title ? <h3 className="as-flow-title">{props.title}</h3> : null}
      <p className="bma-muted">Loading the canvas: {nodes} node{nodes === 1 ? '' : 's'}, {edges} connection{edges === 1 ? '' : 's'}.</p>
    </div>
  );
  return <div data-component="FlowCanvas"><Suspense fallback={fallback}><Body props={props} ctx={ctx} /></Suspense></div>;
});
