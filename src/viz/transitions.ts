/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// When a map layer animates its points' positions (./map-adapter), kept apart from the map's libraries so the rule is
// part of the main entry and its tests.
/**
 * The most points a layer animates from their previous positions (GeoMap.transition), and the most a whole draw does:
 * above either, the points move at once. deck.gl starts an attribute transition by reading the layer's GPU buffers back
 * synchronously, so a big layer whose data changes freezes the page (the Kismet demo audit, 2026-12-16: 1.4 to 2.6 s on
 * each replay slice over thousands of fixed points). A few hundred moving tracks still glide.
 */
export const TRANSITION_MAX_POINTS = 500;
export const TRANSITION_MAX_DRAWN = 2000;
/** Whether a layer of this many points, in a draw of this many, animates its positions. */
export function animates(layerPoints: number, drawnPoints: number): boolean {
  return layerPoints <= TRANSITION_MAX_POINTS && drawnPoints <= TRANSITION_MAX_DRAWN;
}

/**
 * Which layers have moved points, so they animate (GeoMap): a layer animates only once one of its points changed
 * position under the same key (a moving track), and then keeps animating, since turning a transition on starts it with
 * a synchronous read. A layer whose points only appear and go (stops, pins, sites) never animates: deck.gl reads its
 * GPU buffers back each time it grows. The size caps still apply (animates).
 */
export class MovingLayers {
  private readonly last = new Map<string, Map<string, string>>();
  private readonly moving = new Set<string>();
  /** Records this draw's points of a layer and says whether the layer animates now. */
  see(layer: string, points: ReadonlyArray<{ key: string; position: readonly [number, number] }>, drawnPoints: number): boolean {
    const before = this.last.get(layer);
    const now = new Map<string, string>();
    for (const p of points) {
      const at = p.position[0] + ',' + p.position[1];
      now.set(p.key, at);
      if (!this.moving.has(layer) && before && before.has(p.key) && before.get(p.key) !== at) this.moving.add(layer);
    }
    this.last.set(layer, now);
    return this.moving.has(layer) && animates(points.length, drawnPoints);
  }
}
