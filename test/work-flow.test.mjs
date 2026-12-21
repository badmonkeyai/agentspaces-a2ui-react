// agentspaces-work/FlowCanvas (srad/a2ui-remix.md RMX-K-06): typed node palettes, ports and edges, snapping, an
// inspector, zoom and pan, keyboard nudging, and {nodes, edges} persistence at the value with changeAction. Every pointer
// action has a keyboard way. Each test names the feature it checks, so a test fails when that feature is taken out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, key, click, React, ui } from './setup.mjs';

const WORK = 'agentspaces-work';
const flush = (ms = 20) => React.act(async () => { await new Promise(r => setTimeout(r, ms)); });
const PALETTE = [
  { type: 'intake', label: 'Intake', ports: [{ id: 'out', direction: 'out', type: 'claim' }] },
  { type: 'review', label: 'Review', ports: [{ id: 'in', direction: 'in', type: 'claim' }, { id: 'out', direction: 'out', type: 'claim' }],
    fields: [{ name: 'reviewer', label: 'Reviewer' }, { name: 'limit', label: 'Limit', type: 'number' }, { name: 'tier', label: 'Tier', type: 'select', options: ['A', 'B'] }] },
  { type: 'photo', label: 'Photo', ports: [{ id: 'in', direction: 'in', type: 'image' }] },
  { type: 'room', label: 'Room', shape: 'rect', width: 160, height: 96, ports: [] },
];
const FLOW = { nodes: [
  { id: 'n-1', type: 'intake', x: 32, y: 48, label: 'New claim' },
  { id: 'n-2', type: 'review', x: 240, y: 48, label: 'Adjuster review', data: { reviewer: 'ada' } },
  { id: 'n-3', type: 'photo', x: 448, y: 160, label: 'Roof photo' },
], edges: [] };
const CHANGED = { event: { name: 'flow_changed', context: { nodes: { '@path': 'nodes' }, edges: { '@path': 'edges' } } } };

async function canvas(extra = {}, flow = FLOW) {
  ui.resetPageState();
  const heard = { actions: [], problems: [] };
  const component = { id: 'routing', component: 'FlowCanvas', title: 'Claim routing', value: '/flow', palette: PALETTE, changeAction: CHANGED, ...extra };
  const envelopes = [
    { version: '1.0', createSurface: { surfaceId: 'fc', catalogId: WORK } },
    { version: '1.0', updateComponents: { surfaceId: 'fc', components: [{ id: 'root', component: 'Column', children: ['routing'] }, component] } },
    { version: '1.0', updateDataModel: { surfaceId: 'fc', path: '/', value: flow === null ? {} : { flow: JSON.parse(JSON.stringify(flow)) } } },
  ];
  const m = await mount(React.createElement(ui.Surfaces, { envelopes, onAction: a => heard.actions.push(a), onProblem: p => heard.problems.push(p) }));
  await flush(60);   // the canvas is a chunk of its own
  const c = m.container;
  const node = label => [...c.querySelectorAll('.as-flow-node-body')].find(b => b.querySelector('.as-flow-node-label').textContent === label);
  const last = () => heard.actions.filter(a => a.name === 'flow_changed').at(-1)?.context;
  const byText = (sel, text) => [...c.querySelectorAll(sel)].find(b => b.textContent.trim() === text);
  const field = label => [...c.querySelectorAll('.as-flow-field')].find(l => l.firstChild.textContent.trim() === label)?.querySelector('input, select');
  return { ...m, c, heard, node, last, byText, field };
}
const pointer = (type, el, x, y) => React.act(async () => {
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, pointerId: 1 }));
});
const setValue = async (input, value) => React.act(async () => {
  const proto = input.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, value);
  input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
});

test('FlowCanvas is registered on agentspaces-work and draws the stored {nodes, edges} after loading its chunk', async () => {
  assert.ok(ui.declares(WORK, 'FlowCanvas'));
  const { c, node, heard, unmount } = await canvas();
  assert.ok(c.querySelector('[data-component="FlowCanvas"] .as-flow-viewport'), 'the canvas body loaded');
  assert.deepEqual([...c.querySelectorAll('.as-flow-node-label')].map(n => n.textContent), ['New claim', 'Adjuster review', 'Roof photo']);
  assert.equal(node('New claim').closest('.as-flow-node').style.left, '32px');
  assert.match(c.querySelector('.as-flow-count').textContent, /3 nodes, 0 connections/);
  assert.deepEqual(heard.problems, []);
  await unmount();
});

test('the typed palette: a toolbar of node types (one tab stop, arrow keys) adds a node of the type, snapped to the grid, and persists {nodes, edges}', async () => {
  const { c, byText, last, unmount } = await canvas({ grid: 16 });
  const bar = c.querySelector('[role="toolbar"]');
  assert.equal(bar.getAttribute('aria-label'), 'Claim routing tools');
  const adds = [...bar.querySelectorAll('.as-flow-add')];
  assert.deepEqual(adds.map(b => b.textContent), ['Add Intake', 'Add Review', 'Add Photo', 'Add Room']);
  assert.deepEqual([...bar.querySelectorAll('button')].map(b => b.tabIndex).filter(t => t === 0).length, 1, 'one tab stop');
  adds[0].focus();
  await key(adds[0], 'ArrowRight');
  assert.equal(document.activeElement, adds[1]);
  await click(byText('.as-flow-add', 'Add Room'));
  await flush();
  const flow = last();
  assert.equal(flow.nodes.length, 4);
  const added = flow.nodes[3];
  assert.equal(added.type, 'room');
  assert.equal(added.id, 'n-4');
  assert.equal(added.label, 'Room');
  assert.equal(added.x % 16, 0, 'snapped to the grid');
  assert.equal(added.y % 16, 0, 'snapped to the grid');
  assert.deepEqual(flow.edges, []);
  const box = c.querySelector('[data-node="n-4"]');
  assert.ok(box.classList.contains('shape-rect'), 'the type\'s shape');
  assert.equal(box.style.width, '160px', 'and its size');
  assert.equal(document.activeElement, box.querySelector('.as-flow-node-body'), 'the new node takes the focus');
  assert.match(c.querySelector('.as-flow [role="status"]').textContent, /Added Room/);
  await unmount();
});

test('keyboard nudging: the arrow keys move the focused node a grid step (Shift, four), N steps between nodes, Delete removes a node and its edges', async () => {
  const flow = { ...FLOW, edges: [{ id: 'e-1', from: 'n-1', fromPort: 'out', to: 'n-2', toPort: 'in' }] };
  const { c, node, last, unmount } = await canvas({ grid: 16 }, flow);
  const first = node('New claim');
  first.focus();
  await flush();
  assert.equal(first.getAttribute('aria-pressed'), 'true', 'the focused node is the selected one');
  await key(first, 'ArrowRight'); await flush();
  assert.deepEqual(last().nodes.find(n => n.id === 'n-1'), { id: 'n-1', type: 'intake', x: 48, y: 48, label: 'New claim' });
  await key(node('New claim'), 'ArrowDown', { shiftKey: true }); await flush();
  assert.equal(last().nodes.find(n => n.id === 'n-1').y, 48 + 64);
  assert.match(c.querySelector('.as-flow [role="status"]').textContent, /New claim at 48, 112/);
  await key(node('New claim'), 'n'); await flush();
  assert.equal(document.activeElement, node('Adjuster review'), 'N steps to the next node');
  await key(document.activeElement, 'N', { shiftKey: true }); await flush();
  assert.equal(document.activeElement, node('New claim'), 'Shift+N to the previous');
  await key(document.activeElement, 'Delete'); await flush();
  assert.deepEqual(last().nodes.map(n => n.id), ['n-2', 'n-3']);
  assert.deepEqual(last().edges, [], 'its edges go with it');
  assert.equal(document.activeElement, node('Adjuster review'), 'the focus moves to the next node');
  await unmount();
});

test('ports and edges: the inspector connects an output to the inputs of its type only; a pointer joins an output to an input and a wrong type is refused', async () => {
  const { c, node, byText, field, last, unmount } = await canvas();
  await click(node('New claim'));
  const to = field('To');
  assert.deepEqual([...to.options].map(o => o.textContent), ['Adjuster review: in (claim)'], 'only the inputs that take a claim');
  await click(byText('.as-flow-connect button', 'Connect'));
  await flush();
  assert.deepEqual(last().edges, [{ id: 'e-1', from: 'n-1', fromPort: 'out', to: 'n-2', toPort: 'in' }]);
  assert.ok(c.querySelector('[data-edge="e-1"] .as-flow-edge-line').getAttribute('d').startsWith('M'), 'the edge is drawn');
  assert.match(c.querySelector('.as-flow-links').textContent, /To Adjuster review/);
  // the pointer: press the review's output, let go on the photo's input (an image): refused
  const out = c.querySelector('[data-node="n-2"] .as-flow-port.out');
  const photoIn = c.querySelector('[data-node="n-3"] .as-flow-port.in');
  await pointer('pointerdown', out, 300, 60);
  await pointer('pointerup', photoIn, 450, 170);
  await flush();
  assert.equal(last().edges.length, 1);
  assert.match(c.querySelector('.as-flow [role="status"]').textContent, /takes image, not claim/);
  // a matching input: the intake's output to the review's input exists already; add a second review and join to it
  await click(byText('.as-flow-add', 'Add Review'));
  await flush();
  await pointer('pointerdown', c.querySelector('[data-node="n-2"] .as-flow-port.out'), 300, 60);
  await pointer('pointerup', c.querySelector('[data-node="n-4"] .as-flow-port.in'), 500, 300);
  await flush();
  assert.deepEqual(last().edges.at(-1), { id: 'e-2', from: 'n-2', fromPort: 'out', to: 'n-4', toPort: 'in' });
  // removing a connection from the inspector's list
  await click(node('Adjuster review'));
  await click([...c.querySelectorAll('.as-flow-links button')].find(b => /To Review/.test(b.textContent)));
  await flush();
  assert.deepEqual(last().edges.map(e => e.id), ['e-1']);
  await unmount();
});

test('snapping: a pointer drag moves a node in grid steps and commits on release; with snap off it keeps the exact place', async () => {
  const { c, node, last, unmount } = await canvas({ grid: 20 });
  const body = node('New claim');
  await pointer('pointerdown', body, 100, 100);
  await pointer('pointermove', body, 133, 107);
  await flush();
  assert.equal(c.querySelector('[data-node="n-1"]').style.left, '60px', '32 + 33 = 65, snapped to 60');
  assert.equal(last(), undefined, 'nothing is written while dragging');
  await pointer('pointerup', body, 133, 107);
  await flush();
  assert.deepEqual([last().nodes[0].x, last().nodes[0].y], [60, 60]);
  await unmount();
  const free = await canvas({ grid: 20, snap: false });
  const b2 = free.node('New claim');
  await pointer('pointerdown', b2, 100, 100);
  await pointer('pointermove', b2, 133, 107);
  await pointer('pointerup', b2, 133, 107);
  await flush();
  assert.deepEqual([free.last().nodes[0].x, free.last().nodes[0].y], [65, 55]);
  await free.unmount();
});

test('the inspector: the selected node\'s label, size and its type\'s fields; a selected edge\'s label; all written into {nodes, edges}', async () => {
  const flow = { ...FLOW, edges: [{ id: 'e-1', from: 'n-1', fromPort: 'out', to: 'n-2', toPort: 'in' }] };
  const { c, node, field, last, unmount } = await canvas({}, flow);
  assert.match(c.querySelector('.as-flow-inspector').textContent, /Select a node to inspect it/);
  assert.equal(c.querySelector('.as-flow-inspector').getAttribute('aria-label'), 'Claim routing, inspector');
  await click(node('Adjuster review'));
  assert.equal(c.querySelector('.as-flow-inspector-head').textContent, 'Adjuster review');
  assert.equal(field('Reviewer').value, 'ada');
  await setValue(field('Label'), 'Senior review');
  await flush();
  assert.equal(last().nodes[1].label, 'Senior review');
  await setValue(field('Reviewer'), 'lin');
  await setValue(field('Tier'), 'B');
  const limit = field('Limit');
  await setValue(limit, '5000');
  await key(limit, 'Enter');
  await flush();
  assert.deepEqual(last().nodes[1].data, { reviewer: 'lin', tier: 'B', limit: 5000 });
  const width = field('Width');
  await setValue(width, '200');
  await React.act(async () => { width.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); width.dispatchEvent(new FocusEvent('blur')); });
  await flush();
  assert.equal(last().nodes[1].w, 200);
  assert.equal(c.querySelector('[data-node="n-2"]').style.width, '200px');
  // an edge picked by the pointer
  await pointer('pointerdown', c.querySelector('[data-edge="e-1"] .as-flow-edge-hit'), 200, 70);
  assert.equal(c.querySelector('.as-flow-inspector-head').textContent, 'Connection');
  await setValue(field('Label'), 'opened');
  await flush();
  assert.deepEqual(last().edges[0], { id: 'e-1', from: 'n-1', fromPort: 'out', to: 'n-2', toPort: 'in', label: 'opened' });
  assert.match(c.querySelector('[data-edge="e-1"]').textContent, /opened/);
  await unmount();
});

test('zoom and pan: the tools zoom and pan, the focused canvas pans with the arrows and zooms with + and -, and 0 fits the flow', async () => {
  const { c, byText, unmount } = await canvas();
  const stage = () => c.querySelector('.as-flow-stage').style.transform;
  const tool = label => [...c.querySelectorAll('.as-flow-tool')].find(b => b.querySelector('.as-visually-hidden').textContent === label);
  assert.equal(stage(), 'translate(0px, 0px) scale(1)');
  await click(tool('Zoom in'));
  assert.match(stage(), /scale\(1\.25\)/);
  assert.match(c.querySelector('.as-flow-zoom').textContent, /125%/);
  await click(tool('Zoom out'));
  assert.match(stage(), /scale\(1\)/);
  await click(tool('Pan right'));
  assert.match(stage(), /translate\(-48px, 0px\)/);
  const viewport = c.querySelector('.as-flow-viewport');
  assert.equal(viewport.getAttribute('role'), 'region');
  assert.equal(viewport.getAttribute('aria-label'), 'Claim routing, canvas');
  viewport.focus();
  await key(viewport, 'ArrowDown');
  assert.match(stage(), /translate\(-48px, -48px\)/);
  await key(viewport, '-');
  assert.match(stage(), /scale\(0\.8\)/);
  await key(viewport, '0');
  assert.doesNotMatch(stage(), /translate\(-48px, -48px\)/, 'fit recentres the flow');
  // the pointer pans by a drag on the empty canvas
  const before = stage();
  await pointer('pointerdown', viewport, 10, 10);
  await pointer('pointermove', viewport, 60, 30);
  await pointer('pointerup', viewport, 60, 30);
  assert.notEqual(stage(), before);
  assert.ok(byText('.as-flow-add', 'Add Intake'));
  await unmount();
});

test('persistence: a stored value is read defensively, a read-only canvas changes nothing, and an empty value starts an empty canvas', async () => {
  const messy = { nodes: [{ id: 'a', type: 'intake', x: '16', y: 32, data: { ok: 'yes', bad: { html: '<script>' } } }, { id: 'a', type: 'intake', x: 0, y: 0 }, { type: 'review' }, 'x'],
    edges: [{ id: 'e', from: 'a', to: 'ghost' }, null] };
  const r = await canvas({ readOnly: true }, messy);
  assert.equal(r.c.querySelectorAll('.as-flow-node').length, 1, 'a duplicate id and a node with no id are left out');
  assert.equal(r.c.querySelector('[data-node="a"]').style.left, '16px');
  assert.equal(r.c.querySelectorAll('[data-edge]').length, 0, 'an edge to no node is left out');
  assert.equal(r.c.querySelectorAll('.as-flow-add').length, 0, 'no palette when read-only');
  const body = r.node('Intake');
  body.focus();
  await key(body, 'ArrowRight');
  await key(body, 'Delete');
  await flush();
  assert.equal(r.last(), undefined, 'nothing is written');
  assert.equal(r.c.querySelector('.as-flow-remove'), null);
  await r.unmount();
  const e = await canvas({}, null);
  assert.match(e.c.querySelector('.as-flow-empty').textContent, /No node yet/);
  await click(e.byText('.as-flow-add', 'Add Intake'));
  await flush();
  assert.deepEqual(e.last().nodes.map(n => n.id), ['n-1']);
  await e.unmount();
});
