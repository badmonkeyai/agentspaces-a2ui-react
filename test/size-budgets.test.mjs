// The bundle size budgets (tools/size-budgets.mjs): every entry, every chunk loaded on first use and the main entry's
// start-up total has a goal, today's measured size, and a size fails only past 10% over its goal. npm test builds
// first, so dist/size.json is this build's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GOALS, MARGIN, judge, limitOf } from '../tools/size-budgets.mjs';

const size = JSON.parse(readFileSync(new URL('../dist/size.json', import.meta.url), 'utf8'));

test('this build keeps every entry, chunk and the start-up total within 10% of its goal', () => {
  const { rows, failed } = judge(size);
  const over = rows.filter(r => r.failed).map(r => `${r.name}: ${r.measured} B, limit ${r.limit} B (goal ${r.goal} B)`);
  assert.equal(failed, 0, 'over a limit:\n  ' + over.join('\n  '));
  for (const name of Object.keys(GOALS.entries)) assert.ok(rows.some(r => r.name === name && r.measured !== undefined), name + ' is measured');
  assert.ok(rows.some(r => r.name === 'library at start-up' && r.measured === size.library.atLoad.gzip), 'the start-up total is judged');
});

test('a size fails only past 10% over its goal; one over its goal within 10% is reported, a chunk with no goal too', () => {
  assert.equal(MARGIN, 0.10);
  assert.equal(limitOf(1000), 1100);
  const goals = { entries: { library: 1000 }, startup: { library: 2000 }, chunks: { library: { views: 500 } } };
  const at = (main, load, views, extra) => judge({ library: { gzip: main, atLoad: { files: 3, gzip: load }, chunks: { views, ...extra } } }, goals);
  assert.equal(at(1000, 2000, 500).failed, 0, 'at the goals');
  const within = at(1100, 2200, 550);
  assert.equal(within.failed, 0, 'exactly 10% over each goal');
  assert.match(within.rows.find(r => r.name === 'library').verdict, /over goal by 10\.0%, within limit/);
  const past = at(1101, 2201, 551);
  assert.deepEqual(past.rows.filter(r => r.failed).map(r => r.name), ['library', 'library at start-up', 'library chunk views'], 'one byte past 10% fails each');
  const fresh = at(1000, 2000, 500, { maps: 9000 });
  assert.equal(fresh.failed, 0, 'a new chunk with no goal does not fail');
  assert.match(fresh.rows.find(r => r.name === 'library chunk maps').verdict, /no goal/);
});

test('the start-up total fails this build once it grows one byte past 10% over its goal (owner decision 3, 2026-12-16)', () => {
  // the goal a start-up total one byte past its limit would have: limitOf(goal) = measured - 1
  const measured = size.library.atLoad.gzip;
  let goal = Math.floor((measured - 1) / (1 + MARGIN));
  while (limitOf(goal + 1) < measured) goal++;
  const tight = { ...GOALS, startup: { ...GOALS.startup, library: goal } };
  assert.ok(limitOf(goal) < measured);
  assert.deepEqual(judge(size, tight).rows.filter(r => r.failed).map(r => r.name), ['library at start-up'], 'only the start-up total fails');
  assert.equal(judge(size).failed, 0, 'and passes at its measured goal');
  for (const name of Object.keys(GOALS.startup)) assert.ok(size[name]?.atLoad, name + ' reports its start-up total');
});
