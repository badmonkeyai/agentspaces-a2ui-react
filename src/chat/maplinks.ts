/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// View on map (the Kismet demo, 2026-12-17): an agent's answer in a chat that sits in a map layout names things the map
// shows (a device, a fence, a site, a data set); each one it names gets a button that flies the map to it. The names come
// from the map's own features: a feature's label up to its first qualifier (" (", " - ", ": ", "'s ", " at ") and without a
// trailing time, kept when it is a short name (at most four words). A name found in the answer as a whole word links to
// its best feature: one whose label is the name itself, else an alert, else a line (a route), else the newest point.
// A name that stands for several areas (two polygons, as "Site 1" of two data sets) links to none, rather than a guess.
import type { Feature, FeatureLayer } from '../viz/features';

/** The most map links one answer shows. */
export const MAX_MAP_LINKS = 6;

/** The short name a feature's label leads with, or none (a sentence, a label of no name). */
export function nameOf(label: string | undefined): string | undefined {
  let s = String(label ?? '').trim();
  if (!s) return undefined;
  const cut = [' (', ' - ', ': ', "'s ", ' at '].map(c => s.indexOf(c)).filter(i => i > 0);
  if (cut.length) s = s.slice(0, Math.min(...cut));
  s = s.replace(/\s+\d{1,2}:\d{2}(:\d{2})?$/, '').trim();   // "Device EU 14:17": a stop's time
  if (s.length < 2 || s.length > 40 || s.split(/\s+/).length > 4) return undefined;
  if (!/[A-Za-z]/.test(s)) return undefined;
  return s;
}

/** How a feature ranks for its name: lower is better. */
function tier(f: Feature, name: string): number {
  if (String(f.label ?? '').trim() === name) return 0;
  if (String(f.kind ?? '').startsWith('alert')) return 1;
  const g = f.geometry?.type;
  if (g === 'LineString' || g === 'MultiLineString') return 2;
  return g === 'Polygon' || g === 'MultiPolygon' ? 4 : 3;
}

const isArea = (f: Feature) => f.geometry?.type === 'Polygon' || f.geometry?.type === 'MultiPolygon';
const timeOf = (f: Feature) => { const t = Date.parse(String(f.at ?? '')); return Number.isNaN(t) ? 0 : t; };

/** Every short name the map's features carry, each with the feature a link to it flies to. */
export function mapNames(layers: readonly FeatureLayer[]): Map<string, Feature> {
  const all = new Map<string, Feature[]>();
  for (const l of layers) for (const f of l.features) {
    const n = nameOf(f.label);
    if (!n) continue;
    if (!all.has(n)) all.set(n, []);
    all.get(n)!.push(f);
  }
  const out = new Map<string, Feature>();
  for (const [n, fs] of all) {
    const best = Math.min(...fs.map(f => tier(f, n)));
    const top = fs.filter(f => tier(f, n) === best);
    // several areas under one name, none of them named by it exactly: which one is meant cannot be told
    if (best > 0 && top.filter(isArea).length > 1 && top.every(isArea)) continue;
    out.set(n, top.reduce((a, b) => (timeOf(b) > timeOf(a) ? b : a)));
  }
  return out;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The map's features an answer names, in the order it first names them, at most MAX_MAP_LINKS, each once. */
export function mapLinks(text: string, names: ReadonlyMap<string, Feature>): Array<{ name: string; feature: Feature }> {
  if (!text || !names.size) return [];
  const found: Array<{ at: number; name: string; feature: Feature }> = [];
  for (const [name, feature] of names) {
    if (!text.includes(name)) continue;
    const m = new RegExp(`(^|[^A-Za-z0-9_])${escape(name)}(?![A-Za-z0-9_])`).exec(text);
    if (m) found.push({ at: m.index + m[1].length, name, feature });
  }
  // a longer name wins where two start at one place ("Device EU" over "Device E")
  found.sort((a, b) => a.at - b.at || b.name.length - a.name.length);
  const out: Array<{ name: string; feature: Feature }> = [];
  const ids = new Set<string>();
  let reach = -1;
  for (const f of found) {
    if (f.at < reach || ids.has(f.feature.id)) continue;   // inside a longer name already linked, or the same feature
    out.push({ name: f.name, feature: f.feature });
    ids.add(f.feature.id);
    reach = f.at + f.name.length;
    if (out.length >= MAX_MAP_LINKS) break;
  }
  return out;
}
