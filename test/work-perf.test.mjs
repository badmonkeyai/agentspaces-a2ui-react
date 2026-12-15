// The work components at size: a Board of 200 cards in 8 lanes and a Calendar of 300 events in a month. The time to
// draw them and to draw them again after a data change is a measurement (goal 16 ms a commit in a browser; happy-dom is
// several times slower), recorded with its goal, typical range and limit, never asserted as a deadline.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, React, ui } from './setup.mjs';

const LANES = ['New', 'Triage', 'Inspect', 'Estimate', 'Approve', 'Pay', 'Closed', 'Archived'];
const cards = Array.from({ length: 200 }, (_, i) => ({ _key: 'c-' + i, _rev: 1, lane: LANES[i % 8], title: 'Claim ' + i, policy: 'P-' + (1000 + i), peril: ['Fire', 'Flood'][i % 2], who: 'adjuster ' + (i % 7) }));
const events = Array.from({ length: 300 }, (_, i) => ({ _key: 'e-' + i, start: new Date(Date.UTC(2026, 11, 1 + (i % 31), 8 + (i % 9), 0)).toISOString(), title: 'Visit ' + i, kind: ['roof', 'water', 'fire'][i % 3] }));

async function measure(name, component, data, change) {
  const env = [
    { version: '1.0', createSurface: { surfaceId: name, catalogId: 'agentspaces-work' } },
    { version: '1.0', updateComponents: { surfaceId: name, components: [component] } },
    { version: '1.0', updateDataModel: { surfaceId: name, path: '/', value: data } },
  ];
  // the page's stream grows by one envelope per change, as a feed's does: only the new one is processed
  let push;
  function Host() { const [list, setList] = React.useState(env); push = e => setList(l => [...l, e]); return React.createElement(ui.Surfaces, { envelopes: list }); }
  const t0 = performance.now();
  const m = await mount(React.createElement(Host));
  const first = performance.now() - t0;
  const again = [];
  for (let i = 0; i < 7; i++) {
    const t = performance.now();
    await React.act(async () => { push({ version: '1.0', updateDataModel: { surfaceId: name, path: change.path, value: change.value(i) } }); });
    again.push(performance.now() - t);
  }
  return { m, first, again: again.sort((a, b) => a - b)[3] };
}

test('a Board of 200 cards in 8 lanes and a Calendar of 300 events draw, and are measured', async () => {
  const board = await measure('wb', { id: 'root', component: 'Board', rows: '/cards', laneField: 'lane', titleField: 'title', subtitleField: 'policy', badgeFields: ['peril'], assigneeField: 'who',
    lanes: LANES.map(v => ({ value: v, wip: 30 })), moveAction: { event: { name: 'move' } } }, { cards }, { path: '/cards/0/title', value: i => 'Claim zero ' + i });
  assert.equal(board.m.container.querySelectorAll('[role="option"]').length, 200);
  assert.equal(board.m.container.querySelectorAll('[role="listbox"]').length, 8);
  await board.m.unmount();
  const cal = await measure('wc', { id: 'root', component: 'Calendar', rows: '/events', startField: 'start', titleField: 'title', categoryField: 'kind', date: '2026-12-01', view: 'month' },
    { events }, { path: '/events/0/title', value: i => 'Visit zero ' + i });
  assert.ok(cal.m.container.querySelectorAll('[role="gridcell"]').length >= 35);
  assert.ok(cal.m.container.querySelectorAll('.as-cal-event').length >= 90, 'three events a day shown, the rest counted');
  await cal.m.unmount();
  console.log(`work-perf: Board 200 cards in 8 lanes: first draw ${board.first.toFixed(0)} ms, a data change ${board.again.toFixed(0)} ms; `
    + `Calendar 300 events in a month: first draw ${cal.first.toFixed(0)} ms, a data change ${cal.again.toFixed(0)} ms `
    + '(goal 16 ms a commit in a browser; happy-dom typical 20 to 400 ms; limit 2,000 ms)');
});
