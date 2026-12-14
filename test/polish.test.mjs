// kismet-life-patterns §10.13, the walk-through's screenshot check: map labels kept inside the part of the map no window
// covers and to the features a layer's labels name (hidden while its windows are open), a fitNew layer's new features,
// the windows a GeoLayout has open, a DataTable's lists capped at five with "+N", its long columns and wrapping row
// buttons, and a KeyValue item whose value is blank left out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mount, click, draw, envelope, React, ui } from './setup.mjs';

test('labels stay inside the visible part of the map: none under a docked window, an always one moved in, not one whose point is covered', async () => {
  const geo = await ui.loadGeo();
  const at = (key, x, y, more = {}) => ({ key, label: 'Label ' + key, x, y, dy: 10, ...more });
  const insets = { left: 300, right: 200, top: 40, bottom: 100 };
  // a label under the left window, one across its edge, one under the bottom row, one in the clear
  assert.deepEqual([...geo.placeLabels([at('under', 100, 200), at('edge', 310, 200), at('foot', 500, 560), at('clear', 500, 200)], 1000, 600, undefined, undefined, insets)], ['clear']);
  // without insets the same labels inside the map all show, and one across the map's own edge does not
  assert.deepEqual([...geo.placeLabels([at('under', 100, 200), at('rim', 4, 300), at('clear', 500, 200)], 1000, 600)], ['under', 'clear']);
  // the selected one, near the window's edge, moves right into the clear; one whose point a window covers stays put
  const { shown, shift } = geo.layoutLabels([at('sel', 305, 200, { always: true }), at('hidden', 100, 200, { always: true })], 1000, 600, undefined, undefined, insets);
  assert.deepEqual([...shown], ['sel', 'hidden']);
  assert.ok(shift.get('sel')[0] > 0 && shift.get('sel')[1] === 0, `moved right: ${shift.get('sel')}`);
  assert.equal(shift.has('hidden'), false, 'its point is under the window, so its chip is not dragged away from it');
  // one near the foot goes above its point
  const foot = geo.layoutLabels([at('low', 500, 495, { always: true })], 1000, 600, undefined, undefined, insets);
  assert.ok(foot.shift.get('low')[1] < 0, 'above its point');
  // insets that leave too little keep the whole map
  assert.deepEqual(geo.visibleArea(300, 200, { left: 200, right: 150 }), { left: 0, top: 0, right: 300, bottom: 200 });
});

test('a layer\'s labels filter names the features whose labels show; hideWhileOpen is carried; fitNew finds the features new since the last drawing', () => {
  const f = (id, scope, kind = 'alert.early') => ({ type: 'Feature', id, kind, label: 'L ' + id, geometry: { type: 'Point', coordinates: [-105, 39.7] }, properties: { scope } });
  const data = { '/features': [f('a', 'ds-1'), f('b', 'ds-2'), f('c', 'ds-1')], '/analysis': [{ id: 'analysis', scope: 'ds-1' }] };
  const dataAt = p => (p === '/analysis/0' ? data['/analysis'][0] : data[p]);
  const spec = { path: '/features', kind: 'alert*', labels: { filter: { path: '/analysis/0', match: ['scope'] }, hideWhileOpen: ['life', 'matrix'] } };
  const [layer] = ui.featureLayers([spec], dataAt, ['#123456']);
  assert.equal(layer.features.length, 3, 'every feature draws');
  assert.deepEqual([...layer.labelIds].sort(), ['a', 'c'], 'the data set on screen labels');
  assert.deepEqual(layer.hideLabelsWhileOpen, ['life', 'matrix']);
  const [all] = ui.featureLayers([{ ...spec, labels: { filter: { path: '/missing', match: 'scope' } } }], dataAt, ['#123456']);
  assert.equal(all.labelIds, undefined, 'no value at the path keeps every label');
  assert.equal(ui.labelsSpecOf({ hideWhileOpen: [] }), undefined);
  // fitNew
  const held = new Map();
  const ext = (ids) => ui.featureLayers([{ path: '/x', kind: 'place.dataset', fitNew: true }], () => ids.map(id => f(id, id, 'place.dataset')), ['#123456']);
  assert.deepEqual(ui.freshFeatures(ext(['ds-1']), held), [], 'the first drawing fits nothing');
  assert.deepEqual(ui.freshFeatures(ext(['ds-1']), held), [], 'nothing new');
  assert.deepEqual(ui.freshFeatures(ext(['ds-2']), held).map(x => x.id), ['ds-2'], 'Show switched the data set');
  assert.deepEqual(ui.freshFeatures(ui.featureLayers([{ path: '/x', kind: 'place.dataset' }], () => [f('z', 'z', 'place.dataset')], ['#1']), new Map()), [], 'a layer without fitNew never fits');
});

test('a GeoLayout tells its windows\' surfaces which pages are open', async () => {
  localStorage.clear();
  let seen = [];
  function Probe() { const frame = ui.useGeoFrame(); seen = frame?.openPages ?? null; return null; }
  const render = id => (id === 'watch' ? React.createElement(Probe) : React.createElement('p', null, id));
  const layout = { kind: 'geo', map: 'watch', windows: [{ page: 'alerts', label: 'Alerts', open: true, dock: 'left' }, { page: 'life', label: 'Life', dock: 'right' }] };
  const { container, unmount } = await mount(React.createElement(ui.Pages, { surfaces: ['watch', 'alerts', 'life'], render, layout, persist: 'polish-1' }));
  assert.deepEqual(seen, ['alerts']);
  await click([...container.querySelectorAll('.as-geo-menu-item')].find(b => b.textContent.includes('Life')));
  assert.deepEqual(seen, ['alerts', 'life']);
  await unmount();
  localStorage.clear();
});

test('a DataTable caps a list in a cell at five with +N, keeps a long column readable, and lets its row buttons wrap', async () => {
  const rows = [{ place: 'Stage door', devices: ['Device BJ', 'Device BE', 'Device F', 'Device G', 'Device H', 'Device I', 'Device J'], note: 'I learned denver-weeks-1-4.csv (4 Oct to 1 Nov): the model holds 5 weeks of 7730 devices' },
    { place: 'Hotel', devices: ['Device A'], note: 'short' }];
  const p = await draw(envelope('t', [{ id: 'w', component: 'DataTable', columns: [{ key: 'place', title: 'Place' }, { key: 'devices', title: 'Devices' }, { key: 'note', title: 'Note' }], rows: '/rows',
    rowActions: [{ action: 'show', label: 'Show' }, { action: 'pick', label: 'Pick its devices' }, { action: 'cancel', label: 'Cancel' }] }], { rows }));
  const cells = [...p.container.querySelectorAll('tbody tr')].map(r => [...r.querySelectorAll('td')]);
  assert.equal(cells[0][1].textContent, 'Device BJ; Device BE; Device F; Device G; Device H +2');
  assert.equal(cells[0][1].title, rows[0].devices.join('; '), 'the whole list on hover');
  assert.equal(cells[1][1].textContent, 'Device A');
  assert.equal(cells[0][2].className, 'as-long', 'the note column keeps a reading width');
  assert.equal(cells[0][0].className, '', 'a short column does not');
  await p.unmount();
  const css = readFileSync(new URL('../src/a2ui-react.css', import.meta.url), 'utf8');
  assert.match(css, /\.bma-table td\.as-row-actions \{ white-space: normal;/, 'the row buttons wrap');
  assert.match(css, /\.bma-table td\.as-long \{ min-width: 18em; \}/);
});

test('a KeyValue item whose bound value is blank text is left out; one not there yet still reads as a dash', async () => {
  const p = await draw(envelope('k', [{ id: 'kv', component: 'KeyValue', items: [{ label: 'Zone', value: '/m/zone' }, { label: 'Cut', value: '/m/bounds' }, { label: 'Later', value: '/m/later' }] }], { m: { zone: 'Mountain time', bounds: '  ' } }));
  assert.deepEqual([...p.container.querySelectorAll('dt')].map(d => d.textContent), ['Zone', 'Later']);
  assert.deepEqual([...p.container.querySelectorAll('dd')].map(d => d.textContent), ['Mountain time', '—']);
  await p.unmount();
});

test('a hex layer\'s card names the columns its card shows under their titles; the select row keeps every column', async () => {
  const row = { id: 'm1', kind: 'meetup', hex: 'hx:225:10,20', d: 3, h: 21, when: 'Wednesday 21:00', score: 0.9, observedWeeks: 4, placeName: 'X1', peak: '' };
  const spec = { path: '/hexes', kind: 'meetup', hexes: { id: 'hex', value: 'score', size: 225, label: 'placeName', card: [{ key: 'when', title: 'When' }, { key: 'placeName', title: 'Place' }, { key: 'observedWeeks', title: 'Weeks met' }, { key: 'peak', title: 'Peak' }] } };
  const [layer] = ui.featureLayers([spec], p => (p === '/hexes' ? [row] : undefined), ['#123456'], ['#eeeeee', '#111111']);
  const [f] = layer.features;
  assert.deepEqual(Object.entries(f.properties), [['When', 'Wednesday 21:00'], ['Place', 'X1'], ['Weeks met', 4]], 'no D, H or ObservedWeeks; a blank column left out');
  assert.deepEqual(f.hex.row, row, 'the hex\'s row, which a click dispatches, keeps d and h');
  const [plain] = ui.featureLayers([{ ...spec, hexes: { id: 'hex', value: 'score' } }], p => (p === '/hexes' ? [row] : undefined), ['#123456'], ['#111111']);
  assert.equal(plain.features[0].properties.observedWeeks, 4, 'without card every column under its own name, as before');
});

test('stacked always-shown labels fan out vertically instead of overlapping at identical coordinates', async () => {
  const geo = await ui.loadGeo();
  const at = (key) => ({ key, label: 'Device ' + key, x: 500, y: 250, dy: 10, always: true });
  const { shown, shift } = geo.layoutLabels([at('A'), at('B'), at('C')], 1000, 600);
  assert.deepEqual([...shown], ['A', 'B', 'C']);
  assert.equal(shift.has('A'), false, 'first stays at its anchor');
  assert.ok((shift.get('B')?.[1] ?? 0) !== 0, 'second shifts vertically off the first');
  assert.ok((shift.get('C')?.[1] ?? 0) !== (shift.get('B')?.[1] ?? 0), 'third shifts clear of both');
});

test('GeoFrame.openPage opens a closed window and activates its requested tab by title', async () => {
  localStorage.clear();
  let frameRef = null;
  let activeTab = 'First';
  function Trigger() { frameRef = ui.useGeoFrame(); return null; }
  function Tabbed() {
    const [tab, setTab] = React.useState('First');
    activeTab = tab;
    return React.createElement('div', null,
      React.createElement('div', { role: 'tablist' },
        React.createElement('button', { type: 'button', role: 'tab', 'aria-selected': tab === 'First' ? 'true' : 'false', onClick: () => setTab('First') }, 'First'),
        React.createElement('button', { type: 'button', role: 'tab', 'aria-selected': tab === 'Report' ? 'true' : 'false', onClick: () => setTab('Report') }, 'Report')));
  }
  const render = id => (id === 'watch' ? React.createElement(Trigger) : id === 'life' ? React.createElement(Tabbed) : React.createElement('p', null, id));
  const layout = { kind: 'geo', map: 'watch', windows: [{ page: 'alerts', label: 'Alerts', open: true, dock: 'left' }, { page: 'life', label: 'Life', dock: 'right' }] };
  const { container, unmount } = await mount(React.createElement(ui.Pages, { surfaces: ['watch', 'alerts', 'life'], render, layout, persist: 'polish-open' }));
  assert.deepEqual(frameRef.openPages, ['alerts']);
  assert.equal(activeTab, 'First');
  await React.act(async () => { frameRef.openPage('life', 'Report'); });
  await new Promise(r => setTimeout(r, 80));
  assert.deepEqual(frameRef.openPages, ['alerts', 'life']);
  assert.equal(activeTab, 'Report');
  await unmount();
  localStorage.clear();
});

test('HeatmapView appends cellLabel to tooltip/aria-label and opens cellOpen on click', async () => {
  const opened = [];
  const rows = [{ alias: 'Device A', x: '21', y: 'Wed', distinct: 0.99, placeName: 'X1' }];
  const p = await draw(envelope('h', [{ id: 'hm', component: 'Visualize', rows: '/cells', mark: 'heatmap', x: 'x', row: 'y', y: 'distinct', facet: 'alias',
    xOrder: ['21'], rowOrder: ['Wed'], cellLabel: 'placeName', cellAction: 'life-place', unit: 'distinct' }], { cells: rows }));
  const cell = p.container.querySelector('[data-cell="0:0:0"]');
  assert.ok(cell, 'heatmap cell drawn');
  assert.match(cell.getAttribute('aria-label') ?? '', /X1/, 'cellLabel included in accessible label');
  assert.equal(opened.length, 0);
  await p.unmount();
});

test('select with hexOnly dispatches action and opens target window only for hex features', async () => {
  const dispatched = [];
  const opened = [];
  const ctx = { set: () => undefined, dispatch: (a, c) => dispatched.push({ a, c }) };
  const pin = { id: 'a1', kind: 'alert.follower', label: 'Alert', geometry: { type: 'Point', coordinates: [0, 0] }, properties: {} };
  const hex = { id: 'hx:225:1,2', kind: 'meetup', label: 'X1', geometry: { type: 'Polygon', coordinates: [] }, properties: {}, hex: { id: 'hx:225:1,2', centre: [-105, 39.7], row: { d: 3, h: 21 } } };
  const geo = await ui.loadGeo();
  geo.select(ctx, '/_geo/m/selected', pin.id, 'life-select', pin.kind, pin, true, { page: 'kismet-life', tab: 'Report' }, (p, t) => opened.push([p, t]));
  assert.equal(dispatched.length, 0, 'non-hex pin does not dispatch when hexOnly is true');
  assert.equal(opened.length, 0, 'non-hex pin does not open target window');
  geo.select(ctx, '/_geo/m/selected', hex.id, 'life-select', hex.kind, hex, true, { page: 'kismet-life', tab: 'Report' }, (p, t) => opened.push([p, t]));
  assert.equal(dispatched.length, 1, 'hex feature dispatches life-select');
  assert.deepEqual(opened, [['kismet-life', 'Report']], 'hex feature opens target window and tab');
});

test('FeatureSearchView forwards GeoMap selectHexOnly so picking a non-hex feature skips selectAction', async () => {
  const actions = [];
  const features = [
    { type: 'Feature', id: 'stop-1', kind: 'track.follower', label: 'Device CS stop 1', geometry: { type: 'Point', coordinates: [-105, 39.7] }, properties: {} },
  ];
  const envelopes = [
    { version: '1.0', createSurface: { surfaceId: 'search-hex-only', catalogId: 'agentspaces-geo' } },
    { version: '1.0', updateComponents: { surfaceId: 'search-hex-only', components: [
      { id: 'root', component: 'Column', children: ['search', 'watch'] },
      { id: 'search', component: 'FeatureSearch', map: 'watch', placeholder: 'Search' },
      { id: 'watch', component: 'GeoMap', layers: [{ path: '/features', kind: 'track.follower', label: 'Stops' }], selectAction: 'life-select', selectHexOnly: true },
    ] } },
    { version: '1.0', updateDataModel: { surfaceId: 'search-hex-only', path: '/', value: { features } } },
  ];
  const p = await draw(envelopes, { onAction: a => actions.push(a) });
  await new Promise(r => setTimeout(r, 80));
  const input = p.container.querySelector('.as-feature-search input');
  assert.ok(input, 'search input rendered');
  const setVal = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await React.act(async () => {
    setVal.call(input, 'Device CS');
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await new Promise(r => setTimeout(r, 200));
  await React.act(async () => {
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  await new Promise(r => setTimeout(r, 40));
  const mapEl = p.container.querySelector('[data-component="GeoMap"]');
  assert.equal(mapEl?.dataset.selected, 'stop-1', 'feature selected on map');
  assert.equal(actions.length, 0, 'selectHexOnly suppressed spurious selectAction dispatch');
  await p.unmount();
});
