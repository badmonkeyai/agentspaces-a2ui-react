// agentspaces-viz's page chrome (Drawer, FilterBar, Badge, ProgressBar, Breadcrumb, EmptyState, DiffViewer), Form v2
// (eighteen input types, sections, visibleWhen, a data card's schema, inline validation, a provider's field errors that
// clear as the person edits, file fields stored as {root, name, mime, size}), and Visualize's stacked bars, donut,
// sparkline and export menu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, key, click, React, ui } from './setup.mjs';

const flush = (ms = 10) => React.act(async () => { await new Promise(r => setTimeout(r, ms)); });
async function draw(id, components, data, extra = {}) {
  const heard = { actions: [], problems: [] };
  const envelopes = [
    { version: '1.0', createSurface: { surfaceId: id, catalogId: 'agentspaces-viz' } },
    { version: '1.0', updateComponents: { surfaceId: id, components: [{ id: 'root', component: 'Column', children: components.filter(c => !c.inner).map(c => c.id) }, ...components.map(({ inner, ...c }) => c)] } },
  ];
  if (data) envelopes.push({ version: '1.0', updateDataModel: { surfaceId: id, path: '/', value: data } });
  const m = await mount(React.createElement(ui.Surfaces, { envelopes, onAction: a => heard.actions.push(a), onProblem: p => heard.problems.push(p), ...extra }));
  await flush();
  return { ...m, heard };
}
const type = async (el, v) => React.act(async () => {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
});

test('the chrome: Badge and ProgressBar in words, a Breadcrumb that opens pages, an EmptyState with its action, a FilterBar of toggles', async () => {
  ui.resetPageState();
  const { container, heard, unmount } = await draw('ch', [
    { id: 'b', component: 'Badge', text: { '@path': '/state' }, tone: 'warning' },
    { id: 'p', component: 'ProgressBar', label: 'Inspections', value: '/done', max: 8 },
    { id: 'trail', component: 'Breadcrumb', items: [{ label: 'Cases', page: 'cases' }, { label: 'C-1' }] },
    { id: 'e', component: 'EmptyState', title: 'No cases', text: 'Nothing yet.', actionLabel: 'Start', action: { event: { name: 'start', context: { from: 'empty' } } } },
    { id: 'f', component: 'FilterBar', fields: [{ field: 'peril', label: 'Peril' }], rows: '/rows' },
  ], { state: 'Late', done: 6, rows: [{ peril: 'Fire' }, { peril: 'Flood' }, { peril: 'Fire' }] });
  assert.equal(container.querySelector('.as-badge.as-tone-warning').textContent, 'Late');
  const bar = container.querySelector('[role="progressbar"]');
  assert.equal(bar.getAttribute('aria-valuetext'), '6 of 8');
  assert.equal(bar.getAttribute('aria-valuenow'), '6');
  const nav = container.querySelector('nav[aria-label="Breadcrumb"]');
  assert.equal(nav.querySelector('[aria-current="page"]').textContent, 'C-1');
  await click([...container.querySelectorAll('button')].find(b => b.textContent === 'Start'));
  await flush();
  assert.deepEqual(heard.actions[0], { ...heard.actions[0], name: 'start', context: { from: 'empty' } });
  const chips = [...container.querySelectorAll('.as-chip')];
  assert.deepEqual(chips.map(c => c.textContent), ['Fire', 'Flood'], 'the options from the rows, once each');
  await click(chips[1]);
  await flush();
  assert.deepEqual(ui.pageGet('/_page/filters/peril'), ['Flood']);
  assert.equal(container.querySelector('.as-chip[aria-pressed="true"]').textContent, 'Flood');
  await click([...container.querySelectorAll('button')].find(b => /^Clear/.test(b.textContent)));
  await flush();
  assert.equal(ui.pageGet('/_page/filters/peril'), undefined);
  await unmount();
});

test('a Drawer opens over its surface, takes the focus, closes on Escape writing false, and gives the focus back', async () => {
  const { container, unmount } = await draw('dr', [
    { id: 'opener', component: 'Button', child: 'ot', action: { functionCall: { '@call': 'setValue', args: { path: '/form/drawer', value: true } } } },
    { id: 'ot', component: 'Text', text: 'Open', inner: true },
    { id: 'd', component: 'Drawer', title: 'Case', child: 'kv', open: '/form/drawer' },
    { id: 'kv', component: 'KeyValue', title: 'Facts', items: [{ label: 'Peril', value: 'Fire' }], inner: true },
  ], { form: { drawer: false } });
  const dialog = container.querySelector('.as-drawer[role="dialog"]');
  assert.equal(dialog.hidden, true);
  const opener = [...container.querySelectorAll('button')].find(b => b.textContent.trim() === 'Open');
  opener.focus();
  await click(opener);
  await flush();
  assert.equal(dialog.hidden, false);
  assert.equal(document.activeElement, dialog.querySelector('.as-drawer-close'));
  assert.match(dialog.textContent, /Peril/);
  await key(dialog.querySelector('.as-drawer-close'), 'Escape');
  await flush();
  assert.equal(dialog.hidden, true);
  assert.equal(document.activeElement, opener);
  await unmount();
});

test('Form v2: sections, visibleWhen, a schema\'s labels and rules, inline errors, a provider\'s errors that clear as the person edits', async () => {
  const schema = { type: 'object', required: ['policyNumber', 'email'], properties: {
    policyNumber: { type: 'string', title: 'Policy number', description: 'As printed on the policy.', pattern: 'P-\\d+' },
    email: { type: 'string', format: 'email', title: 'Contact email' },
    perilType: { type: 'string', enum: ['Fire', 'Flood'], title: 'Peril' },
    depth: { type: 'number', title: 'Water depth', minimum: 0, maximum: 500 },
    urgent: { type: 'boolean', title: 'Urgent' },
  } };
  const iri = 'urn:example:schema:insurance@1';
  const { container, heard, unmount } = await draw('fm', [{ id: 'intake', component: 'Form', schemaRef: iri, submitAction: 'submit', submitLabel: 'Submit inspection', cancelAction: 'cancel',
    sections: [{ title: 'Policy', columns: 2, fields: ['policyNumber', 'email'] }, { title: 'Damage', fields: ['perilType', { name: 'depth', visibleWhen: { field: 'perilType', eq: 'Flood' } }, { name: 'urgent', type: 'switch' },
      { name: 'rating', type: 'rating', label: 'Severity', max: 5 }, { name: 'photo', type: 'file', label: 'Photo', accept: 'image/*' }] }] }],
    { _schemas: { [iri]: schema } });
  assert.deepEqual([...container.querySelectorAll('legend')].map(l => l.textContent).slice(0, 2), ['Policy', 'Damage']);
  assert.ok(container.querySelector('.as-form-cols-2'));
  const label = container.querySelector('label[for$="-policyNumber"]');
  assert.equal(label.textContent, 'Policy number *', 'the label from the schema, required marked');
  assert.match(container.textContent, /As printed on the policy\./, 'the help from the schema');
  assert.equal(container.querySelector('input[name="depth"]'), null, 'hidden until its visibleWhen holds');
  assert.equal(container.querySelector('input[name="urgent"]').getAttribute('role'), 'switch');
  await click([...container.querySelectorAll('button')].find(b => b.textContent === 'Submit inspection'));
  assert.match(container.querySelector('[role="alert"]').textContent, /2 fields need attention: Policy number, Contact email/);
  assert.equal(document.activeElement, container.querySelector('input[name="policyNumber"]'));
  assert.equal(heard.actions.length, 0, 'nothing is sent while a field is wrong');
  await type(container.querySelector('input[name="policyNumber"]'), 'P-7');
  await type(container.querySelector('input[name="email"]'), 'ada@example.com');
  await type(container.querySelector('select[name="perilType"]'), 'Flood');
  assert.ok(container.querySelector('input[name="depth"]'), 'now it shows');
  await type(container.querySelector('input[name="depth"]'), '900');
  await click([...container.querySelectorAll('button')].find(b => b.textContent === 'Submit inspection'));
  assert.match(container.textContent, /Water depth is at most 500\./);
  await type(container.querySelector('input[name="depth"]'), '40');
  await click([...container.querySelectorAll('button')].find(b => b.textContent === 'Submit inspection'));
  await flush();
  assert.equal(heard.actions.at(-1).name, 'submit');
  assert.deepEqual(heard.actions.at(-1).context, { values: { policyNumber: 'P-7', email: 'ada@example.com', perilType: 'Flood', depth: 40 }, schemaRef: iri });
  await unmount();
  // a provider's refusal at the errors path shows beside its field and clears as the person edits it
  const r = await draw('fe', [{ id: 'f2', component: 'Form', submitAction: 'save', fields: [{ name: 'policyNumber', label: 'Policy number' }] }],
    { form: { f2: { policyNumber: 'P-1', _errors: { policyNumber: 'This policy is closed.' } } } });
  const input = r.container.querySelector('input[name="policyNumber"]');
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.match(r.container.querySelector('.as-field-error').textContent, /This policy is closed\./);
  assert.ok(input.getAttribute('aria-describedby').split(' ').includes(r.container.querySelector('.as-field-error').id));
  await type(input, 'P-2');
  assert.equal(r.container.querySelector('.as-field-error'), null, 'the error cleared as the person edited');
  await r.unmount();
});

test('a Form over a record sends the record\'s _key and _rev beside its values, so the action names what it edits', async () => {
  const { container, heard, unmount } = await draw('fk', [{ id: 'dossier', component: 'Form', values: '/record/0', submitAction: 'update_record',
    fields: [{ name: 'assignee', label: 'Assignee' }] }], { record: [{ _key: 'CLM-7', _rev: 'r3', _at: '2026-12-14T09:00:00Z', claimId: 'CLM-7', assignee: 'ada' }] });
  await type(container.querySelector('input[name="assignee"]'), 'bob');
  await click(container.querySelector('form button[type="submit"]'));
  await flush();
  assert.deepEqual(heard.actions.at(-1).context, { values: { assignee: 'bob' }, _key: 'CLM-7', _rev: 'r3' });
  await unmount();
  // a form over no record sends its values alone
  const r = await draw('fn', [{ id: 'blank', component: 'Form', submitAction: 'save', fields: [{ name: 'note', label: 'Note' }] }], { form: { blank: { note: 'hi' } } });
  await click(r.container.querySelector('form button[type="submit"]'));
  await flush();
  assert.deepEqual(r.heard.actions.at(-1).context, { values: { note: 'hi' } });
  await r.unmount();
});

test('a file field uploads through the page\'s uploader and stores {root, name, mime, size}; every input type draws', async () => {
  ui.uploaders.set('ff', async () => ({ status: 201, body: JSON.stringify({ root: 'bafy-root-1' }) }));
  const types = ['text', 'textarea', 'number', 'currency', 'email', 'url', 'select', 'multiselect', 'radio', 'checkbox', 'switch', 'date', 'datetime', 'time', 'slider', 'rating', 'file', 'geopoint'];
  const { container, unmount } = await draw('ff', [{ id: 'all', component: 'Form', submitAction: 'save', fields: types.map(t => ({ name: 'f_' + t, type: t, label: 'Field ' + t, options: ['a', 'b'] })) }], { form: { all: {} } });
  for (const t of types) assert.ok(container.querySelector(`[name="f_${t}"], fieldset legend`), t);
  assert.equal(container.querySelectorAll('.as-field, fieldset.as-field').length >= 18, true);
  const file = container.querySelector('input[type="file"]');
  const f = new File(['hello'], 'roof.jpg', { type: 'image/jpeg' });
  Object.defineProperty(file, 'files', { value: [f] });
  await React.act(async () => { file.dispatchEvent(new Event('change', { bubbles: true })); });
  await flush(20);
  assert.match(container.textContent, /roof\.jpg \(1 KB\)/);
  ui.uploaders.delete('ff');
  await unmount();
  assert.deepEqual(ui.storedFile(f, '{"root":"r1"}'), { root: 'r1', name: 'roof.jpg', mime: 'image/jpeg', size: 5 });
  assert.equal(ui.storedFile(f, 'not json'), undefined);
});

test('Visualize stacks bars, draws a donut with its legend and a sparkline, offers an export menu, and DiffViewer marks changes in words', async () => {
  const rows = [{ q: 'Q1', team: 'A', v: 3 }, { q: 'Q1', team: 'B', v: 2 }, { q: 'Q2', team: 'A', v: 4 }, { q: 'Q2', team: 'B', v: 1 }];
  const { container, unmount } = await draw('vz', [
    { id: 's', component: 'Visualize', rows: '/rows', mark: 'column', x: 'q', y: 'v', color: 'team', stack: true, title: 'Stacked', export: ['csv', 'png'] },
    { id: 'd', component: 'Visualize', rows: '/rows', mark: 'donut', x: 'team', y: 'v', aggregate: 'sum', title: 'Share' },
    { id: 'k', component: 'Visualize', rows: '/rows', mark: 'sparkline', x: 'q', y: 'v', aggregate: 'sum', title: 'Trend' },
    { id: 'x', component: 'DiffViewer', before: '{"b":1,"a":2}', after: '{"a":2,"b":3}', format: 'json', mode: 'split', title: 'Record' },
  ], { rows });
  await flush(50);
  const charts = container.querySelectorAll('[data-component="Visualize"]');
  assert.equal(charts[0].querySelectorAll('svg path').length >= 4, true);
  assert.ok(charts[0].querySelector('.as-export button[aria-expanded="false"]'), 'the export menu');
  await click(charts[0].querySelector('.as-export > button'));
  assert.deepEqual([...charts[0].querySelectorAll('.as-export-menu button')].map(b => b.textContent), ['CSV (spreadsheet)', 'PNG (image)']);
  assert.match(charts[1].textContent, /A\s*7.*70%/s, 'the donut\'s legend: value and share');
  assert.match(charts[2].querySelector('svg').getAttribute('aria-label'), /Trend: from 5 to 5, low 5, high 5/);
  const diff = container.querySelector('[data-component="DiffViewer"]');
  assert.match(diff.textContent, /1 added, 1 removed/);
  assert.match(diff.textContent, /removed:\s+"b": 1/);
  assert.match(diff.textContent, /added:\s+"b": 3/);
  await unmount();
});
