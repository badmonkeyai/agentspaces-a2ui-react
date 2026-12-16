/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The bundle size budgets, gzipped, as dist/size.json measures them (the build writes it). Each goal is the size measured
// on 2026-12-14, and a size fails only past MARGIN (10%) over its goal. Every entry has one, every chunk an entry loads on
// first use has one, and the main entry has a start-up total: dist/index.js with every chunk it imports when it loads.
// A size within its limit and over its goal is reported, not failed. A chunk or entry with no goal is reported, not
// failed: give it a goal here when it lands. Read by tools/perf-probe.mjs (npm run perf) and test/size-budgets.test.mjs.

/** How far over its goal a size may grow before it fails. */
export const MARGIN = 0.10;

/** The goals in bytes, gzipped. */
export const GOALS = {
  // gallery and goldens: the golden surfaces, data a gallery loads on first use and never on the start path; 12,222 B on
  // 2026-12-15 once they took the ten examples kept next to the widgets and blocks catalogs (srad/a2ui-remix.md §10.27)
  // work: 7,356 B on 2026-12-15 once its Calendar wrote the range it shows (rangePath), its Stepper read the data card's
  // schema (schemaRef) and its Board and Calendar said how their source stands (Phase B part 3 of the A2UI Remix review)
  entries: { library: 51300, elements: 4522, gallery: 12222, work: 7356, css: 23721 },
  // dist/index.js and the chunks it imports when it loads (16 files on 2026-12-14)
  startup: { library: 101059 },
  chunks: {
    library: {
      'HeatmapView': 3095, 'shared': 969, 'deprecated-views': 6705, 'diff': 1273, 'goldens': 12222, 'graph-gl': 2018,
      'layout-views': 3219, 'map-adapter': 6538, 'tree-view': 3245, 'views': 13508,
    },
    work: { 'work-editor': 1604 },
  },
};

/** The size past which a goal fails. */
export const limitOf = goal => Math.floor(goal * (1 + MARGIN));

/**
 * Judges a size report against the goals.
 *
 * @param size the parsed dist/size.json
 * @param goals the goals (GOALS unless a test passes its own)
 * @returns {{ rows: {name: string, goal?: number, limit?: number, measured?: number, verdict: string, failed: boolean}[], failed: number }}
 */
export function judge(size, goals = GOALS) {
  const rows = [];
  const row = (name, goal, measured) => {
    if (measured === undefined) {
      rows.push({ name, goal, limit: limitOf(goal), verdict: 'not built (remove its goal when it is gone for good)', failed: false });
      return;
    }
    if (goal === undefined) {
      rows.push({ name, measured, verdict: 'no goal: add one to tools/size-budgets.mjs', failed: false });
      return;
    }
    const limit = limitOf(goal);
    const failed = measured > limit;
    const over = 100 * (measured / goal - 1);
    const verdict = failed ? `OVER LIMIT by ${(measured - limit).toLocaleString('en-US')} B (${over.toFixed(1)}% over goal)`
      : measured <= goal ? 'within goal' : `over goal by ${over.toFixed(1)}%, within limit`;
    rows.push({ name, goal, limit, measured, verdict, failed });
  };
  const names = (...maps) => [...new Set(maps.flatMap(m => Object.keys(m ?? {})))];
  for (const name of names(goals.entries, size)) {
    if (name === 'version') continue;
    const e = size[name];
    if (e !== undefined && typeof e?.gzip !== 'number') continue;
    row(name, goals.entries[name], e?.gzip);
    if (goals.startup[name] !== undefined || e?.atLoad) row(name + ' at start-up', goals.startup[name], e?.atLoad?.gzip);
    for (const chunk of names(goals.chunks[name], e?.chunks)) row(name + ' chunk ' + chunk, goals.chunks[name]?.[chunk], e?.chunks?.[chunk]);
  }
  return { rows, failed: rows.filter(r => r.failed).length };
}
