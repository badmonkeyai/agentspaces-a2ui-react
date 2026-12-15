/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// agentspaces-viz/Map, deprecated (GeoMap replaces it): layers over the surface's data on a map. Its drawing is
// ../../viz/deprecated/map.tsx, in the chunk of the deprecated components, loaded the first time one draws
// (../../viz/deprecated/load.tsx); until then the map's place shows a loading status.
import { define } from '../../renderer/implementation';
import type { MapProps } from '../../generated/props';
import { Pending, useDeprecatedViews } from '../../viz/deprecated/load';

export const Map = define<MapProps>('Map', ({ props, ctx }) => {
  const { views, failed } = useDeprecatedViews();
  if (!views) return <Pending component="Map" what="map" failed={failed} />;
  return <views.MapView props={props} ctx={ctx} />;
});
