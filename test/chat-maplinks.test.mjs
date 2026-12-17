// View on map (the Kismet demo, 2026-12-17): an agent's answer in a chat in a map layout gets a button for each thing the
// map shows that the answer names; a press flies the map to it and selects it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, click, React, ui } from './setup.mjs';

const at = '2026-12-16T12:00:00Z';
const pt = (id, kind, label, lon, lat, when = at) => ({ type: 'Feature', id, kind, label, geometry: { type: 'Point', coordinates: [lon, lat] }, properties: {}, style: {}, at: when });
const box = (id, kind, label, lon, lat) => ({ type: 'Feature', id, kind, label, geometry: { type: 'Polygon', coordinates: [[[lon, lat], [lon + 0.01, lat], [lon + 0.01, lat + 0.01], [lon, lat + 0.01], [lon, lat]]] }, properties: {}, style: {}, at });
const features = [
  pt('stop-1', 'track.device', 'Device EU 14:17', -122.48, 37.77, '2026-12-16T14:17:00Z'),
  pt('stop-2', 'track.device', 'Device EU 14:42', -122.45, 37.76, '2026-12-16T14:42:00Z'),
  pt('alert-dr', 'alert.follower', 'Device DR (Tile) was heard at 4 of your places over 53 minutes', -122.41, 37.75),
  pt('stop-dr', 'track.device', 'Device DR 15:00', -122.42, 37.75),
  box('fence-1', 'fence', 'Stage door', -104.99, 39.74),
  box('site-a', 'place.site', 'Site 1 - venue-evening.ekjson - 59 devices', -104.98, 39.73),
  box('site-b', 'place.site', 'Site 1 - field-sites.csv - 88 devices', -104.95, 39.70),
  pt('busy', 'alert.hot-cell', 'A busy place is rising near 9q8yug: 72 devices, 5.2 a minute at 15:15 UTC', -122.47, 37.77),
];

test('a label\'s short name: up to its first qualifier, without a stop\'s time; a sentence has none', () => {
  assert.equal(ui.chatMapName('Device EU 14:17'), 'Device EU');
  assert.equal(ui.chatMapName("Device EU's route"), 'Device EU');
  assert.equal(ui.chatMapName('Device DR (Tile) was heard at 4 of your places'), 'Device DR');
  assert.equal(ui.chatMapName('Site 1 - venue-evening.ekjson - 59 devices'), 'Site 1');
  assert.equal(ui.chatMapName('X1 at Cheesman Park'), 'X1');
  assert.equal(ui.chatMapName('Stage door'), 'Stage door');
  assert.equal(ui.chatMapName('A busy place is rising near 9q8yug: 72 devices'), undefined, 'a sentence');
});

test('an answer links the map\'s things it names, once each, in order; an ambiguous area and a near miss do not', () => {
  const names = ui.chatMapNames([{ index: 0, features }]);
  assert.equal(names.get('Device EU').id, 'stop-2', 'a device: its newest stop');
  assert.equal(names.get('Device DR').id, 'alert-dr', 'an alert before a stop');
  assert.equal(names.get('Stage door').id, 'fence-1', 'a label that is the name');
  assert.equal(names.has('Site 1'), false, 'two sites of two data sets: no guess');
  const links = ui.chatMapLinks('Device DR (Tile) was heard at 4 places; Device EU too, and Device EUX is not on the map. Device DR again, near Stage door.', names);
  assert.deepEqual(links.map(l => [l.name, l.feature.id]), [['Device DR', 'alert-dr'], ['Device EU', 'stop-2'], ['Stage door', 'fence-1']]);
  assert.deepEqual(ui.chatMapLinks('Nothing on the map here.', names), []);
});

test('in a GeoLayout an answer\'s View on map button selects the feature on the layout\'s map', async () => {
  localStorage.clear();
  const env = (id, catalogId, components, value) => [
    { version: '1.0', createSurface: { surfaceId: id, catalogId } },
    { version: '1.0', updateComponents: { surfaceId: id, components: [{ id: 'root', component: 'Column', children: components.map(c => c.id) }, ...components] } },
    { version: '1.0', updateDataModel: { surfaceId: id, path: '/', value } },
  ];
  const answer = { id: 'a-1', key: 'main', from: { kind: 'agent', name: 'concierge' }, text: 'The strongest candidate is Device DR (Tile); Device EU follows. Nothing near Site 9.', inReplyTo: 'q-1', at };
  const question = { id: 'q-1', key: 'main', from: { kind: 'person', name: 'dave' }, text: 'Which device followed me?', inReplyTo: '', at };
  const surfaces = {
    watch: env('watch', 'agentspaces-geo', [{ id: 'm', component: 'GeoMap', layers: [{ path: '/features', label: 'Watch' }] }], { features }),
    ask: env('ask', 'agentspaces-widgets', [{ id: 'chat', component: 'Chat', key: 'main', agent: 'concierge' }], { conversations: [question, answer] }),
  };
  const { container, unmount } = await mount(React.createElement(ui.Pages, { surfaces: ['watch', 'ask'], render: id => React.createElement(ui.Surfaces, { envelopes: surfaces[id] }),
    layout: { kind: 'geo', map: 'watch', windows: [{ page: 'ask', label: 'Ask', open: true, dock: 'right' }] }, title: 'Kismet', persist: 'maplinks-1' }));
  const buttons = [...container.querySelectorAll('[data-window="ask"] .as-chat-maplink')];
  assert.deepEqual(buttons.map(b => b.textContent), ['Device DR', 'Device EU'], 'a button for each thing the answer names that the map shows');
  assert.equal(buttons[0].getAttribute('aria-label'), 'View Device DR on the map');
  await click(buttons[1]);
  const geomap = container.querySelector('.as-geo-map [data-component="GeoMap"]');
  assert.equal(geomap.dataset.selected, 'stop-2', 'the press selected it on the map');
  assert.equal(container.querySelectorAll('[data-window="ask"] .line.person .as-chat-maplink').length, 0, 'a person\'s line gets none');
  await unmount();
});
