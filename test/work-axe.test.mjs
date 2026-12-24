// axe-core over each release 2 work feature (FlowCanvas, the calendar's resource view, the editor's tables), here in the test
// DOM, in the states a person opens: FlowCanvas as drawn, with a node selected (the inspector, its fields and its
// connect controls) and with an edge selected; the Calendar's resource view; the RichEditor with a table, its tools ready,
// and its preview. Colour contrast needs a layout the test DOM has not, so that one rule is left to the gallery's run in
// Chrome (npm run axe), which draws the same goldens in every look; every other rule runs, and any violation fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mount, click, React, ui } from './setup.mjs';

const source = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
// axe reads window and document as globals: the test DOM's
new Function('window', 'document', source)(window, document);
const axe = window.axe;
const flush = (ms = 60) => React.act(async () => { await new Promise(r => setTimeout(r, ms)); });

async function draw(id, component, data) {
  ui.resetPageState();
  const envelopes = [
    { version: '1.0', createSurface: { surfaceId: id, catalogId: 'agentspaces-work' } },
    { version: '1.0', updateComponents: { surfaceId: id, components: [{ id: 'root', component: 'Column', children: [component.id] }, component] } },
    { version: '1.0', updateDataModel: { surfaceId: id, path: '/', value: data } },
  ];
  const m = await mount(React.createElement('main', null, React.createElement(ui.Surfaces, { envelopes })));
  await flush();
  return m;
}
async function check(container, what) {
  const r = await axe.run(container, { rules: { 'color-contrast': { enabled: false } }, resultTypes: ['violations'] });
  assert.deepEqual(r.violations.map(v => `${v.id} (${v.impact}): ${v.nodes.map(n => n.target.join(' ')).join(', ')}`), [], what);
}

test('axe: FlowCanvas as drawn, with a node selected and with an edge selected', async () => {
  const palette = [{ type: 'intake', label: 'Intake', ports: [{ id: 'out', direction: 'out', type: 'claim' }] },
    { type: 'review', label: 'Review', ports: [{ id: 'in', direction: 'in', type: 'claim' }, { id: 'out', direction: 'out', type: 'claim' }],
      fields: [{ name: 'reviewer', label: 'Reviewer' }, { name: 'tier', label: 'Tier', type: 'select', options: ['A', 'B'] }, { name: 'urgent', label: 'Urgent', type: 'checkbox' }, { name: 'limit', type: 'number' }] },
    { type: 'damage', label: 'Damage area', shape: 'ellipse', ports: [] }];
  const flow = { nodes: [{ id: 'n-1', type: 'intake', x: 32, y: 48, label: 'New claim' }, { id: 'n-2', type: 'review', x: 240, y: 48 }, { id: 'n-3', type: 'damage', x: 64, y: 200 },
    { id: 'n-4', type: 'review', x: 448, y: 48, label: 'Second look' }],
  edges: [{ id: 'e-1', from: 'n-1', fromPort: 'out', to: 'n-2', toPort: 'in', label: 'opened' }] };
  const { container, unmount } = await draw('ax-flow', { id: 'fc', component: 'FlowCanvas', title: 'Claim routing', value: '/flow', palette }, { flow });
  assert.ok(container.querySelector('.as-flow-viewport'), 'the canvas drew');
  await check(container, 'FlowCanvas as drawn');
  await click(container.querySelector('[data-node="n-2"] .as-flow-node-body'));
  assert.ok(container.querySelector('.as-flow-connect select'), 'the inspector shows the connect controls');
  await check(container, 'FlowCanvas with a node selected');
  await React.act(async () => { container.querySelector('[data-edge="e-1"] .as-flow-edge-hit').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); });
  await check(container, 'FlowCanvas with an edge selected');
  await unmount();
  const ro = await draw('ax-flow-ro', { id: 'fc', component: 'FlowCanvas', title: 'Claim routing', value: '/flow', palette, readOnly: true }, { flow });
  await click(ro.container.querySelector('[data-node="n-2"] .as-flow-node-body'));
  await check(ro.container, 'FlowCanvas read-only, a node selected');
  await ro.unmount();
});

test('axe: the Calendar\'s resource view', async () => {
  const { container, unmount } = await draw('ax-res', { id: 'crews', component: 'Calendar', title: 'Crews', rows: '/visits', startField: 'start', titleField: 'title', categoryField: 'kind',
    resourceField: 'crew', date: '2026-12-14', view: 'resource', moveAction: { event: { name: 'move' } }, slotAction: { event: { name: 'add' } } },
  { visits: [{ _key: 'v-1', start: '2026-12-14', title: 'Roof inspection', kind: 'roof', crew: 'north' }, { _key: 'v-2', start: '2026-12-16T09:30:00Z', title: 'Basement survey', kind: 'water' }] });
  assert.ok(container.querySelector('table.as-cal-resource'));
  await check(container, 'resource view');
  await click(container.querySelector('.as-cal-event'));
  assert.ok(container.querySelector('.as-cal-move select'), 'the Move control with its resource');
  await check(container, 'resource view with the Move control');
  await unmount();
});

test('axe: the RichEditor with a table, its table tools ready, and its preview', async () => {
  const { container, unmount } = await draw('ax-table', { id: 'rooms', component: 'RichEditor', value: '/rooms', label: 'Rooms inspected' },
    { rooms: '| Room | Damage |\n| --- | --- |\n| Kitchen | Water |' });
  const area = container.querySelector('textarea');
  await React.act(async () => { area.focus(); area.setSelectionRange(3, 3); area.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true })); });
  assert.equal(container.querySelector('.as-richeditor-table-tool').getAttribute('aria-disabled'), null);
  await check(container, 'editor with a table');
  await click([...container.querySelectorAll('button')].find(b => b.textContent === 'Preview'));
  assert.ok(container.querySelector('.as-richeditor-preview table'));
  await check(container, 'editor preview with a table');
  await unmount();
});
