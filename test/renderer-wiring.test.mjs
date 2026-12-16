// srad/a2ui-remix.md §10.40, Phase B part 3 of the adversarial review of 2026-12-15 (reviews/a2ui-remix-adversarial-2026-12-15,
// r1 items 2 to 6): the renderer's side of what the feed writes and the generator binds. A layout measures its width
// before any transform (r1 5); a DataTable pages past what the feed sent through <path>Page and its after cursor (r1 2);
// a view says how old its rows are, or that their source is offline, from <rows>Status (r1 3); a Calendar writes the range
// it shows, so its binding reads that month (r1 4); and a Stepper reads its fields from the data card's schema (r1 6).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, draw, envelope, click, React, ui } from './setup.mjs';

const flush = () => React.act(async () => { await new Promise(r => setTimeout(r, 0)); });

// ---------------------------------------------------------------- r1 5: the studio preview's width

test('a 1440 px preview scaled into an 800 px pane lays out as a desktop: the width is the layout box, not the drawn one', async () => {
  const proto = HTMLElement.prototype;
  const own = Object.getOwnPropertyDescriptor(proto, 'offsetWidth');
  const rect = Element.prototype.getBoundingClientRect;
  const wide = window.innerWidth;
  // the studio's frame: laid out at 1440 px, drawn under transform: scale(0.555) into 800 px
  Object.defineProperty(proto, 'offsetWidth', { configurable: true, get() { return 1440; } });
  Element.prototype.getBoundingClientRect = function () { return { width: 800, height: 600, top: 0, left: 0, right: 800, bottom: 600, x: 0, y: 0 }; };
  Object.defineProperty(window, 'innerWidth', { value: 1200, configurable: true });
  try {
    ui.resetPageState();
    const render = id => React.createElement('p', { 'data-surface': id }, 'surface ' + id);
    const { container, unmount } = await mount(React.createElement(ui.Pages, { surfaces: ['m', 'd'], render, layout: { kind: 'master-detail', master: 'm', detail: 'd', mode: 'auto' } }));
    await flush();
    assert.equal(container.querySelector('.as-md').dataset.mode, 'split', 'side by side, as the 1440 px page it previews');
    await unmount();
  } finally {
    if (own) Object.defineProperty(proto, 'offsetWidth', own); else delete proto.offsetWidth;
    Element.prototype.getBoundingClientRect = rect;
    Object.defineProperty(window, 'innerWidth', { value: wide, configurable: true });
  }
});

// ---------------------------------------------------------------- r1 6: the Stepper's schema

const SCHEMA = 'urn:example:schema:claim';
const pointer = iri => iri.replace(/~/g, '~0').replace(/\//g, '~1');
const DOC = { type: 'object', required: ['insuredName'], properties: {
  insuredName: { type: 'string', title: 'Insured name' },
  adjusterNotes: { type: 'string', title: 'Adjuster notes', description: 'What the adjuster saw', contentMediaType: 'text/markdown' } } };

test('a Stepper with schemaRef takes its fields from the data card: a markdown field draws with the rich editor', async () => {
  const stepper = { id: 'wizard', component: 'Stepper', '@catalogId': 'agentspaces-work', schemaRef: SCHEMA, submitAction: 'create_record',
    steps: [{ id: 'notes', title: 'Notes', fields: [{ name: 'adjusterNotes', type: 'textarea' }, { name: 'insuredName' }] }] };
  const d = await draw(envelope('wz-schema', [stepper], { _schemas: { [pointer(SCHEMA)]: DOC } }));
  await React.act(async () => { await new Promise(r => setTimeout(r, 50)); });
  const box = d.container.querySelector('[data-component="Stepper"]');
  assert.ok(box.querySelector('[role="toolbar"][aria-label="Format Adjuster notes"]'), 'the rich editor\'s toolbar draws the markdown field');
  assert.match(box.textContent, /What the adjuster saw/, 'the schema\'s help');
  assert.ok(box.querySelector('[name="insuredName"][required]'), 'the schema\'s rule: insuredName is required');
  assert.deepEqual(d.problems, []);
  await d.unmount();
});

// ---------------------------------------------------------------- the feed's envelopes, as the Phase B data contract has them

/** A page as a feed draws it (srad §10.39's contract): createSurface, updateComponents, then one write per top-level path. */
function feedSurface(id, components, paths) {
  return [
    { version: '1.0', createSurface: { surfaceId: id, catalogId: 'agentspaces-viz' } },
    { version: '1.0', updateComponents: { surfaceId: id, components: [{ id: 'root', component: 'Column', children: components.map(c => c.id) }, ...components] } },
    ...Object.entries(paths).map(([path, value]) => write(id, path, value)),
  ];
}
const write = (surfaceId, path, value) => ({ version: '1.0', updateDataModel: { surfaceId, path, value } });

/** A host that draws the envelopes and takes more, as a page's feed sends them. */
async function hosted(first) {
  let push;
  const actions = [];
  function Host() {
    const [list, setList] = React.useState(first);
    push = more => setList(l => [...l, ...more]);
    return React.createElement(ui.Surfaces, { envelopes: list, onAction: a => actions.push(a) });
  }
  const m = await mount(React.createElement(Host));
  await flush();
  return { ...m, actions, push: async more => { await React.act(async () => { push(more); }); await flush(); } };
}
const cases = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => ({ _key: 'c-' + (from + i), claimId: 'CLM-' + String(from + i).padStart(4, '0'), _rev: '1' }));

// ---------------------------------------------------------------- r1 2: server paging

test('a server-paged DataTable reaches past the first 50: Next writes the page\'s after cursor, Back the one before', async () => {
  ui.resetPageState();
  const table = { id: 'table', component: 'DataTable', columns: [{ key: 'claimId', title: 'Claim' }], rows: '/rows', pageSize: 50, pageInfo: '/rowsPage', afterPath: '/_page/after' };
  const h = await hosted(feedSurface('cl-page', [table], { '/rows': cases(1, 50), '/rowsPage': { after: 'c-50', more: true, total: 120, afterPath: '/_page/after' } }));
  assert.match(h.text(), /1–50 of 120 rows/);
  assert.match(h.text(), /page 1 of 3/);
  const next = () => h.container.querySelector('button[aria-label="Next page"]');
  const back = () => h.container.querySelector('button[aria-label="Previous page"]');
  assert.equal(back().disabled, true);
  await click(next());
  assert.equal(ui.pageGet('/_page/after'), 'c-50', 'the page value the binding\'s paginate.afterPath reads: the feed draws page 2 for this session');
  // the feed's answer: the session's rows and page again
  await h.push([write('cl-page', '/rows', cases(51, 100)), write('cl-page', '/rowsPage', { after: 'c-100', more: true, total: 120, afterPath: '/_page/after' })]);
  assert.match(h.text(), /CLM-0051/, 'row 51 shows');
  assert.doesNotMatch(h.text(), /CLM-0050\b/);
  assert.match(h.text(), /51–100 of 120 rows/);
  assert.match(h.text(), /page 2 of 3/);
  await click(next());
  assert.equal(ui.pageGet('/_page/after'), 'c-100');
  await h.push([write('cl-page', '/rows', cases(101, 120)), write('cl-page', '/rowsPage', { after: '', more: false, total: 120, afterPath: '/_page/after' })]);
  assert.match(h.text(), /101–120 of 120 rows/);
  assert.equal(next().disabled, true, 'nothing past the last page');
  await click(back());
  assert.equal(ui.pageGet('/_page/after'), 'c-50', 'Back asks the page before with the cursor it used');
  await h.push([write('cl-page', '/rows', cases(51, 100)), write('cl-page', '/rowsPage', { after: 'c-100', more: true, total: 120, afterPath: '/_page/after' })]);
  await click(back());
  assert.equal(ui.pageGet('/_page/after'), undefined, 'the first page clears the cursor');
  await h.push([write('cl-page', '/rows', cases(1, 50)), write('cl-page', '/rowsPage', { after: 'c-50', more: true, total: 120, afterPath: '/_page/after' })]);
  assert.match(h.text(), /1–50 of 120 rows/);
  // a change of the page filters starts again at the first page
  await click(next());
  assert.equal(ui.pageGet('/_page/after'), 'c-50');
  await React.act(async () => { ui.pageSet('/_page/filters/region', ['West']); });
  await flush();
  assert.equal(ui.pageGet('/_page/after'), undefined, 'a new filter reads from the first page');
  await h.unmount();
  ui.resetPageState();
});

// ---------------------------------------------------------------- r1 3: the source's status

test('every view over rows says when their source is offline and how old the rows are, and says nothing once it is back', async () => {
  const offline = { offline: true, stale: false, age: 300, asOf: '2026-12-15T10:00:00Z', error: null, code: null, source: 'offline' };
  const views = [
    { id: 'table', component: 'DataTable', columns: [{ key: 'claimId' }], rows: '/rows' },
    { id: 'chart', component: 'Visualize', rows: '/series', x: 'region', y: 'value', mark: 'bar' },
    { id: 'kpi', component: 'Stat', label: 'Claims', rows: '/kpis', op: 'count' },
    { id: 'board', component: 'Board', '@catalogId': 'agentspaces-work', rows: '/cards', laneField: 'status', titleField: 'claimId', lanes: [{ value: 'Intake' }] },
    { id: 'cal', component: 'Calendar', '@catalogId': 'agentspaces-work', rows: '/events', startField: 'on', titleField: 'claimId', date: '2026-12-15' },
  ];
  const h = await hosted(feedSurface('st', views, {
    '/rows': cases(1, 2), '/rowsStatus': offline, '/series': [{ region: 'West', value: 3 }], '/seriesStatus': offline,
    '/kpis': cases(1, 3), '/kpisStatus': offline, '/cards': [{ _key: 'c-1', status: 'Intake', claimId: 'CLM-1' }], '/cardsStatus': offline,
    '/events': [{ _key: 'c-1', on: '2026-12-15', claimId: 'CLM-1' }], '/eventsStatus': offline }));
  for (const name of ['DataTable', 'Visualize', 'Stat', 'Board', 'Calendar']) {
    const note = h.container.querySelector(`[data-component="${name}"] .as-source-status`);
    assert.ok(note, name + ' says how its source stands');
    assert.equal(note.getAttribute('role'), 'status');
    assert.equal(note.textContent, 'Source offline. Showing the rows it sent 5 minutes ago.', name);
  }
  // the source comes back: the feed writes a healthy status, and the lines go
  const live = { offline: false, stale: false, age: null, asOf: '2026-12-15T10:06:00Z', error: null, code: null, source: 'live' };
  await h.push(['/rowsStatus', '/seriesStatus', '/kpisStatus', '/cardsStatus', '/eventsStatus'].map(p => write('st', p, live)));
  assert.equal(h.container.querySelectorAll('.as-source-status').length, 0);
  await h.unmount();
});

test('the status words: stale with its age, a failure with its reason, rows still arriving or cut, and nothing when healthy', () => {
  assert.deepEqual(ui.statusWords({ stale: true, offline: false, age: 7200, source: 'stale' }), { text: 'The source has not answered lately. Showing the rows it sent 2 hours ago.', warn: false });
  assert.deepEqual(ui.statusWords({ offline: false, error: 'the card refused the filter', code: 'refused-filter', source: 'live' }), { text: 'The source could not answer: the card refused the filter.', warn: true });
  assert.deepEqual(ui.statusWords({ offline: true, source: 'offline', age: null, asOf: null }), { text: 'Source offline. Showing the last rows it sent.', warn: true });
  assert.equal(ui.statusWords({ source: 'live', complete: false }).text, 'Still reading: these are the rows read so far.');
  assert.match(ui.statusWords({ source: 'live', complete: true, cut: 5000 }).text, /^Showing the first 5,000 rows read/);
  assert.equal(ui.statusWords({ offline: false, stale: false, source: 'live' }), undefined);
  assert.equal(ui.statusWords(undefined), undefined);
  assert.equal(ui.statusPathOf('/rows'), '/rowsStatus');
  assert.equal(ui.statusPathOf('/_page/x'), undefined);
});

// ---------------------------------------------------------------- r1 4: the calendar's visible range

test('a Calendar with rangePath writes the range it shows, so its binding reads the visible month, and follows a move', async () => {
  ui.resetPageState();
  const cal = { id: 'cal', component: 'Calendar', '@catalogId': 'agentspaces-work', rows: '/rows', startField: 'inspectionDate', titleField: 'claimId', view: 'month', date: '2026-12-15', rangePath: '/_page/range' };
  const h = await hosted(feedSurface('sched', [cal], { '/rows': [] }));
  const end = (y, m, d) => new Date(y, m, d, 23, 59, 59, 999).toISOString();
  // December 2026's grid: Monday 30 November to Sunday 3 January
  assert.deepEqual(ui.pageGet('/_page/range'), { start: new Date(2026, 10, 30).toISOString(), end: end(2027, 0, 3) });
  await click(h.container.querySelector('button[aria-label="Later"]'));
  assert.deepEqual(ui.pageGet('/_page/range'), { start: new Date(2026, 11, 28).toISOString(), end: end(2027, 0, 31) }, 'January 2027');
  await click([...h.container.querySelectorAll('.as-cal-views button')].find(b => b.textContent === 'Week'));
  const range = ui.pageGet('/_page/range');
  assert.equal(new Date(range.end).getTime() - new Date(range.start).getTime(), 7 * 86400000 - 1, 'a week');
  await h.unmount();
  ui.resetPageState();
});

// ---------------------------------------------------------------- r1 1: a person's edits over a record the feed keeps writing

const typeInto = async (el, value) => {
  await React.act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
};

test('a Form over the record the feed writes keeps what the person typed through a live update, and sends the _rev the editing began at', async () => {
  const form = { id: 'form', component: 'Form', values: '/record/0', submitAction: 'update_record', submitLabel: 'Save', sections: [{ fields: [
    { name: 'insuredName', type: 'text', label: 'Insured name' }, { name: 'region', type: 'text', label: 'Region' }] }] };
  // the feed's first envelope for the dossier: one write per top-level path (srad §10.39's contract)
  const h = await hosted(feedSurface('dossier', [form], { '/record': [{ _key: 'c-1', _rev: '3', insuredName: 'Ada', region: 'West' }], '/recordPage': { after: '', more: false } }));
  const input = name => h.container.querySelector(`[name="${name}"]`);
  await typeInto(input('insuredName'), 'Ada Lovelace');
  assert.equal(input('insuredName').value, 'Ada Lovelace');
  // someone else saves the record meanwhile: the feed writes it again, a new revision and another field changed
  await h.push([write('dossier', '/record', [{ _key: 'c-1', _rev: '4', insuredName: 'Ada', region: 'East' }])]);
  assert.equal(input('insuredName').value, 'Ada Lovelace', 'the live update does not overwrite what the person typed');
  assert.equal(input('region').value, 'East', 'a field the person did not touch follows the record');
  await React.act(async () => { h.container.querySelector('form').requestSubmit(); });
  await flush();
  const sent = h.actions.at(-1).context;
  assert.equal(sent.values.insuredName, 'Ada Lovelace');
  assert.equal(sent._key, 'c-1');
  assert.equal(sent._rev, '3', 'the revision the editing began at, so the provider refuses it as stale');
  // the feed refuses it as stale and writes the current record; the edits stay, and the next submit is over revision 4
  await h.push([write('dossier', '/form/form/_outcome', { state: 'refused', message: 'Someone changed this record since you opened it.', n: Date.now() })]);
  assert.equal(input('insuredName').value, 'Ada Lovelace', 'kept after the refusal');
  await React.act(async () => { h.container.querySelector('form').requestSubmit(); });
  await flush();
  assert.equal(h.actions.at(-1).context._rev, '4');
  // saved: the draft goes, and the record the feed writes shows
  await h.push([write('dossier', '/form/form/_outcome', { state: 'saved', n: Date.now() + 1 }), write('dossier', '/record', [{ _key: 'c-1', _rev: '5', insuredName: 'Ada Lovelace', region: 'East' }])]);
  await h.push([write('dossier', '/record', [{ _key: 'c-1', _rev: '6', insuredName: 'Ada L.', region: 'East' }])]);
  assert.equal(input('insuredName').value, 'Ada L.', 'with no draft, the form shows the record as the feed writes it');
  // a draft is the record's alone: another selection shows that record
  await typeInto(input('region'), 'North');
  await h.push([write('dossier', '/record', [{ _key: 'c-2', _rev: '1', insuredName: 'Bo', region: 'South' }])]);
  assert.equal(input('region').value, 'South');
  await h.unmount();
});
