// DataTable's bulk selection: a checkbox column of its own picks rows by their record key, the header's checkbox picks
// every row the table shows, a toolbar says how many and offers each bulk action, a press dispatches the action once
// with {keys, submission} (at most 100 keys) and clears the picks, picks survive sort and filter, a key that leaves the
// rows leaves the picks, and each change is said in the table's polite live region.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, click, React, ui } from './setup.mjs';

const columns = [{ key: 'claimId', title: 'Claim' }, { key: 'status', title: 'Status' }];
const rows = n => Array.from({ length: n }, (_, i) => ({ _key: 'C-' + String(i + 1).padStart(3, '0'), claimId: 'Claim ' + (i + 1), status: i % 2 ? 'Open' : 'Closed' }));
const bulk = { key: '_key', actions: [{ action: 'close', label: 'Close' }, { action: 'assign', label: 'Assign to me' }] };

async function page(data, extra = {}) {
  const actions = [];
  let set;
  const base = [
    { version: '1.0', createSurface: { surfaceId: 'claims', catalogId: 'agentspaces-viz' } },
    { version: '1.0', updateComponents: { surfaceId: 'claims', components: [{ id: 'root', component: 'Column', children: ['t'] }, { id: 't', component: 'DataTable', columns, rows: '/claims', bulk, ...extra }] } },
    { version: '1.0', updateDataModel: { surfaceId: 'claims', path: '/', value: { claims: data } } },
  ];
  function Host() { const [env, setEnv] = React.useState(base); set = setEnv; return React.createElement(ui.Surfaces, { envelopes: env, onAction: a => actions.push(a) }); }
  const m = await mount(React.createElement(Host));
  const push = async value => { await React.act(async () => { set(e => [...e, { version: '1.0', updateDataModel: { surfaceId: 'claims', path: '/claims', value } }]); }); };
  return { ...m, actions, push };
}
const boxes = c => [...c.querySelectorAll('tbody input.as-bulk-box')];
const said = c => c.querySelector('[aria-live="polite"]').textContent.replace(/​/g, '');
const change = async el => { await React.act(async () => { el.click(); }); };

test('each row has a labelled checkbox; picking shows the bar with the count, and a bulk action dispatches {keys, submission} once', async () => {
  const p = await page(rows(4));
  assert.equal(p.container.querySelector('.as-bulk-bar'), null, 'no bar while nothing is picked');
  assert.deepEqual(boxes(p.container).map(b => b.getAttribute('aria-label')), ['Select Claim 1', 'Select Claim 2', 'Select Claim 3', 'Select Claim 4']);
  assert.equal(p.container.querySelector('thead input.as-bulk-all').getAttribute('aria-label'), 'Select every row shown');
  await change(boxes(p.container)[0]);
  await change(boxes(p.container)[2]);
  const bar = p.container.querySelector('.as-bulk-bar');
  assert.equal(bar.getAttribute('role'), 'toolbar');
  assert.equal(bar.getAttribute('aria-label'), 'Bulk actions');
  assert.equal(bar.querySelector('.as-bulk-count').textContent, '2 rows selected');
  assert.equal(said(p.container), '2 rows selected.', 'the live region says the count');
  assert.deepEqual([...bar.querySelectorAll('button')].map(b => b.textContent), ['Close', 'Assign to me', 'Clear selection']);
  assert.equal(p.container.querySelectorAll('tbody tr[data-selected]').length, 2);
  await click([...bar.querySelectorAll('button')].find(b => b.textContent === 'Close'));
  assert.equal(p.actions.length, 1, 'one dispatch for the press');
  assert.equal(p.actions[0].name, 'close');
  assert.deepEqual(p.actions[0].context.keys, ['C-001', 'C-003']);
  assert.equal(typeof p.actions[0].context.submission, 'string');
  assert.ok(p.actions[0].context.submission.length >= 8, 'an id for the press');
  assert.equal(p.container.querySelector('.as-bulk-bar'), null, 'the picks are cleared');
  assert.match(said(p.container), /^Close: sent for 2 rows\./);
  // a second press is a second submission
  await change(boxes(p.container)[1]);
  await click([...p.container.querySelectorAll('.as-bulk-bar button')].find(b => b.textContent === 'Assign to me'));
  assert.deepEqual(p.actions[1].context.keys, ['C-002']);
  assert.notEqual(p.actions[1].context.submission, p.actions[0].context.submission);
  await p.unmount();
});

test('the header checkbox picks every row shown after the filter, is mixed while some are, and picks keep through sort', async () => {
  const p = await page(rows(6));
  const all = () => p.container.querySelector('thead input.as-bulk-all');
  await change(boxes(p.container)[0]);
  assert.equal(all().indeterminate, true, 'mixed while some rows are picked');
  // filter to the open claims (rows 2, 4, 6), then pick every row shown
  const filter = p.container.querySelector('input[type="search"]');
  await React.act(async () => {
    const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(filter), 'value').set;
    set.call(filter, 'Open');
    filter.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert.equal(boxes(p.container).length, 3);
  await change(all());
  assert.equal(all().checked, true);
  assert.equal(p.container.querySelector('.as-bulk-count').textContent, '4 rows selected', 'the filtered-out pick stays picked');
  // sort by the claim column, descending: the same keys stay picked
  const sortBtn = p.container.querySelector('thead button.as-sort');
  await click(sortBtn);
  await click(sortBtn);
  assert.equal(boxes(p.container).filter(b => b.checked).length, 3);
  // unpicking every row shown leaves the one the filter hides
  await change(all());
  assert.equal(p.container.querySelector('.as-bulk-count').textContent, '1 row selected');
  await p.unmount();
});

test('at most 100 keys: the header picks the first 100 and says how many it left; a key that leaves the rows leaves the picks', async () => {
  const p = await page(rows(130), { pageSize: 50 });
  await change(p.container.querySelector('thead input.as-bulk-all'));
  assert.equal(p.container.querySelector('.as-bulk-count').textContent, '100 rows selected', 'across pages, up to 100');
  assert.match(said(p.container), /At most 100 at a time, so 30 shown rows are not selected\./);
  await click(p.container.querySelector('.as-bulk-bar button'));
  assert.equal(p.actions[0].context.keys.length, 100);
  // pick two, then one leaves the rows
  await change(boxes(p.container)[0]);
  await change(boxes(p.container)[1]);
  await p.push(rows(130).slice(1));
  assert.equal(p.container.querySelector('.as-bulk-count').textContent, '1 row selected');
  assert.match(said(p.container), /1 row selected\. 1 left the table\./);
  // a single pick past 100 is refused in words
  await p.push(rows(130));
  await change(p.container.querySelector('thead input.as-bulk-all'));
  // the third page holds rows 101 to 130, none picked
  const next = () => [...p.container.querySelectorAll('.bma-table-tools button')].find(b => b.textContent === '›');
  await click(next());
  await click(next());
  const unpicked = boxes(p.container).find(b => !b.checked);
  assert.ok(unpicked, 'a row past the first 100');
  await change(unpicked);
  assert.equal(unpicked.checked, false);
  assert.match(said(p.container), /At most 100 rows at a time; clear one first\./);
  await p.unmount();
});

test('a table without bulk draws no checkbox column and no bar', async () => {
  const p = await page(rows(2), { bulk: undefined });
  assert.equal(p.container.querySelector('.as-bulk-box, .as-bulk-all, .as-bulk-bar'), null);
  await p.unmount();
});
