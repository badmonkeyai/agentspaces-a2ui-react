/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The bundle size budgets, gzipped, as dist/size.json measures them (the build writes it). Each goal is the size measured
// on 2026-12-16 (srad/a2ui-remix.md §6.8, owner decision 3 for Phase C: each goal is today's measured size, a size fails
// only past MARGIN (10%) over its goal, and the start-up total has a budget of its own so it cannot creep up; the
// pre-remix sizes are not restored). Every entry has one, every chunk an entry loads on first use has one, and each script
// entry has a start-up total: its file with every chunk it imports when it loads (dist/index.js and its 16 static
// chunks, 17 files). A size within its limit and over its goal is reported, not failed. A chunk or entry with no goal is
// reported, not failed: give it a goal here when it lands. Read by tools/perf-probe.mjs (npm run perf) and
// test/size-budgets.test.mjs.

/** How far over its goal a size may grow before it fails. */
export const MARGIN = 0.10;

/** The goals in bytes, gzipped. */
export const GOALS = {
  // 2026-12-16 (Phase C decision 3): every goal re-measured. This folds in the ad-hoc raise of the work entry's goal
  // (7,054 to 7,356 B on 2026-12-15, srad/a2ui-remix.md §10.40, made when Phase B part 3 took it past its limit): 7,356 B
  // is now its measured goal like every other, and the library (51,300 to 55,632 B), its start-up total (101,059 to
  // 108,142 B, 17 files), elements and css move to their measured sizes the same way
  // 2026-12-16 (owner, after Phase D part 3): library, work, css and the two start-up totals re-measured after the renderer
  // and accessibility fixes (srad/a2ui-remix.md §6.8); the library chunk editor, gone since the work entry builds the
  // editor once, has no goal
  // 2026-12-21 (the third-party pack contract): the thirdparty entry (the contract a pack imports) and the pack-register
  // entry (what a host's start-up carries), their goals measured as they landed
  entries: { library: 57152, elements: 4716, gallery: 12216, work: 8006, css: 25073, thirdparty: 3388, 'pack-register': 840 },
  // each script entry's file and the chunks it imports when it loads (library 17 files, work 1, on 2026-12-16)
  startup: { library: 109239, work: 8006 },
  chunks: {
    library: {
      'HeatmapView': 3090, 'shared': 969, 'deprecated-views': 6702, 'diff': 1272, 'goldens': 12216, 'graph-gl': 2018,
      'layout-views': 3218, 'map-adapter': 6538, 'tree-view': 3245, 'views': 13515,
      // 2026-12-21 (look-and-feel version 2, the portal layout): the portal's drawing and its styles, a chunk loaded on first
      // use, so the package stylesheet (27,552 of its 27,580 B limit) carries none of it; its goal measured as it landed
      'portal-view': 2479,
    },
    // 2026-12-16 (Phase D part 3, r1 23): the Calendar's week and day slot grid is a chunk loaded on first use (1,515 B
    // measured when it landed), which keeps the work entry within its limit
    // 2026-12-21 (work catalog release 2, RMX-K-06, K-11, K-12): FlowCanvas's canvas, the calendar's resource view and
    // the editor's table functions are chunks of their own, each loaded on first use, their goals measured as they landed;
    // the editor's own chunk carries the five table tools, the counts that skip a table's pipes and the line check that
    // offers the tools (1,990 B measured; the table functions themselves are the work-table chunk)
    work: { 'work-editor': 1990, 'work-calendar-slots': 1515, 'work-flow': 7234, 'work-calendar-resources': 1256, 'work-table': 1555 },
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
