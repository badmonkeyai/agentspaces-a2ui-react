// The fixes of the A2UI Remix usability study (2026-12-14, findings 2, 3, 6 and 12), in the open renderer:
// - a Stepper waits for its host's answer (/form/<id>/_outcome) before it says "Submitted.", and on a refusal says why,
//   shows the fields' errors and keeps the draft;
// - a Toolbar resolves the bound values of its action's context ({"@path": "/record/0/_key"}) and says what came of it;
// - a Form draws a data card's markdown field with the rich editor as one of its fields, so Save carries the notes; reads
//   a refusal's field errors under its id; says "Saved."; and draws no section whose every field is hidden;
// - figures read grouped by the locale, a chart's categories follow xOrder, and the CSS keeps a required mark beside its
//   label and lets a phone's bottom bar labels wrap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mount, click, React, ui } from './setup.mjs';

const flush = (ms = 10) => React.act(async () => { await new Promise(r => setTimeout(r, ms)); });

/**
 * A host as a page is one: it draws the envelopes, and answers each action it hears with the envelopes answer(action)
 * gives (the outcome a feed's page writes after the write lands or is refused).
 */
async function hosted(first, answer = () => []) {
  const heard = [];
  let push;
  function Host() {
    const [list, setList] = React.useState(first);
    push = more => setList(l => [...l, ...more]);
    return React.createElement(ui.Surfaces, { envelopes: list, onAction: a => { heard.push(a); const more = answer(a); if (more.length) setTimeout(() => push(more), 15); } });
  }
  const m = await mount(React.createElement(Host));
  await flush();
  return { ...m, heard, push: async more => { await React.act(async () => { push(more); }); await flush(); } };
}
const surface = (id, components, data, catalogId = 'agentspaces-viz') => {
  const out = [
    { version: '1.0', createSurface: { surfaceId: id, catalogId } },
    { version: '1.0', updateComponents: { surfaceId: id, components: [{ id: 'root', component: 'Column', children: components.map(c => c.id) }, ...components] } },
  ];
  if (data) out.push({ version: '1.0', updateDataModel: { surfaceId: id, path: '/', value: data } });
  return out;
};
const outcome = (surfaceId, componentId, value) => ({ version: '1.0', updateDataModel: { surfaceId, path: `/form/${componentId}/_outcome`, value } });
const data = (surfaceId, path, value) => ({ version: '1.0', updateDataModel: { surfaceId, path, value } });
const byText = (root, sel, text) => [...root.querySelectorAll(sel)].find(b => b.textContent.trim() === text);
const type = async (el, value) => {
  await React.act(async () => {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

const STEPPER = { id: 'wizard', component: 'Stepper', '@catalogId': 'agentspaces-work', title: 'New inspection', submitAction: 'create_record', draft: true, steps: [
  { id: 'policy', title: 'Policy', fields: [{ name: 'insuredName', label: 'Insured name', required: true }] },
  { id: 'loss', title: 'Loss', fields: [{ name: 'estimatedLoss', type: 'number', label: 'Estimated loss', required: true }] },
] };

async function fillStepper(c) {
  await type(c.querySelector('input[name="insuredName"]'), 'Ada Lovelace');
  await click(byText(c, 'button', 'Next'));
  await type(c.querySelector('input[name="estimatedLoss"]'), '12000');
}

test('finding 2: a Stepper says "Sending…" until its host answers; a refusal says why, shows the field errors and keeps the draft', async () => {
  localStorage.clear();
  const p = await hosted(surface('wz', [STEPPER]), a => [
    { version: '1.0', updateDataModel: { surfaceId: 'wz', path: '/form/wizard/_errors', value: { estimatedLoss: 'integer found, string expected' } } },
    outcome('wz', a.sourceComponentId, { state: 'refused', message: 'the record does not fit the schema', n: 1 }),
  ]);
  await fillStepper(p.container);
  await click(byText(p.container, 'button', 'Submit'));
  assert.equal(p.heard.length, 1, 'the submit went to the host');
  assert.doesNotMatch(p.container.textContent, /Submitted\./, 'nothing says Submitted before the answer');
  await flush(60);
  const alert = p.container.querySelector('.as-stepper [role="alert"]');
  assert.ok(alert, 'the refusal is an alert');
  assert.match(alert.textContent, /Not submitted: the record does not fit the schema/);
  assert.match(p.container.textContent, /integer found, string expected/, 'the field error shows beside its field');
  assert.equal(p.container.querySelector('input[name="estimatedLoss"]').getAttribute('aria-invalid'), 'true');
  assert.equal(JSON.parse(localStorage.getItem('as-draft:wz:wizard')).insuredName, 'Ada Lovelace', 'the draft is kept');
  assert.equal(JSON.parse(localStorage.getItem('as-draft:wz:wizard'))._outcome, undefined, 'the host\'s notes are not part of the draft');
  await p.unmount();
});

test('finding 2: a Stepper says "Submitted." when the write landed, and only then clears its draft and its values', async () => {
  localStorage.clear();
  const p = await hosted(surface('wz2', [STEPPER]), a => [outcome('wz2', a.sourceComponentId, { state: 'saved', n: Date.now() })]);
  await fillStepper(p.container);
  await click(byText(p.container, 'button', 'Submit'));
  assert.match(p.container.querySelector('.as-stepper [role="status"]')?.textContent ?? '', /Sending/, 'it says it is sending, not that it was submitted');
  assert.equal(byText(p.container, 'button', 'Submit').disabled, true, 'a second press waits for the answer');
  assert.ok(localStorage.getItem('as-draft:wz2:wizard'), 'the draft waits for the answer');
  await flush(60);
  assert.match(p.container.textContent, /Submitted\./);
  assert.equal(localStorage.getItem('as-draft:wz2:wizard'), null, 'the answer cleared the draft');
  assert.equal(p.container.querySelector('input[name="insuredName"]').value, '', 'a new record starts empty, on the first step');
  await p.unmount();
});

test('finding 3: a Toolbar sends its action with the bound values read, and says what came of it', async () => {
  const toolbar = { id: 'actions', component: 'Toolbar', title: 'Actions', actions: [
    { label: 'Approve', action: 'approve', primary: true, context: { _key: { '@path': '/record/0/_key' }, _rev: { '@path': '/record/0/_rev' } } }] };
  const p = await hosted(surface('dossier', [toolbar], { record: [{ _key: 'claim-9', _rev: '3', status: 'Estimating' }] }),
    a => [outcome('dossier', a.sourceComponentId, { state: 'awaiting', message: 'Waiting for approval by the claims desk.', n: Date.now() })]);
  await click(byText(p.container, 'button', 'Approve'));
  await flush(60);
  assert.equal(p.heard.length, 1);
  assert.equal(p.heard[0].name, 'approve');
  assert.deepEqual(p.heard[0].context, { _key: 'claim-9', _rev: '3' }, 'the record\'s key, not the binding');
  assert.equal(p.heard[0].sourceComponentId, 'actions');
  assert.match(p.container.querySelector('[data-component="Toolbar"] [role="status"]')?.textContent ?? '', /Waiting for approval by the claims desk\./);
  await p.unmount();
});

const SCHEMA = 'urn:example:schema:claim';
const DOC = { type: 'object', required: ['insuredName'], properties: {
  insuredName: { type: 'string', title: 'Insured name' },
  perilType: { type: 'string', enum: ['Water', 'Theft'] },
  waterSource: { type: 'string' },
  adjusterNotes: { type: 'string', title: 'Adjuster notes', contentMediaType: 'text/markdown' } } };
const FORM = { id: 'form', component: 'Form', schemaRef: SCHEMA, values: '/record/0', submitAction: 'update_record', submitLabel: 'Save', sections: [
  { title: 'Policy', columns: 2, fields: [{ name: 'insuredName', type: 'text', label: 'Insured name', required: true }, { name: 'perilType', type: 'select', label: 'Peril', options: ['Water', 'Theft'] }] },
  { title: 'Peril checks', fields: [{ name: 'waterSource', type: 'text', label: 'Water source', visibleWhen: { field: 'perilType', eq: 'Water' } }] },
  { title: 'Notes', fields: [{ name: 'adjusterNotes', type: 'textarea', label: 'Adjuster notes' }] }] };

test('finding 6: a markdown field of the data card draws with the rich editor inside the Form, and Save carries the notes', async () => {
  const schemas = { [SCHEMA.replace(/~/g, '~0').replace(/\//g, '~1')]: DOC };
  const p = await hosted(surface('cd', [FORM], { _schemas: schemas, record: [{ _key: 'c-1', _rev: '2', insuredName: 'Ada', perilType: 'Theft', adjusterNotes: '**Visit 29.**' }] }),
    a => [outcome('cd', a.sourceComponentId, { state: 'saved', n: Date.now() })]);
  await flush(50);
  const form = p.container.querySelector('[data-component="Form"]');
  assert.ok(form.querySelector('[role="toolbar"][aria-label="Format Adjuster notes"]'), 'the rich editor\'s toolbar is inside the form');
  const notes = form.querySelector('textarea[name="adjusterNotes"]');
  assert.ok(notes, 'the notes are a field of the form');
  assert.equal(form.querySelector(`label[for="${notes.id}"]`)?.textContent, 'Adjuster notes', 'named by the field\'s label');
  await type(notes, '**Visit 29.**\n\n- follow-up booked');
  await click(byText(form, 'button', 'Save'));
  await flush(60);
  assert.equal(p.heard.length, 1);
  assert.equal(p.heard[0].context.values.adjusterNotes, '**Visit 29.**\n\n- follow-up booked', 'Save sends the notes');
  assert.equal(p.heard[0].context._key, 'c-1');
  assert.match(form.querySelector('[role="status"]')?.textContent ?? '', /Saved\./, 'and says the save landed');
  await p.unmount();
});

test('finding 12: a Form draws no section whose every field is hidden, and shows a refusal\'s field errors written under its id', async () => {
  const p = await hosted(surface('cd2', [FORM], { record: [{ _key: 'c-2', _rev: '1', insuredName: 'Bo', perilType: 'Theft' }] }), a => [
    data('cd2', `/form/${a.sourceComponentId}/_errors`, { insuredName: 'too short' }),
    outcome('cd2', a.sourceComponentId, { state: 'refused', message: 'the record does not fit', n: Date.now() })]);
  await flush(60);
  const legends = [...p.container.querySelectorAll('legend')].map(l => l.textContent);
  assert.ok(!legends.includes('Peril checks'), 'the empty Peril checks box is not drawn: ' + legends.join(', '));
  await click(byText(p.container, 'button', 'Save'));
  await flush(60);
  assert.match(p.container.textContent, /too short/, 'the field error under /form/<id>/_errors shows beside its field');
  assert.match(p.container.querySelector('[data-component="Form"] [role="alert"]')?.textContent ?? '', /the record does not fit/);
  await p.unmount();
});

test('finding 12: figures read grouped by the locale, in a Stat and in a number column, a decimal kept as text too', async () => {
  const grouped = (111161.93).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const p = await hosted(surface('fig', [
    { id: 'total', component: 'Stat', label: 'Total exposure', value: '/sum' },
    { id: 'tbl', component: 'DataTable', rows: '/rows', columns: [{ key: 'claim', title: 'Claim' }, { key: 'loss', title: 'Loss', format: 'number' }] }],
  { sum: 111161.93, rows: [{ claim: 'c-1', loss: '67085.94' }] }));
  assert.match(grouped, /111.161/, 'the locale groups thousands');
  assert.equal(p.container.querySelector('.bma-stat .value').textContent, grouped);
  assert.ok(p.container.textContent.includes((67085.94).toLocaleString(undefined, { maximumFractionDigits: 2 })), 'the decimal text reads grouped');
  await p.unmount();
});

test('finding 12: a chart\'s categories follow xOrder (an enum\'s order), the unlisted after', () => {
  const rows = [{ severity: 'Critical', n: 4 }, { severity: 'Low', n: 9 }, { severity: 'Medium', n: 7 }, { severity: 'Other', n: 1 }];
  const spec = ui.specOf({ mark: 'column', x: 'severity', y: 'n', xOrder: ['Low', 'Medium', 'High', 'Critical'] });
  assert.deepEqual(ui.seriesOf(rows, spec, ['#111']).categories, ['Low', 'Medium', 'Critical', 'Other']);
});

test('finding 12: a form\'s required mark sits beside its label, and a bottom bar\'s labels wrap rather than cut', () => {
  const css = readFileSync(new URL('../src/a2ui-react.css', import.meta.url), 'utf8');
  assert.match(css, /\.as-form \.as-field:not\(\.as-field-check\) > label \{ display: block; \}/, 'the first form\'s grid label does not reach a form v2 field');
  assert.match(css, /\.as-nav-bottom-bar \.as-nav-item \{ white-space: normal; \}/);
  assert.match(css, /\.as-nav-rail \.as-nav-label \{[^}]*-webkit-line-clamp: 2/);
});

// Found by the survey-suite FIT of the study fixes (2026-12-15): a datetime field sent the browser's local
// "2026-12-18T10:00", with no zone, which is no RFC 3339 date-time (D20's value rule); the records provider's index could
// not read it, so the new claim sorted last and never showed among the newest. The field now writes the instant in UTC and
// shows it in the viewer's time zone.
test('a datetime field writes an RFC 3339 instant in UTC and shows it in local time', async () => {
  assert.equal(typeof ui.instantOfLocal, 'function', 'the field converts its local value to an instant');
  const local = '2026-12-18T10:00';
  const instant = ui.instantOfLocal(local);
  assert.match(instant, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  assert.equal(new Date(instant).getTime(), new Date(local).getTime());
  assert.equal(ui.localOfInstant(instant), local, 'shown back in the viewer\'s time zone');
  assert.equal(ui.instantOfLocal(''), '');
  assert.equal(ui.localOfInstant('2026-11-02T17:05'), '2026-11-02T17:05', 'a value with no zone is shown as it is');
});
