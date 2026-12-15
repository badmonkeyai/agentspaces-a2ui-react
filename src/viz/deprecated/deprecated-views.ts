/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The drawings of the deprecated agentspaces-viz components Chart, Map and Graph, one chunk a page loads the first time
// one of them draws (./load.tsx). Visualize, GraphView and GeoMap replace them; designs that
// still name them keep working, and a page that never draws one never carries them.
export { ChartView } from './chart';
export { MapView } from './map';
export { GraphV1View } from './graph';
