// Cross-filtering a dashboard: a KPI strip, three charts and a 500-row table that follow the page filters, and a FilterBar
// that sets them. A toggle re-draws what follows the filter and nothing else: a chart that does not follow it sees no
// change in its DOM. The time of each toggle is a measurement (goal 50 ms p95 in a browser; happy-dom is slower), recorded,
// never asserted as a deadline.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, React, ui } from './setup.mjs';

const PERILS = ['Fire', 'Flood', 'Hail', 'Wind', 'Theft'];
const REGIONS = ['North', 'South', 'East', 'West'];
const rows = Array.from({ length: 500 }, (_, i) => ({ id: 'c-' + i, peril: PERILS[i % 5], region: REGIONS[i % 4], loss: 1000 + (i * 37) % 9000, severity: i % 3 ? 'Low' : 'High' }));
const follow = ['peril', 'region'];

test('a toggle re-draws the views that follow it, leaves the rest alone, and is measured', async () => {
  ui.resetPageState();
  const components = [
    { id: 'root', component: 'Column', children: ['bar', 'k1', 'k2', 'k3', 'k4', 'byPeril', 'byRegion', 'trend', 'free', 'table'] },
    { id: 'bar', component: 'FilterBar', fields: [{ field: 'peril', label: 'Peril' }, { field: 'region', label: 'Region' }], rows: '/rows' },
    { id: 'k1', component: 'Stat', label: 'Claims', rows: '/rows', op: 'count', filterBy: follow },
    { id: 'k2', component: 'Stat', label: 'Loss', rows: '/rows', op: 'sum', field: 'loss', filterBy: follow },
    { id: 'k3', component: 'Stat', label: 'Mean loss', rows: '/rows', op: 'mean', field: 'loss', filterBy: follow },
    { id: 'k4', component: 'Stat', label: 'Largest', rows: '/rows', op: 'max', field: 'loss', filterBy: follow },
    { id: 'byPeril', component: 'Visualize', rows: '/rows', mark: 'column', x: 'peril', y: 'loss', aggregate: 'sum', filterBy: follow,
      markAction: { functionCall: { '@call': 'toggleFilter', args: { field: 'peril', value: { '@path': 'x' } } } } },
    { id: 'byRegion', component: 'Visualize', rows: '/rows', mark: 'donut', x: 'region', y: 'loss', aggregate: 'sum', filterBy: follow },
    { id: 'trend', component: 'Visualize', rows: '/rows', mark: 'bar', x: 'severity', y: 'loss', aggregate: 'sum', stack: true, color: 'peril', filterBy: follow },
    { id: 'free', component: 'Visualize', rows: '/rows', mark: 'column', x: 'severity', y: 'loss', aggregate: 'count' },
    { id: 'table', component: 'DataTable', rows: '/rows', columns: [{ key: 'id' }, { key: 'peril' }, { key: 'region' }, { key: 'loss', format: 'number' }], filterBy: follow, pageSize: 50 },
  ];
  const { container, unmount } = await mount(React.createElement(ui.Surfaces, { envelopes: [
    { version: '1.0', createSurface: { surfaceId: 'dash', catalogId: 'agentspaces-viz' } },
    { version: '1.0', updateComponents: { surfaceId: 'dash', components } },
    { version: '1.0', updateDataModel: { surfaceId: 'dash', path: '/', value: { rows } } },
  ] }));
  await React.act(async () => { await new Promise(r => setTimeout(r, 10)); });
  const stat = id => container.querySelectorAll('[data-component="Stat"] .value')[['k1', 'k2', 'k3', 'k4'].indexOf(id)].textContent;
  assert.equal(stat('k1'), '500');
  const free = container.querySelectorAll('[data-component="Visualize"]')[3];
  let freeChanges = 0;
  new MutationObserver(m => { freeChanges += m.length; }).observe(free, { subtree: true, childList: true, attributes: true, characterData: true });
  // a press on a chart's mark is toggleFilter on its category
  const fireMark = [...container.querySelectorAll('[data-component="Visualize"]')[0].querySelectorAll('.as-mark')].find(m => /Fire/.test(m.getAttribute('aria-label')));
  await React.act(async () => { fireMark.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  await React.act(async () => { await new Promise(r => setTimeout(r, 0)); });
  assert.deepEqual(ui.pageGet('/_page/filters/peril'), ['Fire']);
  assert.equal(stat('k1'), '100', 'the KPIs follow');
  assert.match(container.querySelector('[data-component="DataTable"]').textContent, /100 of 500 rows/, 'the table keeps what the filter admits');
  assert.ok(container.querySelectorAll('[data-component="Visualize"]')[0].querySelectorAll('.dim').length >= 4, 'the other perils dim');
  assert.equal(container.querySelector('[data-component="FilterBar"] .as-chip.on').textContent, 'Fire', 'the bar shows the filter on');
  // measured toggles
  const times = [];
  for (let i = 0; i < 20; i++) {
    const t0 = performance.now();
    await React.act(async () => { ui.pageSet('/_page/filters/region', i % 2 ? undefined : [REGIONS[i % 4]]); });
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const p95 = times[Math.floor(times.length * 0.95) - 1];
  console.log(`crossfilter-perf: 4 KPIs, 3 charts, a 500-row table; toggle p50 ${times[10].toFixed(1)} ms, p95 ${p95.toFixed(1)} ms (goal 50 ms p95 in a browser; happy-dom typical 5 to 60 ms; limit 250 ms)`);
  assert.equal(freeChanges, 0, 'a chart that follows no filter was not drawn again');
  await unmount();
});
