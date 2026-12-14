// The renderer's hardening (the audit of 2026-12-13): Markdown keeps inline code (F1), a component keeps one context
// across renders so its hooks subscribe once (F5), the stylesheet uses only custom properties the look defines (F6),
// the golden surfaces stay out of the main entry (F8), and the gallery page registers the blocks (F7).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mount, React, ui, GOLDENS } from './setup.mjs';

const root = new URL('..', import.meta.url);
const md = async text => mount(React.createElement(ui.Markdown, { markdown: text }));

test('inline code draws verbatim in a code element (F1)', async () => {
  const m = await md('Run `npm test` and then `a <b> & c`.');
  const codes = [...m.container.querySelectorAll('p > code')].map(c => c.textContent);
  assert.deepEqual(codes, ['npm test', 'a <b> & c'], 'each span, its text as written');
  assert.equal(m.container.querySelector('p > code b'), null, 'markup in a span stays text');
  assert.equal(m.text(), 'Run npm test and then a <b> & c.');
  await m.unmount();
});

test('a fenced block still draws as a code block, and an ordered list keeps its start', async () => {
  const m = await md('```js\nconst a = `x`;\n```\n\n3. three\n4. four\n');
  assert.equal(m.container.querySelector('pre > code')?.textContent, 'const a = `x`;\n');
  assert.equal(m.container.querySelector('ol')?.getAttribute('start'), '3');
  await m.unmount();
});

test('Markdown stays sanitized: no raw HTML, no javascript link, inline code in a link stays text', async () => {
  const m = await md('<script>alert(1)</script> [`go`](javascript:alert(1)) [ok](https://example.org)');
  assert.equal(m.container.querySelector('script'), null, 'raw HTML is words');
  assert.ok(m.text().includes('<script>alert(1)</script>'));
  const links = [...m.container.querySelectorAll('a')];
  assert.deepEqual(links.map(a => a.getAttribute('href')), ['https://example.org'], 'only the http link opens');
  assert.equal(m.container.querySelector('code')?.textContent, 'go', 'the code span of the refused link still draws');
  await m.unmount();
});

test('a component keeps one context across renders, so its hooks subscribe once (F5)', async () => {
  const seen = new Set();
  let subscriptions = 0;
  ui.registerComponents('ctx-test', {
    Probe: ui.define('Probe', ({ ctx }) => {
      seen.add(ctx);
      const n = ui.useData(ctx, '/n');
      React.useEffect(() => { subscriptions++; }, [ctx]);
      return React.createElement('span', { 'data-n': String(n) }, String(n));
    }),
  });
  let setEnvelopes;
  const first = [
    { version: '1.0', createSurface: { surfaceId: 'c', catalogId: 'ctx-test' } },
    { version: '1.0', updateComponents: { surfaceId: 'c', components: [{ id: 'root', component: 'Column', children: ['p'] }, { id: 'p', component: 'Probe' }] } },
    { version: '1.0', updateDataModel: { surfaceId: 'c', path: '/', value: { n: 1 } } },
  ];
  function Host() { const [envelopes, set] = React.useState(first); setEnvelopes = set; return React.createElement(ui.Surfaces, { envelopes }); }
  const m = await mount(React.createElement(Host));
  let envelopes = first;
  for (let n = 2; n <= 4; n++) {
    envelopes = [...envelopes, { version: '1.0', updateDataModel: { surfaceId: 'c', path: '/n', value: n } }];
    await React.act(async () => { setEnvelopes(envelopes); });
  }
  assert.equal(m.container.querySelector('[data-n]')?.textContent, '4', 'the data still flows');
  assert.equal(seen.size, 1, 'one context across every render');
  assert.equal(subscriptions, 1, 'an effect over the context ran once');
  await m.unmount();
});

test('the stylesheet uses only custom properties the look or the sheet defines (F6)', () => {
  const css = readFileSync(new URL('src/a2ui-react.css', root), 'utf8');
  const look = readFileSync(new URL('src/look/css.ts', root), 'utf8');
  const defined = new Set([...look.matchAll(/'(--[\w-]+)'/g), ...css.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
  const used = [...new Set([...css.matchAll(/var\((--bma-[\w-]+)/g)].map(m => m[1]))];
  assert.deepEqual(used.filter(v => !defined.has(v)), [], 'every --bma- property is the look\'s');
  for (const gone of ['--bma-color-border', '--bma-radius-s', '--bma-status-good', '--bma-status-warning']) assert.ok(!css.includes(gone), gone);
  assert.match(css, /--as-draw-reserve:\s*160px/, 'the draw control\'s reserve is defined where it is read');
});

test('the golden surfaces live in the gallery entry, not the main one (F8)', () => {
  assert.equal(ui.GOLDENS, undefined, 'the main entry exports no goldens');
  assert.ok(GOLDENS.length > 50, 'the gallery entry has them');
  const lib = readFileSync(new URL('dist/index.js', root), 'utf8');
  assert.ok(!lib.includes('"expectText"') && !lib.includes('expectText:'), 'dist/index.js holds no golden surface');
  const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  assert.equal(pkg.exports['./gallery'].default, './dist/gallery/index.js');
});

test('the gallery page registers the blocks (F7)', () => {
  const main = readFileSync(new URL('src/gallery/main.tsx', root), 'utf8');
  assert.match(main, /import '\.\.\/blocks';/);
});

test('a Chart whose series grow from one to three keeps drawing (F2)', async () => {
  const chart = series => ({ version: '1.0', updateComponents: { surfaceId: 'ch', components: [{ id: 'root', component: 'Column', children: ['c'] },
    { id: 'c', component: 'Chart', kind: 'bar', title: 'Spend', series }] } });
  const first = [
    { version: '1.0', createSurface: { surfaceId: 'ch', catalogId: 'agentspaces-viz' } },
    chart([{ name: 'a', path: '/a' }]),
    { version: '1.0', updateDataModel: { surfaceId: 'ch', path: '/', value: { a: [{ x: 'q1', y: 1 }], b: [{ x: 'q1', y: 2 }], c: [{ x: 'q1', y: 3 }] } } },
  ];
  const problems = [];
  let setEnvelopes;
  function Host() { const [envelopes, set] = React.useState(first); setEnvelopes = set; return React.createElement(ui.Surfaces, { envelopes, onProblem: p => problems.push(p) }); }
  const was = console.error; console.error = () => undefined;
  try {
    const m = await mount(React.createElement(Host));
    await React.act(async () => { setEnvelopes([...first, chart([{ name: 'a', path: '/a' }, { name: 'b', path: '/b' }, { name: 'c', path: '/c' }])]); });
    assert.equal(m.container.querySelector('.as-fault'), null, 'no fault');
    assert.deepEqual([...m.container.querySelectorAll('.bma-legend > span')].map(s => s.textContent), ['a', 'b', 'c'], 'three series');
    assert.deepEqual(problems, []);
    await m.unmount();
  } finally { console.error = was; }
});
