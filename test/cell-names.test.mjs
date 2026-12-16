// Names that match what is shown (axe rules label-content-name-mismatch and nested-interactive, serious): a Calendar month
// cell takes its name from its content, a hidden date and count followed by the events it shows, so the events' visible
// text is part of the cell's name; a chart whose marks are buttons (a markAction, such as a cross-filter) is a group of
// those buttons, while a chart with no press stays one image.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, React, ui } from './setup.mjs';

const flush = (ms = 10) => React.act(async () => { await new Promise(r => setTimeout(r, ms)); });
async function draw(id, components, data, catalogId) {
  const envelopes = [
    { version: '1.0', createSurface: { surfaceId: id, catalogId } },
    { version: '1.0', updateComponents: { surfaceId: id, components: [{ id: 'root', component: 'Column', children: components.map(c => c.id) }, ...components] } },
    { version: '1.0', updateDataModel: { surfaceId: id, path: '/', value: data } },
  ];
  const m = await mount(React.createElement(ui.Surfaces, { envelopes, onAction: () => {}, onProblem: () => {} }));
  await flush();
  return m;
}

test('a month cell is named by its content: the date and count it hides, then the events it shows', async () => {
  ui.resetPageState();
  const visits = [{ _key: 'v-1', start: '2026-12-19T09:30:00Z', title: 'Litware Inc' }];
  const { container, unmount } = await draw('cn', [{ id: 'cal', component: 'Calendar', rows: '/visits', startField: 'start', titleField: 'title', date: '2026-12-19', view: 'month' }],
    { visits }, 'agentspaces-work');
  const cells = [...container.querySelectorAll('[role="gridcell"]')];
  assert.ok(cells.length >= 28);
  assert.equal(cells.filter(c => c.hasAttribute('aria-label')).length, 0, 'no cell carries a name that leaves out what it shows');
  const day = cells.find(c => /Litware Inc/.test(c.textContent));
  const name = day.querySelector('.as-cal-name');
  assert.ok(name && name.classList.contains('as-visually-hidden'), 'the date and count are said, not shown');
  assert.match(name.textContent, /19 December|December 19/);
  assert.match(name.textContent, /1 event/);
  assert.ok(day.textContent.indexOf(name.textContent) < day.textContent.indexOf('Litware Inc'), 'the date comes first in the name');
  assert.match(cells.find(c => c !== day).querySelector('.as-cal-name').textContent, /no event/);
  await unmount();
});

test('a chart whose marks are buttons is a group of them; a chart with no press is one image', async () => {
  ui.resetPageState();
  const rows = [{ region: 'North', amount: 10 }, { region: 'South', amount: 20 }];
  const pressed = { id: 'c1', component: 'Visualize', rows: '/rows', mark: 'bar', x: 'region', y: 'amount', title: 'Amount by region',
    markAction: { functionCall: { '@call': 'toggleFilter', args: { field: 'region', value: { '@path': 'x' } } } } };
  const still = { id: 'c2', component: 'Visualize', rows: '/rows', mark: 'bar', x: 'region', y: 'amount', title: 'Amount, still' };
  const { container, unmount } = await draw('cv', [pressed, still], { rows }, 'agentspaces-viz');
  const [a, b] = [...container.querySelectorAll('[data-component="Visualize"] svg')];
  assert.equal(a.getAttribute('role'), 'group', 'its buttons are not hidden inside an image');
  assert.equal(a.getAttribute('aria-label'), 'Amount by region');
  assert.ok(a.querySelectorAll('[role="button"]').length >= 2);
  assert.equal(b.getAttribute('role'), 'img');
  assert.equal(b.querySelectorAll('[role="button"]').length, 0);
  await unmount();
});
