// The work catalog's components by keyboard alone, each in its WAI-ARIA pattern: Stepper as tabs with a progress meter
// and a validation gate per step; Board as one listbox per lane, with a menu move and a keyboard move beside drag;
// Calendar as a grid with arrow, Home, End and Page keys, a menu move beside drag; RichEditor as a toolbar over a text
// area that stores sanitized CommonMark. Every move runs its declared action with what the catalog names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, key, click, React, ui, work } from './setup.mjs';

const flush = (ms = 10) => React.act(async () => { await new Promise(r => setTimeout(r, ms)); });
const WORK = 'agentspaces-work';
async function draw(id, components, data, catalogId = WORK) {
  const heard = { actions: [], problems: [] };
  const envelopes = [
    { version: '1.0', createSurface: { surfaceId: id, catalogId } },
    { version: '1.0', updateComponents: { surfaceId: id, components: [{ id: 'root', component: 'Column', children: components.filter(c => !c.inner).map(c => c.id) }, ...components.map(({ inner, ...c }) => c)] } },
  ];
  if (data) envelopes.push({ version: '1.0', updateDataModel: { surfaceId: id, path: '/', value: data } });
  const m = await mount(React.createElement(ui.Surfaces, { envelopes, onAction: a => heard.actions.push(a), onProblem: p => heard.problems.push(p) }));
  await flush();
  return { ...m, heard };
}
/** A month cell's name: its hidden date and count (the cell is named by its content). */
const cellName = c => ((c && c.querySelector('.as-cal-name')) || {}).textContent || '';
const byText = (root, sel, text) => [...root.querySelectorAll(sel)].find(b => b.textContent.trim() === text);

test('the work entry registers its five components on agentspaces-work, which draws agentspaces-viz beside them', () => {
  assert.equal(work.WORK_ID, WORK);
  for (const n of ['Stepper', 'Board', 'Calendar', 'RichEditor', 'FlowCanvas']) assert.ok(ui.declares(WORK, n), n);
  assert.ok(ui.declares(WORK, 'DataTable'), 'a work surface draws the viz components too');
  assert.ok(ui.runsInRenderer(WORK, 'toggleFilter'), 'and runs the client functions');
  assert.equal(ui.declares('agentspaces-viz', 'Board'), false, 'a viz surface names the work catalog per component (@catalogId)');
});

test('Stepper: tabs with a progress meter; Next checks the step and stays on an error; Back keeps values; the draft comes back and waits for the answer to the submit', async () => {
  localStorage.clear();
  const stepper = { id: 'intake', component: 'Stepper', title: 'New inspection', submitAction: 'submit_inspection', draft: true, steps: [
    { id: 'policy', title: 'Policy', fields: [{ name: 'policyNumber', label: 'Policy number', required: true, pattern: 'P-\\d+' }] },
    { id: 'damage', title: 'Damage', fields: [{ name: 'perilType', type: 'select', label: 'Peril', options: ['Fire', 'Flood'] },
      { name: 'depth', type: 'number', label: 'Water depth', visibleWhen: { field: 'perilType', eq: 'Flood' }, required: true }] },
    { id: 'notes', title: 'Notes', visibleWhen: { field: 'perilType', in: ['Flood'] }, fields: [{ name: 'note', type: 'textarea', label: 'Note' }] },
  ] };
  const { container, heard, unmount } = await draw('st', [stepper]);
  const tabs = () => [...container.querySelectorAll('[role="tab"]')];
  assert.equal(container.querySelector('[role="tablist"]').getAttribute('aria-label'), 'New inspection');
  assert.deepEqual(tabs().map(t => t.textContent.slice(1).trim()), ['Policy', 'Damage'], 'the notes step waits for its visibleWhen');
  assert.equal(tabs()[1].disabled, true, 'a step not reached is not a tab to open');
  const meter = container.querySelector('[role="progressbar"]');
  assert.equal(meter.getAttribute('aria-valuetext'), 'Step 1 of 2: Policy');
  await click(byText(container, 'button', 'Next'));
  assert.match(container.textContent, /Policy number is required\./);
  const input = container.querySelector('input[name="policyNumber"]');
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.equal(document.activeElement, input, 'the focus goes to the first field in error');
  assert.ok(input.getAttribute('aria-describedby').includes('error'));
  await React.act(async () => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(input, 'X-1'); input.dispatchEvent(new Event('input', { bubbles: true })); });
  await click(byText(container, 'button', 'Next'));
  assert.match(container.textContent, /does not have the expected form/);
  await React.act(async () => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(container.querySelector('input[name="policyNumber"]'), 'P-100'); container.querySelector('input[name="policyNumber"]').dispatchEvent(new Event('input', { bubbles: true })); });
  assert.doesNotMatch(container.textContent, /expected form/, 'the error cleared as the person edited');
  await click(byText(container, 'button', 'Next'));
  assert.equal(container.querySelector('[role="tab"][aria-selected="true"]').textContent.slice(1).trim(), 'Damage');
  assert.equal(document.activeElement, container.querySelector('[role="tab"][aria-selected="true"]'), 'the focus is on the new step');
  assert.ok(JSON.parse(localStorage.getItem('as-draft:st:intake')).policyNumber === 'P-100', 'the draft is kept in the browser');
  const select = container.querySelector('select[name="perilType"]');
  await React.act(async () => { select.value = 'Flood'; select.dispatchEvent(new Event('change', { bubbles: true })); });
  assert.ok(container.querySelector('input[name="depth"]'), 'a field shows by its visibleWhen');
  assert.equal(tabs().length, 3, 'and a step by its own');
  await key(tabs()[1], 'ArrowLeft');
  await flush();   // the step's tab takes the focus once it draws
  assert.equal(container.querySelector('input[name="policyNumber"]').value, 'P-100', 'Back keeps what was written');
  await key(document.activeElement, 'ArrowRight');
  await flush();
  assert.equal(container.querySelector('[role="tab"][aria-selected="true"]').textContent.slice(1).trim(), 'Damage');
  await click(byText(container, 'button', 'Next'));
  assert.match(container.textContent, /Water depth is required\./, 'the gate checks only the fields that show');
  await React.act(async () => { const d = container.querySelector('input[name="depth"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(d, '40'); d.dispatchEvent(new Event('input', { bubbles: true })); });
  await click(byText(container, 'button', 'Next'));
  await click(byText(container, 'button', 'Submit'));
  assert.equal(heard.actions.length, 1);
  assert.equal(heard.actions[0].name, 'submit_inspection');
  assert.deepEqual(heard.actions[0].context.values, { policyNumber: 'P-100', perilType: 'Flood', depth: 40 });
  // the A2UI Remix study (2026-12-14): a submit waits for its host's answer, so the draft stays until the write lands
  // (test/study-fixes.test.mjs answers it: saved clears the draft, refused keeps it)
  assert.ok(localStorage.getItem('as-draft:st:intake'), 'the draft waits for the host\'s answer');
  assert.match(container.querySelector('.as-stepper [role="status"]').textContent, /Sending/);
  await unmount();
});

const cards = [
  { _key: 'c-1', _rev: 3, status: 'Intake', title: 'Burst pipe', policy: 'P-100', assignee: 'ada', peril: 'Water' },
  { _key: 'c-2', _rev: 1, status: 'Intake', title: 'Kitchen fire', policy: 'P-300', peril: 'Fire' },
  { _key: 'c-3', _rev: 7, status: 'Review', title: 'Roof hail', policy: 'P-200', peril: 'Hail' },
];
const board = { id: 'board', component: 'Board', rows: '/cards', laneField: 'status', titleField: 'title', subtitleField: 'policy', badgeFields: ['peril'], assigneeField: 'assignee',
  lanes: [{ value: 'Intake', wip: 1 }, { value: 'Review' }, { value: 'Done' }],
  moveAction: { event: { name: 'move_claim', context: { id: { '@path': 'id' }, fromLane: { '@path': 'fromLane' }, toLane: { '@path': 'toLane' }, position: { '@path': 'position' }, rev: { '@path': 'rev' } } } },
  cardAction: { functionCall: { '@call': 'setValue', args: { path: '/_page/selectedId', value: { '@path': '_key' } } } } };

test('Board: a listbox per lane, the arrows move the selection, the menu and Ctrl+arrow move a card with {id, fromLane, toLane, position, rev}', async () => {
  ui.resetPageState();
  const { container, heard, unmount } = await draw('bd', [board], { cards });
  const lists = [...container.querySelectorAll('[role="listbox"]')];
  assert.equal(lists.length, 3);
  assert.equal(lists[0].getAttribute('aria-label'), 'Intake, 2 cards, limit 1, over the limit', 'the work-in-progress limit in words');
  assert.match(container.textContent, /over the limit/);
  const opts = () => [...container.querySelectorAll('[role="option"]')];
  assert.deepEqual(opts().map(o => o.tabIndex), [0, -1, 0], 'one tab stop per lane');
  opts()[0].focus();
  await key(opts()[0], 'ArrowDown');
  await flush();
  assert.equal(document.activeElement, opts()[1]);
  assert.equal(opts()[1].getAttribute('aria-selected'), 'true');
  await key(opts()[1], 'ArrowRight');
  await flush();
  assert.equal(document.activeElement.textContent.includes('Roof hail'), true, 'across lanes');
  await key(document.activeElement, 'Enter');
  await flush();
  assert.equal(ui.pageGet('/_page/selectedId'), 'c-3', 'Enter runs the card action (a client function here)');
  // the menu move: always there, for the selected card
  const moveButton = byText(container, 'button', 'Move to lane…');
  await click(moveButton);
  const items = [...container.querySelectorAll('[role="menuitem"]')];
  assert.deepEqual(items.map(i => i.textContent), ['Intake', 'Done'], 'every lane but its own');
  assert.equal(document.activeElement, items[0], 'the menu takes the focus');
  await key(items[0], 'ArrowDown');
  assert.equal(document.activeElement, items[1]);
  await click(items[1]);
  await flush();
  assert.deepEqual(heard.actions.at(-1).context, { id: 'c-3', fromLane: 'Review', toLane: 'Done', position: 0, rev: 7 });
  assert.equal(document.activeElement, moveButton, 'the focus goes back to the menu button');
  // the keyboard move
  opts()[0].focus();
  await key(opts()[0], 'ArrowRight', { ctrlKey: true });
  await flush();
  assert.deepEqual(heard.actions.at(-1).context, { id: 'c-1', fromLane: 'Intake', toLane: 'Review', position: 1, rev: 3 });
  // the pointer drag: drop on a lane
  await React.act(async () => {
    opts()[1].dispatchEvent(new Event('dragstart', { bubbles: true }));
    const lane = container.querySelectorAll('.as-board-lane')[2];
    lane.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
  });
  await flush();
  assert.deepEqual(heard.actions.at(-1).context, { id: 'c-2', fromLane: 'Intake', toLane: 'Done', position: 0, rev: 1 });
  assert.deepEqual(heard.problems, []);
  await unmount();
});

test('Board and Calendar follow the page filters they name; Calendar is a grid with arrow, Home, End and Page keys and moves by menu or drag', async () => {
  ui.resetPageState();
  const visits = [
    { _key: 'v-1', _rev: 2, start: '2026-12-14', title: 'Roof inspection', kind: 'roof' },
    { _key: 'v-2', _rev: 5, start: '2026-12-16T09:30:00Z', end: '2026-12-16T11:00:00Z', title: 'Basement survey', kind: 'water' },
  ];
  const cal = { id: 'cal', component: 'Calendar', rows: '/visits', startField: 'start', endField: 'end', titleField: 'title', categoryField: 'kind', date: '2026-12-14', view: 'month', filterBy: ['kind'],
    slotAction: { event: { name: 'new_visit', context: { start: { '@path': 'start' } } } },
    moveAction: { event: { name: 'move_visit', context: { id: { '@path': 'id' }, start: { '@path': 'start' }, end: { '@path': 'end' }, rev: { '@path': 'rev' } } } } };
  const { container, heard, unmount } = await draw('cl', [cal, { ...board, filterBy: ['peril'] }], { visits, cards });
  const grid = container.querySelector('[role="grid"]');
  assert.match(grid.getAttribute('aria-label'), /December 2026/);
  const focused = () => grid.querySelector('[role="gridcell"][tabindex="0"]');
  assert.match(cellName(focused()), /14 December|December 14/);
  assert.match(cellName(focused()), /1 event/);
  focused().focus();
  await key(focused(), 'ArrowRight'); await flush();
  assert.match(cellName(document.activeElement), /15/);
  await key(document.activeElement, 'ArrowDown'); await flush();
  assert.match(cellName(document.activeElement), /22/);
  await key(document.activeElement, 'Home'); await flush();
  assert.match(cellName(document.activeElement), /Monday/);
  await key(document.activeElement, 'End'); await flush();
  assert.match(cellName(document.activeElement), /Sunday/);
  await key(document.activeElement, 'PageDown'); await flush();
  assert.match(container.querySelector('[role="grid"]').getAttribute('aria-label'), /January 2027/);
  await key(document.activeElement, 'PageUp'); await flush();
  await key(document.activeElement, 'Enter'); await flush();
  assert.equal(heard.actions.at(-1).name, 'new_visit', 'Enter on a day runs slotAction');
  // move by the menu: select the event, then a date
  await click([...container.querySelectorAll('.as-cal-event')].find(b => /Roof inspection/.test(b.textContent)));
  const date = container.querySelector('.as-cal-move input[type="date"]');
  await React.act(async () => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(date, '2026-12-18'); date.dispatchEvent(new Event('input', { bubbles: true })); });
  await click(byText(container, '.as-cal-move button', 'Move'));
  await flush();
  assert.deepEqual(heard.actions.at(-1).context, { id: 'v-1', start: '2026-12-18', end: null, rev: 2 }, 'a date stays a date');
  // move by drag: a timed event keeps its time of day and its length
  await React.act(async () => {
    [...container.querySelectorAll('.as-cal-event')].find(b => /Basement/.test(b.textContent)).dispatchEvent(new Event('dragstart', { bubbles: true }));
    const target = [...grid.querySelectorAll('[role="gridcell"]')].find(c => /17 December|December 17/.test(cellName(c)));
    target.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
  });
  await flush();
  const moved = heard.actions.at(-1).context;
  assert.equal(moved.id, 'v-2');
  assert.equal(new Date(moved.end) - new Date(moved.start), 90 * 60_000, 'the length is kept');
  assert.equal(new Date(moved.start).getHours(), new Date('2026-12-16T09:30:00Z').getHours(), 'the time of day is kept, in the viewer\'s zone');
  // the page filters: Board and Calendar leave out what they do not admit
  await React.act(async () => { ui.pageSet('/_page/filters/kind', ['water']); ui.pageSet('/_page/filters/peril', ['Fire']); });
  assert.equal([...container.querySelectorAll('.as-cal-event')].some(b => /Roof inspection/.test(b.textContent)), false);
  assert.deepEqual([...container.querySelectorAll('[role="option"]')].map(o => o.querySelector('.as-board-card-title').textContent), ['Kitchen fire']);
  assert.ok(container.querySelector('.as-cal-legend'), 'the categories are named in a legend');
  for (const v of ['Week', 'Day', 'Agenda']) { await click(byText(container, '.as-cal-views button', v)); assert.equal(container.querySelector('.as-calendar').dataset.view, v.toLowerCase()); }
  await unmount();
  assert.deepEqual(work.movedTo('2026-12-14', '2026-12-16', '2026-12-20'), { start: '2026-12-20', end: '2026-12-22' });
});

test('RichEditor: a toolbar of labelled buttons with one tab stop, a preview, counts; it stores sanitized CommonMark', async () => {
  const { container, unmount } = await draw('re', [{ id: 'notes', component: 'RichEditor', value: '/notes', label: 'Adjuster notes', maxLength: 200 }], { notes: 'Roof checked' });
  await flush(50);
  const bar = container.querySelector('[role="toolbar"]');
  assert.ok(bar, 'the editor body loaded');
  const buttons = [...bar.querySelectorAll('button')];
  assert.deepEqual(buttons.map(b => b.querySelector('.as-visually-hidden').textContent), ['Heading', 'Bold', 'Italic', 'Code', 'Bulleted list', 'Numbered list', 'Checklist', 'Link', 'Quote',
    'Table', 'Add row', 'Add column', 'Remove row', 'Remove column']);
  assert.deepEqual(buttons.map(b => b.tabIndex), [0, ...Array(13).fill(-1)]);
  buttons[0].focus();
  await key(buttons[0], 'ArrowRight');
  assert.equal(document.activeElement, buttons[1]);
  assert.match(container.textContent, /2 words, 12 of 200 characters/);
  const area = container.querySelector('textarea');
  assert.equal(container.querySelector('label').textContent, 'Adjuster notes');
  await React.act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    set.call(area, '<script>alert(1)</script>Hi [x](javascript:alert(1)) <img src=x onerror=alert(1)>');
    area.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const stored = container.querySelector('textarea').value;
  assert.doesNotMatch(stored, /<script|<img|javascript:/i);
  assert.match(stored, /\[x\]\(#\)/);
  await click(byText(container, 'button', 'Preview'));
  assert.ok(container.querySelector('.as-richeditor-preview'));
  assert.equal(container.querySelector('.as-richeditor-preview script, .as-richeditor-preview img[onerror]'), null);
  await unmount();
});

test('a viz page mixes a work component through @catalogId; a catalog the app does not name is left out and said', async () => {
  const envelopes = [
    { version: '1.0', createSurface: { surfaceId: 'mix', catalogId: 'agentspaces-viz' } },
    { version: '1.0', updateComponents: { surfaceId: 'mix', components: [
      { id: 'root', component: 'Column', children: ['stat', 'board'] },
      { id: 'stat', component: 'Stat', label: 'Open', rows: '/cards', op: 'count' },
      { ...board, '@catalogId': WORK },
    ] } },
    { version: '1.0', updateDataModel: { surfaceId: 'mix', path: '/', value: { cards } } },
  ];
  const problems = [];
  const ok = await mount(React.createElement(ui.Surfaces, { envelopes, onProblem: p => problems.push(p), allowedCatalogs: ['agentspaces-viz', WORK] }));
  await flush();
  assert.ok(ok.container.querySelector('[data-component="Board"]'), 'the board draws on the viz page');
  assert.match(ok.container.querySelector('[data-component="Stat"]').textContent, /3/);
  assert.deepEqual(problems, []);
  await ok.unmount();
  const refused = [];
  const no = await mount(React.createElement(ui.Surfaces, { envelopes, onProblem: p => refused.push(p), allowedCatalogs: ['agentspaces-viz'] }));
  await flush();
  assert.equal(no.container.querySelector('[data-component="Board"]'), null);
  assert.ok(refused.some(p => /component board is on the catalog agentspaces-work, which this app does not name/.test(p)), refused.join('; '));
  await no.unmount();
});
