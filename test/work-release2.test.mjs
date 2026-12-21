// Release 2 of the work catalog's Calendar and RichEditor (srad/a2ui-remix.md RMX-K-11, RMX-K-12): the calendar's
// resource view (a row per resource, events placed by resource and day, the grid's keys, slot selection with the
// resource, a move to another resource by drag or by the Move control) and the editor's tables (GitHub Flavored Markdown
// pipe tables inserted and edited from the toolbar, stored as sanitized CommonMark, previewed as a table, counted by
// their cells' words).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, key, click, React, ui } from './setup.mjs';

const WORK = 'agentspaces-work';
const flush = (ms = 20) => React.act(async () => { await new Promise(r => setTimeout(r, ms)); });
async function draw(id, component, data) {
  ui.resetPageState();
  const heard = { actions: [], problems: [] };
  const envelopes = [
    { version: '1.0', createSurface: { surfaceId: id, catalogId: WORK } },
    { version: '1.0', updateComponents: { surfaceId: id, components: [{ id: 'root', component: 'Column', children: [component.id] }, component] } },
    { version: '1.0', updateDataModel: { surfaceId: id, path: '/', value: data } },
  ];
  const m = await mount(React.createElement(ui.Surfaces, { envelopes, onAction: a => heard.actions.push(a), onProblem: p => heard.problems.push(p) }));
  await flush(60);
  return { ...m, heard };
}
const cellName = c => ((c && c.querySelector('.as-cal-name')) || {}).textContent || '';
const byText = (root, sel, text) => [...root.querySelectorAll(sel)].find(b => b.textContent.trim() === text);

const visits = [
  { _key: 'v-1', _rev: 2, start: '2026-12-14', title: 'Roof inspection', kind: 'roof', crew: 'north' },
  { _key: 'v-2', _rev: 5, start: '2026-12-16T09:30:00Z', end: '2026-12-16T11:00:00Z', title: 'Basement survey', kind: 'water', crew: 'south' },
  { _key: 'v-3', _rev: 1, start: '2026-12-17', title: 'Fence check', kind: 'roof' },
  { _key: 'v-4', _rev: 1, start: '2026-12-18', title: 'Gutter repair', kind: 'roof', crew: 'east' },
];
const calendar = { id: 'crews', component: 'Calendar', title: 'Crews', rows: '/visits', startField: 'start', endField: 'end', titleField: 'title', categoryField: 'kind',
  resourceField: 'crew', date: '2026-12-14', view: 'resource', resources: [{ value: 'south', label: 'South crew' }, { value: 'north', label: 'North crew' }],
  slotAction: { event: { name: 'new_visit', context: { start: { '@path': 'start' }, end: { '@path': 'end' }, resource: { '@path': 'resource' } } } },
  moveAction: { event: { name: 'move_visit', context: { id: { '@path': 'id' }, start: { '@path': 'start' }, end: { '@path': 'end' }, rev: { '@path': 'rev' }, resource: { '@path': 'resource' } } } } };

test('Calendar resource view: a row per resource (declared first, then the rows\' own, then Unassigned), events placed by resource and day', async () => {
  const { container, heard, unmount } = await draw('rv', calendar, { visits });
  const grid = container.querySelector('table.as-cal-resource[role="grid"]');
  assert.ok(grid, 'the resource view is a grid');
  assert.match(grid.getAttribute('aria-label'), /Resources, week of 14 December 2026|Resources, week of December 14, 2026/);
  assert.equal(container.querySelector('.as-calendar').dataset.view, 'resource');
  assert.deepEqual([...grid.querySelectorAll('tbody [role="rowheader"]')].map(h => h.textContent), ['South crew', 'North crew', 'east', 'Unassigned']);
  assert.equal(grid.querySelectorAll('thead [role="columnheader"]').length, 8, 'a column per day of the week, and the resources');
  const row = v => grid.querySelector(`tr[data-resource="${v}"]`);
  const dayCell = (v, d) => [...row(v).querySelectorAll('[role="gridcell"]')].find(c => new RegExp(`\\b${d}\\b`).test(cellName(c)));
  assert.match(dayCell('north', 14).textContent, /Roof inspection/);
  assert.match(dayCell('south', 16).textContent, /Basement survey/);
  assert.match(dayCell('', 17).textContent, /Fence check/);
  assert.match(dayCell('east', 18).textContent, /Gutter repair/);
  assert.doesNotMatch(row('north').textContent, /Basement survey/, 'an event sits only in its own resource\'s row');
  assert.match(cellName(dayCell('north', 14)), /North crew, .*14.*, 1 event/);
  assert.ok(byText(container, '.as-cal-views button', 'Resource'), 'the view is offered');
  assert.deepEqual(heard.problems, []);
  await unmount();
  // with no resourceField the view is not one of the choices, and view: resource falls back to the month
  const plain = await draw('rv2', { ...calendar, resourceField: undefined, resources: undefined }, { visits });
  assert.equal(byText(plain.container, '.as-cal-views button', 'Resource'), undefined);
  assert.equal(plain.container.querySelector('.as-calendar').dataset.view, 'month');
  await plain.unmount();
});

test('Calendar resource view: the grid\'s keys move between resources and days, Enter selects the slot with its resource, a drop or the Move control moves the event to another resource', async () => {
  const { container, heard, unmount } = await draw('rk', calendar, { visits });
  const grid = () => container.querySelector('table.as-cal-resource');
  const focused = () => grid().querySelector('[role="gridcell"][tabindex="0"]');
  assert.match(cellName(focused()), /^South crew, .*14/);
  focused().focus();
  await key(focused(), 'ArrowDown'); await flush();
  assert.match(cellName(document.activeElement), /^North crew, .*14/);
  await key(document.activeElement, 'ArrowRight'); await flush();
  assert.match(cellName(document.activeElement), /^North crew, .*15/);
  await key(document.activeElement, 'End'); await flush();
  assert.match(cellName(document.activeElement), /^North crew, Sunday/);
  await key(document.activeElement, 'Home', { ctrlKey: true }); await flush();
  assert.match(cellName(document.activeElement), /^South crew, Sunday/);
  await key(document.activeElement, 'End', { ctrlKey: true }); await flush();
  assert.match(cellName(document.activeElement), /^Unassigned, Sunday/);
  await key(document.activeElement, 'PageDown'); await flush();
  assert.match(grid().getAttribute('aria-label'), /21 December|December 21/, 'a week on');
  await key(document.activeElement, 'PageUp'); await flush();
  await key(document.activeElement, 'Home'); await flush();
  await key(document.activeElement, 'ArrowUp'); await flush();
  await key(document.activeElement, 'Enter'); await flush();
  assert.equal(heard.actions.at(-1).name, 'new_visit');
  assert.deepEqual(heard.actions.at(-1).context, { start: '2026-12-14', end: '2026-12-15', resource: 'east' }, 'the slot carries its resource');
  // a drop on another resource's day moves the event there
  await React.act(async () => {
    [...container.querySelectorAll('.as-cal-event')].find(b => /Roof inspection/.test(b.textContent)).dispatchEvent(new Event('dragstart', { bubbles: true }));
    const target = [...grid().querySelector('tr[data-resource="south"]').querySelectorAll('[role="gridcell"]')].find(c => /\b15\b/.test(cellName(c)));
    target.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
  });
  await flush();
  assert.deepEqual(heard.actions.at(-1).context, { id: 'v-1', start: '2026-12-15', end: null, rev: 2, resource: 'south' });
  // the Move control: a resource chosen, the day kept
  await click([...container.querySelectorAll('.as-cal-event')].find(b => /Basement survey/.test(b.textContent)));
  const select = container.querySelector('.as-cal-move select');
  assert.deepEqual([...select.options].map(o => o.textContent), ['South crew', 'North crew', 'east', 'Unassigned']);
  assert.equal(select.value, 'south');
  await React.act(async () => { select.value = 'north'; select.dispatchEvent(new Event('change', { bubbles: true })); });
  await click(byText(container, '.as-cal-move button', 'Move'));
  await flush();
  const moved = heard.actions.at(-1).context;
  assert.equal(moved.id, 'v-2');
  assert.equal(moved.resource, 'north');
  assert.equal(moved.start, '2026-12-16T09:30:00.000Z', 'the day and the time are kept');
  assert.equal(new Date(moved.end) - new Date(moved.start), 90 * 60_000);
  await unmount();
});

const editor = (value, id = 'notes') => ({ id, component: 'RichEditor', value: '/' + id, label: 'Rooms inspected', maxLength: 2000 });
async function typed(area, text) {
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(area, text);
    area.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
// the caret placed as a person's arrow key or click leaves it (the editor follows it on keyup, click and select)
const caretAt = async (area, at) => React.act(async () => { area.focus(); area.setSelectionRange(at, at); area.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true })); });

test('RichEditor tables: Table inserts a GFM pipe table on lines of its own; with the caret in it the tools add and remove rows and columns', async () => {
  const { container, unmount } = await draw('tb', editor(), { notes: 'Rooms below.' });
  const tool = label => [...container.querySelectorAll('[role="toolbar"] button')].find(b => b.querySelector('.as-visually-hidden').textContent === label);
  const area = () => container.querySelector('textarea');
  assert.equal(tool('Add row').getAttribute('aria-disabled'), 'true', 'the row and column tools say they wait for a table');
  await caretAt(area(), 12);
  await click(tool('Table'));
  await flush();
  assert.equal(area().value, 'Rooms below.\n\n| Column 1 | Column 2 |\n| -------- | -------- |\n|          |          |\n');
  await caretAt(area(), area().value.indexOf('|          |') + 2);
  await flush();
  assert.equal(tool('Add row').getAttribute('aria-disabled'), null, 'in a table the tools are ready');
  await click(tool('Add row')); await flush();
  assert.equal(area().value.split('\n').filter(l => l.startsWith('|')).length, 4, 'a header, the delimiter and two rows');
  await caretAt(area(), area().value.indexOf('Column 1') + 1);
  await click(tool('Add column')); await flush();
  assert.match(area().value, /^\| Column 1 \| Column 3 \| Column 2 \|$/m, 'a column right of the caret\'s');
  await caretAt(area(), area().value.indexOf('Column 3') + 1);
  await click(tool('Remove column')); await flush();
  assert.match(area().value, /^\| Column 1 \| Column 2 \|$/m);
  const lines = area().value.split('\n');
  const bodyAt = area().value.indexOf(lines[4]) + 2;
  await caretAt(area(), bodyAt);
  await click(tool('Remove row')); await flush();
  assert.equal(area().value.split('\n').filter(l => l.startsWith('|')).length, 3);
  // the caret outside a table: said, and nothing changes
  const before = area().value;
  await caretAt(area(), 3);
  await click(tool('Add column')); await flush();
  assert.equal(area().value, before);
  assert.match(container.querySelector('.as-richeditor-said').textContent, /put the caret in a table first/);
  await unmount();
});

test('RichEditor tables: edited cells are kept and realigned, the stored text is sanitized CommonMark (no HTML), the preview draws a table, the counts read the cells', async () => {
  const table = '| Room | Damage |\n| --- | :---: |\n| Kitchen | Water <img src=x onerror=alert(1)> |\n| Hall | None |';
  const { container, unmount } = await draw('tc', editor(), { notes: table });
  const area = () => container.querySelector('textarea');
  // a write sanitizes: the image tag is gone
  await typed(area(), table + '\n');
  assert.doesNotMatch(area().value, /<img/i);
  assert.match(container.querySelector('.as-richeditor-counts').textContent, /^6 words/, 'Room, Damage, Kitchen, Water, Hall, None: no pipes, no dashes');
  await caretAt(area(), area().value.indexOf('Hall') + 1);
  const tool = label => [...container.querySelectorAll('[role="toolbar"] button')].find(b => b.querySelector('.as-visually-hidden').textContent === label);
  await click(tool('Add row')); await flush();
  const out = area().value.split('\n');
  assert.equal(out[0], '| Room    | Damage |', 'each column as wide as its widest cell');
  assert.equal(out[1], '| ------- | :----: |', 'the alignment is kept');
  assert.equal(out[2], '| Kitchen | Water  |');
  assert.equal(out[4], '|         |        |', 'the new row below the caret\'s');
  await click(byText(container, 'button', 'Preview'));
  const preview = container.querySelector('.as-richeditor-preview');
  assert.ok(preview.querySelector('table thead th'), 'the preview draws a table');
  assert.deepEqual([...preview.querySelectorAll('th')].map(th => th.textContent), ['Room', 'Damage']);
  assert.deepEqual([...preview.querySelectorAll('tbody td')].map(td => td.textContent).slice(0, 4), ['Kitchen', 'Water', 'Hall', 'None']);
  assert.equal(preview.querySelector('img, script'), null);
  await unmount();
});
