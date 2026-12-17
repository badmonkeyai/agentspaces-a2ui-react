// The client functions of agentspaces-viz: A2UI 1.0 catalog functions a component calls through its action's
// functionCall, run by the renderer on a person's press, never sent to the agent: setValue, toggleFilter, clearFilters,
// openPage, openOverlay, closeOverlay, copy, export and sequence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, click, key, React, ui } from './setup.mjs';

const flush = () => React.act(async () => { await new Promise(r => setTimeout(r, 10)); });
const button = (id, label, action) => [
  { id, component: 'Button', child: id + 'Text', action },
  { id: id + 'Text', component: 'Text', text: label },
];
const surface = (surfaceId, buttons, data, catalogId = 'agentspaces-viz') => {
  const parts = buttons.flatMap(([id, label, action]) => button(id, label, action));
  const out = [
    { version: '1.0', createSurface: { surfaceId, catalogId } },
    { version: '1.0', updateComponents: { surfaceId, components: [{ id: 'root', component: 'Column', children: buttons.map(b => b[0]) }, ...parts] } },
  ];
  if (data) out.push({ version: '1.0', updateDataModel: { surfaceId, path: '/', value: data } });
  return out;
};
const fc = (call, args) => ({ functionCall: { '@call': call, ...(args ? { args } : {}) } });
async function draw(envelopes, extra = {}) {
  const heard = { actions: [], problems: [], calls: [] };
  const m = await mount(React.createElement(ui.Surfaces, { envelopes, onAction: a => heard.actions.push(a), onProblem: p => heard.problems.push(p), onFunctionCall: c => { heard.calls.push(c); return true; }, ...extra }));
  await flush();
  return { ...m, heard };
}
const press = async (container, label) => {
  const b = [...container.querySelectorAll('button')].find(x => x.textContent.trim() === label);
  assert.ok(b, 'a button ' + label);
  await click(b);
  await flush();
};

test('the renderer holds the nine client functions, declared on agentspaces-viz and on the catalogs that draw its components', () => {
  assert.deepEqual([...ui.CLIENT_FUNCTION_NAMES], ['setValue', 'toggleFilter', 'clearFilters', 'openPage', 'openOverlay', 'closeOverlay', 'copy', 'export', 'sequence']);
  for (const id of ['agentspaces-viz', 'agentspaces-widgets', 'agentspaces-geo']) {
    const cat = ui.catalogs().find(c => c.id === id);
    for (const n of ui.CLIENT_FUNCTION_NAMES) assert.ok(cat.functions.has(n), id + ' runs ' + n);
    assert.ok(ui.runsInRenderer(id, 'setValue'));
  }
  assert.equal(ui.runsInRenderer('', 'setValue'), false, 'a surface on no catalog of ours sends it to its agent, as A2UI 1.0 routes');
  for (const f of ui.CLIENT_FUNCTIONS) assert.equal(f.requiresUserActivation, true, f.name + ' runs only on a press');
});

test('setValue, toggleFilter and clearFilters change the page state on a press, with nothing sent to the agent', async () => {
  ui.resetPageState();
  const { container, heard, unmount } = await draw(surface('s', [
    ['pick', 'Pick', fc('setValue', { path: '/_page/selectedId', value: { '@path': '/rows/0/id' } })],
    ['form', 'Form', fc('setValue', { path: '/form/status', value: 'Open' })],
    ['fire', 'Fire', fc('toggleFilter', { field: 'peril', value: 'Fire' })],
    ['flood', 'Flood', fc('toggleFilter', { field: 'peril', value: 'Flood' })],
    ['clear', 'Clear', fc('clearFilters')],
  ], { rows: [{ id: 'c-1' }] }));
  await press(container, 'Pick');
  assert.equal(ui.pageGet('/_page/selectedId'), 'c-1', 'the binding resolved on the press');
  await press(container, 'Fire'); await press(container, 'Flood');
  assert.deepEqual(ui.pageGet('/_page/filters/peril'), ['Fire', 'Flood']);
  assert.equal(ui.admitsValue(ui.filtersOn(['peril']), 'peril', 'Fire'), true);
  assert.equal(ui.admitsValue(ui.filtersOn(['peril']), 'peril', 'Hail'), false);
  await press(container, 'Fire');
  assert.deepEqual(ui.pageGet('/_page/filters/peril'), ['Flood'], 'a second press removes it');
  await press(container, 'Clear');
  assert.equal(ui.pageGet('/_page/filters'), undefined);
  assert.equal(ui.admitsValue(ui.filtersOn(['peril']), 'peril', 'Hail'), true, 'no filter admits every value');
  assert.deepEqual(heard.actions, []);
  assert.deepEqual(heard.calls, [], 'no client function went to the agent');
  assert.deepEqual(heard.problems, []);
  await unmount();
  // a write outside /_page/ and /form/ fails its declaration: the surface's update is refused and named
  const bad = await draw(surface('b', [['bad', 'Bad', fc('setValue', { path: '/rows/0/id', value: 'x' })]]));
  assert.equal(bad.container.querySelectorAll('button').length, 0);
  assert.ok(bad.heard.problems.some(p => /setValue/.test(p) && /path/.test(p)), bad.heard.problems.join('; '));
  await bad.unmount();
});

test('a sequence runs its steps in order, ends with an event that names its source, and a failing step stops the rest', async () => {
  ui.resetPageState();
  const { container, heard, unmount } = await draw(surface('q', [
    ['go', 'Go', fc('sequence', { calls: [
      { call: 'setValue', args: { path: '/_page/selectedId', value: 'c-5' } },
      { call: 'toggleFilter', args: { field: 'status', value: 'Open' } },
      { event: { name: 'picked', context: { id: { '@path': '/id' } } } },
    ] })],
    ['stop', 'Stop', fc('sequence', { calls: [
      { call: 'setValue', args: { path: '/_page/first', value: 1 } },
      { call: 'openPage', args: { page: 'nowhere' } },
      { call: 'setValue', args: { path: '/_page/never', value: 1 } },
    ] })],
  ], { id: 'c-5' }));
  await press(container, 'Go');
  assert.equal(ui.pageGet('/_page/selectedId'), 'c-5');
  assert.deepEqual(ui.pageGet('/_page/filters/status'), ['Open']);
  assert.equal(heard.actions.length, 1);
  assert.equal(heard.actions[0].name, 'picked');
  assert.deepEqual(heard.actions[0].context, { id: 'c-5' });
  assert.equal(heard.actions[0].sourceComponentId, 'go', 'the event names the component the sequence ran for');
  await press(container, 'Stop');
  assert.equal(ui.pageGet('/_page/first'), 1);
  assert.equal(ui.pageGet('/_page/never'), undefined, 'the failure stopped the rest');
  assert.ok(heard.problems.some(p => /openPage/.test(p)), 'and said why');
  assert.deepEqual(heard.calls, []);
  await unmount();
});

test('openPage, openOverlay and closeOverlay drive the shell; the overlay takes the focus and gives it back', async () => {
  ui.resetPageState();
  history.replaceState(null, '', '#page=intake');
  const envelopes = {
    intake: surface('intake', [
      ['toCases', 'To cases', fc('openPage', { page: 'cases', params: { selectedId: 'c-3' } })],
      ['edit', 'Edit', fc('openOverlay', { surface: 'editor', as: 'drawer', title: 'Edit case', width: '420px' })],
      ['ghost', 'Ghost', fc('openOverlay', { surface: 'ghost', as: 'modal' })],
    ]),
    cases: surface('cases', []),
    editor: surface('editor', [['done', 'Done', fc('closeOverlay')]]),
  };
  const problems = [];
  const render = id => React.createElement(ui.Surfaces, { envelopes: envelopes[id] ?? [], onProblem: p => problems.push(p) });
  const { container, unmount } = await mount(React.createElement(ui.Pages, { surfaces: ['intake', 'cases', 'editor'], render,
    shell: { nav: { kind: 'tabs', pages: [{ page: 'intake', title: 'Intake' }, { page: 'cases', title: 'Cases' }] } } }));
  await flush();
  const edit = [...container.querySelectorAll('button')].find(b => b.textContent.trim() === 'Edit');
  edit.focus();
  await press(container, 'Edit');
  const dialog = container.querySelector('.as-overlay[data-page="editor"]');
  assert.ok(dialog && !dialog.hidden, 'the drawer opened');
  assert.equal(dialog.getAttribute('aria-label'), 'Edit case');
  assert.equal(dialog.style.getPropertyValue('--as-overlay-w'), '420px');
  assert.ok(dialog.classList.contains('as-overlay-drawer'));
  assert.equal(document.activeElement, dialog.querySelector('.as-overlay-close'));
  assert.ok(container.querySelector('.as-shell-content').hasAttribute('inert'), 'the page is inert under it');
  await press(container, 'Done');
  assert.equal(container.querySelector('.as-overlay[data-page="editor"]').hidden, true, 'closeOverlay closed it; it stays mounted');
  assert.equal(document.activeElement, edit, 'the focus went back');
  await press(container, 'Edit');
  await key(container.querySelector('.as-overlay[data-page="editor"] .as-overlay-close'), 'Escape');
  assert.equal(container.querySelector('.as-overlay[data-page="editor"]').hidden, true, 'Escape closes it');
  await press(container, 'Ghost');
  assert.ok(problems.some(p => /openOverlay/.test(p)), 'a surface the page does not have is refused and named');
  await press(container, 'To cases');
  assert.equal(ui.readFragment().get('page'), 'cases');
  assert.equal(ui.pageGet('/_page/selectedId'), 'c-3', 'the page values were set first');
  assert.equal(container.querySelector('[role="tab"][aria-selected="true"]').textContent, 'Cases');
  await unmount();
});

test('copy writes the clipboard; export saves the rows as CSV with formula cells neutralized, or hands them to the host', async () => {
  const copied = [];
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { copied.push(t); } }, configurable: true });
  const saved = [];
  const created = URL.createObjectURL; const revoked = URL.revokeObjectURL;
  URL.createObjectURL = blob => { saved.push(blob); return 'blob:x'; };
  URL.revokeObjectURL = () => undefined;
  try {
    const rows = [{ id: 'c-1', note: '=HYPERLINK("http://x")', amount: 12, _key: 'k1' }, { id: 'c-2', note: 'a, "b"', amount: -3, extra: '@sum' }];
    const { container, heard, unmount } = await draw(surface('e', [
      ['cp', 'Copy', fc('copy', { value: { '@path': '/rows/0/id' } })],
      ['csv', 'CSV', fc('export', { binding: '/rows', format: 'csv', name: 'Open claims' })],
      ['host', 'Host', fc('export', { binding: '/rows', format: 'csv' })],
    ], { rows }));
    await press(container, 'Copy');
    assert.deepEqual(copied, ['c-1']);
    await press(container, 'CSV');
    assert.equal(saved.length, 1);
    const text = await saved[0].text();
    assert.equal(text, 'id,note,amount,extra\r\nc-1,"\'=HYPERLINK(""http://x"")",12,\r\nc-2,"a, ""b""",-3,\'@sum\r\n');
    ui.exporters.set('e', (binding, format) => { saved.push({ binding, format }); return true; });
    await press(container, 'Host');
    assert.deepEqual(saved[1], { binding: '/rows', format: 'csv' }, 'the host took it (a server-paged binding goes to its export route)');
    ui.exporters.delete('e');
    assert.deepEqual(heard.problems, []);
    await unmount();
  } finally {
    URL.createObjectURL = created; URL.revokeObjectURL = revoked;
  }
  for (const v of ['=1+1', '+1', '-2+3', '-1e', '@A1', '\tx', '\rx']) assert.ok(ui.csvCell(v).replace(/^"/, '').startsWith("'"), JSON.stringify(v) + ' is neutralized');
  // a number held as text (a decimal's exact text) stays a number, as the feed's ExportDoor writes it
  for (const v of ['-1', '-12.50', '0.5', '-3e7']) assert.equal(ui.csvCell(v), v, JSON.stringify(v) + ' stays a number');
  assert.equal(ui.csvCell(-12.5), '-12.5', 'a number stays a number');
});

test('an agent function of the same surface still goes to the agent; a client function is never rewritten into one', async () => {
  const c = { id: 'b', component: 'Button', action: fc('setValue', { path: '/_page/x', value: 1 }) };
  assert.equal(ui.withAgentCalls(c, 'p:', 'agentspaces-viz'), c, 'a client function stays the renderer\'s');
  const seq = ui.withAgentCalls({ id: 'b', component: 'Button', action: fc('sequence', { calls: [{ call: 'closeOverlay' }] }) }, 'p:', 'agentspaces-viz');
  assert.equal(seq.action.functionCall.args.source, 'b', 'a sequence learns its component');
  const agent = ui.withAgentCalls({ id: 'b', component: 'Button', action: fc('lookUp', { q: 1 }) }, 'p:', 'agentspaces-viz');
  assert.equal(agent.action.event.name, 'p:lookUp');
});
