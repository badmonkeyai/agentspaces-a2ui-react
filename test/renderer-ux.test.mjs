// The renderer and its work components as a person uses them (the A2UI Remix adversarial review, reviewer 1, items 8 to
// 23): a Board's press only selects, its card action runs from Open or a double activation, a touch user moves a card
// through the menu; drags carry their id as text/plain; a lane and a legend category originate the page's cross-filter;
// a PNG export draws the chart whose menu was pressed with its look inlined, a CSV the rows the page filters admit; a
// basic node that throws is contained; a required checkbox wants a tick; the editor keeps autolinks and text that only
// looks like a tag; a month's "+N more" opens its day, and the week and the day are a grid of hour slots by keyboard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mount, key, click, React, ui, work } from './setup.mjs';

const flush = (ms = 10) => React.act(async () => { await new Promise(r => setTimeout(r, ms)); });
async function draw(id, components, data, catalogId = 'agentspaces-work') {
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
const byText = (root, sel, text) => [...root.querySelectorAll(sel)].find(b => b.textContent.trim() === text);
const fc = (call, args) => ({ functionCall: { '@call': call, args } });
/** A drag event carrying a DataTransfer stand-in that records what was set. */
function dragEvent(type, data = {}) {
  const set = [];
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'dataTransfer', { value: { setData: (k, v) => { set.push([k, v]); data[k] = v; }, getData: k => data[k] ?? '', effectAllowed: 'all', dropEffect: 'none' } });
  return { e, set };
}

const cards = [
  { _key: 'c-1', _rev: 3, status: 'Intake', title: 'Burst pipe' },
  { _key: 'c-2', _rev: 1, status: 'Intake', title: 'Kitchen fire' },
  { _key: 'c-3', _rev: 7, status: 'Review', title: 'Roof hail' },
];
const board = { id: 'board', component: 'Board', rows: '/cards', laneField: 'status', titleField: 'title', lanes: [{ value: 'Intake' }, { value: 'Review' }, { value: 'Done' }],
  moveAction: { event: { name: 'move_claim', context: { id: { '@path': 'id' }, toLane: { '@path': 'toLane' } } } },
  cardAction: { event: { name: 'open_claim', context: { id: { '@path': '_key' } } } },
  // toggleFilter's field is a name the feed checks as written; the lane's value is bound from what the lane passes
  laneAction: fc('toggleFilter', { field: 'status', value: { '@path': 'value' } }) };

test('Board (r1 8): a press selects a card and opens nothing; Open, a double click and Enter run cardAction; a touch user moves a card through the menu', async () => {
  ui.resetPageState();
  const { container, heard, unmount } = await draw('ux-board', [board], { cards });
  const card = t => [...container.querySelectorAll('[role="option"]')].find(o => o.textContent.includes(t));
  await click(card('Roof hail'));
  await flush();
  assert.equal(card('Roof hail').getAttribute('aria-selected'), 'true', 'the press selected the card');
  assert.deepEqual(heard.actions, [], 'and ran no card action: the page stays');
  // the touch path: tap a card, then the lane menu, then a lane
  await click(card('Kitchen fire'));
  await click(byText(container, 'button', 'Move to lane…'));
  await click(byText(container, '[role="menuitem"]', 'Done'));
  await flush();
  assert.deepEqual(heard.actions.map(a => [a.name, a.context]), [['move_claim', { id: 'c-2', toLane: 'Done' }]], 'the tapped card moved through the menu, nothing else ran');
  const open = container.querySelector('.as-board-open');
  assert.equal(open.getAttribute('aria-label'), 'Open Kitchen fire', 'Open names the selected card');
  await click(open);
  await flush();
  assert.deepEqual(heard.actions.at(-1).context, { id: 'c-2' }, 'Open runs cardAction for the selected card');
  await React.act(async () => { card('Burst pipe').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
  await flush();
  assert.deepEqual(heard.actions.at(-1).context, { id: 'c-1' }, 'a double click runs it');
  card('Roof hail').focus();
  await key(card('Roof hail'), 'Enter');
  await flush();
  assert.deepEqual(heard.actions.at(-1).context, { id: 'c-3' }, 'and so does Enter');
  assert.deepEqual(heard.problems, []);
  await unmount();
});

test('Board and Calendar drags (r1 9) set the id as text/plain, which Firefox needs to start a drag, and a drop reads it', async () => {
  ui.resetPageState();
  const visits = [{ _key: 'v-1', _rev: 2, start: '2026-12-14', title: 'Roof inspection' }];
  const cal = { id: 'cal', component: 'Calendar', rows: '/visits', startField: 'start', titleField: 'title', date: '2026-12-14', view: 'month',
    moveAction: { event: { name: 'move_visit', context: { id: { '@path': 'id' }, start: { '@path': 'start' } } } } };
  const { container, heard, unmount } = await draw('ux-drag', [board, cal], { cards, visits });
  const option = [...container.querySelectorAll('[role="option"]')].find(o => o.textContent.includes('Burst pipe'));
  const start = dragEvent('dragstart');
  await React.act(async () => { option.dispatchEvent(start.e); });
  assert.deepEqual(start.set, [['text/plain', 'c-1']], 'the card\'s id is the drag\'s data');
  const ev = [...container.querySelectorAll('.as-cal-event')].find(b => /Roof inspection/.test(b.textContent));
  const calStart = dragEvent('dragstart');
  await React.act(async () => { ev.dispatchEvent(calStart.e); });
  assert.deepEqual(calStart.set, [['text/plain', 'v-1']], 'the event\'s id is the drag\'s data');
  // the drags end (cancelled), so nothing of them is left; a drop whose drag began elsewhere (another window of the
  // page) reads the id from the data
  await React.act(async () => { option.dispatchEvent(new Event('dragend', { bubbles: true })); ev.dispatchEvent(new Event('dragend', { bubbles: true })); });
  const drop = dragEvent('drop', { 'text/plain': 'c-3' });
  await React.act(async () => { container.querySelectorAll('.as-board-lane')[2].dispatchEvent(drop.e); });
  await flush();
  assert.deepEqual(heard.actions.filter(a => a.name === 'move_claim').at(-1)?.context, { id: 'c-3', toLane: 'Done' });
  await unmount();
});

test('Board lanes and Calendar categories (r1 12) originate the cross-filter: laneAction and categoryAction run toggleFilter, and the other views follow', async () => {
  ui.resetPageState();
  const visits = [{ _key: 'v-1', start: '2026-12-14', title: 'Roof inspection', kind: 'roof' }, { _key: 'v-2', start: '2026-12-15', title: 'Basement survey', kind: 'water' }];
  const cal = { id: 'cal', component: 'Calendar', rows: '/visits', startField: 'start', titleField: 'title', categoryField: 'kind', date: '2026-12-14', view: 'month',
    categoryAction: fc('toggleFilter', { field: 'kind', value: { '@path': 'value' } }) };
  const table = { id: 'list', component: 'DataTable', rows: '/cards', columns: [{ key: 'title', title: 'Title' }], filterBy: ['status'], '@catalogId': 'agentspaces-viz' };
  const visitsTable = { id: 'vlist', component: 'DataTable', rows: '/visits', columns: [{ key: 'title', title: 'Title' }], filterBy: ['kind'], '@catalogId': 'agentspaces-viz' };
  const { container, heard, unmount } = await draw('ux-xf', [board, cal, table, visitsTable], { cards, visits });
  const titles = id => [...container.querySelectorAll(`[data-surface-id="ux-xf"] [data-component="DataTable"]`)].map(t => t)[id === 'list' ? 0 : 1].querySelector('tbody').textContent;
  const lane = byText(container, '.as-board-lane-btn', 'Review');
  assert.ok(lane, 'a lane\'s head is a button');
  await click(lane);
  await flush();
  assert.deepEqual(ui.pageGet('/_page/filters/status'), ['Review'], 'the lane toggled its filter');
  assert.equal(lane.getAttribute('aria-pressed'), 'true');
  assert.match(titles('list'), /Roof hail/);
  assert.doesNotMatch(titles('list'), /Burst pipe/, 'the table follows the lane');
  const roof = byText(container, '.as-cal-category', 'roof');
  assert.ok(roof, 'a legend category is a button');
  await click(roof);
  await flush();
  assert.deepEqual(ui.pageGet('/_page/filters/kind'), ['roof']);
  assert.equal(roof.getAttribute('aria-pressed'), 'true');
  assert.doesNotMatch(titles('vlist'), /Basement/, 'the visits table follows the category');
  await click(lane);
  await flush();
  assert.equal(ui.pageGet('/_page/filters/status'), undefined, 'a second press clears it');
  assert.deepEqual(heard.actions, [], 'nothing went to the agent');
  await unmount();
});

test('a PNG export (r1 10) rasterizes the chart whose menu was pressed, its look inlined so the CSS variables resolve', async () => {
  ui.resetPageState();
  const rows = [{ q: 'Q1', v: 3 }, { q: 'Q2', v: 5 }];
  const chart = (id, title) => ({ id, component: 'Visualize', rows: '/rows', mark: 'column', x: 'q', y: 'v', title, export: ['png'] });
  const saved = []; const drawn = [];
  const was = { Image: globalThis.Image, create: URL.createObjectURL, revoke: URL.revokeObjectURL, getContext: HTMLCanvasElement.prototype.getContext, toBlob: HTMLCanvasElement.prototype.toBlob };
  // the browser's rasterizer stands in: an image that loads at once, a canvas that hands back a PNG
  Object.defineProperty(globalThis, 'Image', { configurable: true, writable: true, value: class { set src(v) { drawn.push(decodeURIComponent(v.replace(/^data:image\/svg\+xml;charset=utf-8,/, ''))); setTimeout(() => this.onload?.(), 0); } } });
  HTMLCanvasElement.prototype.getContext = () => ({ scale() {}, drawImage() {} });
  HTMLCanvasElement.prototype.toBlob = cb => cb(new Blob(['png'], { type: 'image/png' }));
  URL.createObjectURL = b => { saved.push(b); return 'blob:x'; };
  URL.revokeObjectURL = () => undefined;
  try {
    const { container, heard, unmount } = await draw('ux-png', [chart('first', 'First chart'), chart('second', 'Second chart')], { rows }, 'agentspaces-viz');
    const second = [...container.querySelectorAll('[data-component="Visualize"]')][1];
    // a bar draws in a CSS variable of the look; the browser's computed style resolves it (happy-dom computes no SVG
    // paint, so a stand-in resolves var(--probe) as a browser does)
    for (const bar of second.querySelectorAll('svg path')) bar.style.setProperty('fill', 'var(--probe)');
    const computed = window.getComputedStyle;
    window.getComputedStyle = el => { const cs = computed.call(window, el); return { getPropertyValue: p => (p === 'fill' && /var\(--probe\)/.test(el.getAttribute('style') ?? '') ? 'rgb(1, 2, 3)' : cs.getPropertyValue(p)) }; };
    try {
      await click(second.querySelector('.as-export > button'));
      await click(byText(second, '.as-export-menu button', 'PNG (image)'));
      await flush(30);
    } finally { window.getComputedStyle = computed; }
    assert.deepEqual(heard.problems, []);
    assert.equal(saved.length, 1, 'a PNG was saved');
    assert.equal(drawn.length, 1);
    assert.match(drawn[0], /Second chart/, 'the chart whose menu was pressed, not the surface\'s first');
    assert.doesNotMatch(drawn[0], /First chart/);
    assert.match(drawn[0], /fill:rgb\(1, 2, 3\)/, 'each element\'s computed fill is written inline');
    assert.doesNotMatch(drawn[0], /var\(--/, 'no variable is left for the image to miss');
    await unmount();
  } finally {
    Object.defineProperty(globalThis, 'Image', { configurable: true, writable: true, value: was.Image }); URL.createObjectURL = was.create; URL.revokeObjectURL = was.revoke;
    HTMLCanvasElement.prototype.getContext = was.getContext; HTMLCanvasElement.prototype.toBlob = was.toBlob;
  }
});

test('a local CSV export (r1 11) holds the rows the page filters admit, as the table shows them', async () => {
  ui.resetPageState();
  const saved = [];
  const was = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  URL.createObjectURL = b => { saved.push(b); return 'blob:x'; };
  URL.revokeObjectURL = () => undefined;
  try {
    const table = { id: 'list', component: 'DataTable', rows: '/cards', columns: [{ key: 'title', title: 'Title' }, { key: 'status', title: 'Status' }], filterBy: ['status'], export: ['csv'] };
    const { container, unmount } = await draw('ux-csv', [table], { cards: cards.map(({ _key, _rev, ...c }) => c) }, 'agentspaces-viz');
    await React.act(async () => { ui.pageSet('/_page/filters/status', ['Intake']); });
    await click(container.querySelector('.as-export > button'));
    await click(byText(container, '.as-export-menu button', 'CSV (spreadsheet)'));
    await flush();
    assert.equal(saved.length, 1);
    assert.equal(await saved[0].text(), 'status,title\r\nIntake,Burst pipe\r\nIntake,Kitchen fire\r\n', 'the Review card the filter leaves out is not exported');
    await unmount();
  } finally {
    URL.createObjectURL = was.create; URL.revokeObjectURL = was.revoke;
  }
});

test('a basic-catalog node that throws while it draws (r1 17) is contained in its place; its siblings draw and the fault is a problem', async () => {
  ui.resetPageState();
  const envelopes = [
    { version: '1.0', createSurface: { surfaceId: 'ux-basic', catalogId: 'agentspaces-viz' } },
    { version: '1.0', updateComponents: { surfaceId: 'ux-basic', components: [{ id: 'root', component: 'Column', children: ['bad', 'good'] },
      { id: 'bad', component: 'Text', text: 'About to break' }, { id: 'good', component: 'Text', text: 'Still drawn' }] } },
  ];
  const problems = [];
  const m = await mount(React.createElement(ui.Surfaces, { envelopes, onProblem: p => problems.push(p) }));
  await flush(20);
  // the basic Text is web_core's element, drawn by Lit: make its own drawing throw (its markdown renderer fails), then
  // ask it to draw again, as a new property would
  const bad = [...m.container.querySelectorAll('a2ui-basic-text')].find(el => /About to break/.test(el.textContent));
  assert.ok(bad, 'the basic Text drew first');
  Object.defineProperty(bad, 'markdownRenderer', { configurable: true, get() { throw new Error('the markdown broke'); } });
  bad.requestUpdate();
  await React.act(async () => { await bad.updateComplete.catch(() => undefined); await new Promise(r => setTimeout(r, 10)); });
  const fault = m.container.querySelector('[role="alert"].as-fault[data-fault-id="bad"]');
  assert.ok(fault, 'the node draws the fault notice in its place');
  assert.equal(fault.dataset.faultType, 'Text');
  assert.equal(fault.textContent, 'The Text bad could not be drawn.');
  assert.match(m.text(), /Still drawn/, 'its sibling draws');
  assert.ok(problems.some(p => /the Text bad could not be drawn: the markdown broke/.test(p)), problems.join('; '));
  // fixed, it draws again on its next update
  delete bad.markdownRenderer;
  bad.requestUpdate();
  await React.act(async () => { await bad.updateComplete; });
  assert.equal(m.container.querySelector('[data-fault-id="bad"]'), null, 'the fault cleared');
  assert.match(m.text(), /About to break/);
  await m.unmount();
});

test('a required checkbox or switch (r1 21) is empty while unticked, after a tick and an untick too', () => {
  for (const type of ['checkbox', 'switch']) {
    const f = { name: 'agree', label: 'I agree', type, required: true };
    assert.equal(ui.checkField(f, false), 'I agree is required.', type + ': unticked is not an answer');
    assert.equal(ui.checkField(f, undefined), 'I agree is required.');
    assert.equal(ui.checkField(f, true), '');
    assert.equal(ui.checkField({ ...f, required: false }, false), '', 'an optional one may stay unticked');
  }
  assert.equal(ui.checkField({ name: 'n', label: 'Count', type: 'number', required: true }, 0), '', 'a zero is still an answer');
});

test('the RichEditor (r1 22) keeps CommonMark autolinks and text that only looks like a tag, and takes out real tags', async () => {
  const { container, unmount } = await draw('ux-re', [{ id: 'notes', component: 'RichEditor', value: '/notes', label: 'Notes' }], { notes: '' });
  await flush(50);
  const type = async text => {
    await React.act(async () => {
      const area = container.querySelector('textarea');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(area, text);
      area.dispatchEvent(new Event('input', { bubbles: true }));
    });
    return container.querySelector('textarea').value;
  };
  assert.equal(await type('See <https://example.com/a?b=1> or <ada@example.com>.'), 'See <https://example.com/a?b=1> or <ada@example.com>.', 'autolinks stay');
  assert.equal(await type('if a<b and c>d then <name> wins'), 'if a<b and c>d then <name> wins', 'text that only looks like a tag stays');
  assert.equal(await type('x <b>bold</b> <div class="a">y</div> <img src=x onerror=alert(1)> <x-frame onload=go()>z'), 'x bold y  z', 'real and custom elements\' tags go');
  assert.equal(await type('<b only c> <svg/onload=alert(1)>'), '<b only c> ', 'a handler goes, words stay');
  assert.equal(await type('go <javascript:alert(1)> now'), 'go javascript:alert(1) now', 'an autolink to another scheme is text, never a link');
  await unmount();
});

test('Calendar (r1 23): "+N more" is a button that opens the day; the week and the day are hour slots moved by the arrow keys', async () => {
  ui.resetPageState();
  const visits = [1, 2, 3, 4, 5].map(i => ({ _key: 'v-' + i, start: `2026-12-16T${String(8 + i).padStart(2, '0')}:00:00`, title: 'Visit ' + i }))
    .concat([{ _key: 'a-1', start: '2026-12-17', title: 'All-day audit' }]);
  const cal = { id: 'cal', component: 'Calendar', rows: '/visits', startField: 'start', titleField: 'title', date: '2026-12-16', view: 'month',
    slotAction: { event: { name: 'new_visit', context: { start: { '@path': 'start' }, end: { '@path': 'end' } } } } };
  const { container, heard, unmount } = await draw('ux-cal', [cal], { visits });
  const more = byText(container, 'button.as-cal-more', '+2 more');
  assert.ok(more, '"+2 more" is a button');
  await click(more);
  await flush();
  assert.equal(container.querySelector('.as-calendar').dataset.view, 'day', 'it opens the day view');
  const grid = container.querySelector('table[role="grid"].as-cal-slots');
  assert.ok(grid, 'the day is a grid of slots');
  assert.match(grid.getAttribute('aria-label'), /16 December|December 16/);
  const rowNames = [...grid.querySelectorAll('[role="rowheader"]')].map(h => h.textContent);
  assert.equal(rowNames[0], 'All day');
  assert.ok(rowNames.length >= 11, 'hour slots from 8 to 18 at least: ' + rowNames.length);
  assert.equal(grid.querySelectorAll('.as-cal-event').length, 5, 'every event of the day shows in its hour');
  assert.equal(document.activeElement, grid.querySelector('[data-slot$="|all"]'), 'the day\'s first slot has the focus');
  await key(document.activeElement, 'ArrowDown'); await flush();
  assert.match(document.activeElement.querySelector('.as-cal-name').textContent, /08:00|8:00/, 'down to the first hour');
  await key(document.activeElement, 'ArrowDown'); await flush();
  await key(document.activeElement, 'Enter'); await flush();
  const asked = heard.actions.at(-1);
  assert.equal(asked.name, 'new_visit');
  assert.equal(new Date(asked.context.start).getHours(), 9, 'Enter runs slotAction with the slot\'s start');
  assert.equal(new Date(asked.context.end) - new Date(asked.context.start), 3_600_000, 'and its end an hour later');
  // the week: seven days, the arrows move a day across
  await click(byText(container, '.as-cal-views button', 'Week'));
  await flush();
  const week = container.querySelector('table[role="grid"].as-cal-slots.as-cal-week');
  assert.equal(week.querySelectorAll('thead th').length, 8, 'a time column and seven days');
  const focused = () => week.querySelector('[role="gridcell"][tabindex="0"]');
  focused().focus();
  await key(focused(), 'ArrowRight'); await flush();
  assert.match(document.activeElement.querySelector('.as-cal-name').textContent, /17 December|December 17/, 'right moves a day');
  await key(document.activeElement, 'ArrowUp'); await flush();
  await key(document.activeElement, 'ArrowUp'); await flush();
  assert.match(document.activeElement.querySelector('.as-cal-name').textContent, /all day, 1 event/, 'up to the all-day row, which holds the date-only event');
  await key(document.activeElement, 'Enter'); await flush();
  assert.deepEqual(heard.actions.at(-1).context, { start: '2026-12-17', end: '2026-12-18' }, 'the all-day row\'s slot is the day\'s dates');
  await key(document.activeElement, 'End'); await flush();
  assert.match(document.activeElement.querySelector('.as-cal-name').textContent, /Sunday/, 'End goes to the week\'s last day');
  await unmount();
});

test('the stylesheet (r1 16) fixes nothing to the window but the page tools on its allow-list', () => {
  const css = readFileSync(new URL('../src/a2ui-react.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  // the page-level command palette (Ctrl or Cmd and K) belongs to a whole page, never to a surface or a preview
  const ALLOWED = ['.as-palette-backdrop'];
  const fixed = [...css.matchAll(/([^{}]+)\{[^}]*position\s*:\s*fixed/g)].map(m => m[1].trim().split(/\s*,\s*/)).flat();
  assert.deepEqual(fixed.filter(sel => !ALLOWED.includes(sel)), [], 'a rule fixed to the window escapes a studio\'s preview and an app\'s frame');
  assert.match(css, /\.as-confirm-backdrop\s*\{[^}]*position:\s*absolute/, 'the confirm sits within its surface');
});

test('dead code is gone (r1 18): no RAIL_NARROW, no filterAdmits, and the RichEditor is built once', () => {
  assert.equal('RAIL_NARROW' in ui, false);
  assert.equal('filterAdmits' in ui, false);
  assert.equal(typeof ui.registerRichEditorBody, 'function', 'markdown fields take the editor the work entry registers');
  const size = JSON.parse(readFileSync(new URL('../dist/size.json', import.meta.url), 'utf8'));
  const editors = [...Object.keys(size.library.chunks), ...Object.keys(size.work.chunks ?? {})].filter(k => /editor/.test(k));
  assert.deepEqual(editors, ['work-editor'], 'one build of the editor, the work entry\'s chunk');
  assert.ok(work.WORK_ID);
});
