// The deprecated Chart, Map and Graph draw from a chunk of their own, loaded the first time one draws: the main entry does
// not carry their drawings, the three share one chunk, a page that draws one shows a loading status a screen reader
// announces until it arrives, and then the component draws as it did. This file loads the chunk itself (setup.mjs
// loads it ahead for every other test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

globalThis.AS_LAZY_DEPRECATED = true;
const { React, ui, envelope } = await import('./setup.mjs');
const { createRoot } = await import('react-dom/client');
const dist = new URL('../dist/', import.meta.url);

test('the main entry loads the deprecated drawings on first use, all three from one chunk', () => {
  const main = readFileSync(new URL('index.js', dist), 'utf8');
  const lazy = [...main.matchAll(/import\("\.\/chunks\/(deprecated-views-[A-Z0-9]+\.js)"\)/g)].map(m => m[1]);
  assert.equal(lazy.length, 1, 'one chunk, loaded by a dynamic import');
  const chunk = readFileSync(new URL('chunks/' + lazy[0], dist), 'utf8');
  // a mark of each drawing: the chart's sparkline label, the map's words where it cannot draw, the graph's tree depths
  for (const mark of ['" sparkline"', 'The map cannot draw here', 'depth ${']) {
    assert.ok(chunk.includes(mark), `the chunk draws ${mark}`);
    assert.ok(!main.includes(mark), `the main entry does not carry ${mark}`);
  }
  const size = JSON.parse(readFileSync(new URL('size.json', dist), 'utf8'));
  assert.equal(typeof size.library.chunks['deprecated-views'], 'number', 'the size report measures the chunk');
  assert.ok(readdirSync(new URL('chunks/', dist)).includes(lazy[0]));
});

test('a Chart shows a loading status until its drawing arrives, then draws as before', async () => {
  const env = envelope('old', [{ id: 'c', component: 'Chart', kind: 'bar', title: 'Spend', series: [{ name: 'a', path: '/a' }] },
    { id: 'g', component: 'Graph', nodes: '/n', edges: '/e' }], { a: [{ x: 'q1', y: 1 }, { x: 'q2', y: 3 }], n: [{ id: 'x', title: 'X' }], e: [] });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  // the chunk can arrive within the first act (it is a file read away), so an observer keeps every loading status the
  // page drew on the way
  const seen = [];
  const watch = new MutationObserver(records => records.forEach(r => r.addedNodes.forEach(n => {
    if (n.nodeType === 1) seen.push(...(n.matches('.as-pending') ? [n] : []), ...n.querySelectorAll('.as-pending'));
  })));
  watch.observe(container, { childList: true, subtree: true });
  await React.act(async () => { root.render(React.createElement(ui.Surfaces, { envelopes: env })); });
  watch.disconnect();
  const pending = seen.map(p => ({ component: p.getAttribute('data-component'), role: p.getAttribute('role'), busy: p.getAttribute('aria-busy'), state: p.getAttribute('data-state'), text: p.textContent }));
  assert.deepEqual(pending.map(p => p.component).sort(), ['Chart', 'Graph'], 'each kept its place, named, while the chunk loaded');
  for (const p of pending) {
    assert.equal(p.role, 'status', 'a status a screen reader announces');
    assert.equal(p.busy, 'true');
    assert.equal(p.state, 'loading');
  }
  assert.match(pending.find(p => p.component === 'Chart').text, /Loading the chart/);
  await ui.loadDeprecatedViews();
  await React.act(async () => { await new Promise(r => setTimeout(r, 0)); });
  assert.equal(container.querySelector('.as-pending'), null, 'the status is gone');
  const chart = container.querySelector('.bma-chart[data-component="Chart"]');
  assert.ok(chart, 'the chart draws');
  assert.equal(chart.querySelectorAll('svg path').length, 2, 'two bars');
  assert.ok(container.querySelector('.bma-graph[data-component="Graph"] .node'), 'the graph draws');
  // once loaded, a new one draws at once: no loading status on the way
  const again = document.createElement('div');
  document.body.appendChild(again);
  const root2 = createRoot(again);
  const seen2 = [];
  const watch2 = new MutationObserver(records => records.forEach(r => r.addedNodes.forEach(n => { if (n.nodeType === 1 && (n.matches('.as-pending') || n.querySelector('.as-pending'))) seen2.push(n); })));
  watch2.observe(again, { childList: true, subtree: true });
  await React.act(async () => { root2.render(React.createElement(ui.Surfaces, { envelopes: envelope('old2', [{ id: 'c', component: 'Chart', kind: 'line', series: [{ name: 'a', path: '/a' }] }], { a: [{ x: 'q1', y: 1 }] }) })); });
  watch2.disconnect();
  assert.deepEqual(seen2, [], 'no loading status once the chunk is in');
  assert.ok(again.querySelector('.bma-chart[data-kind="line"]'));
  await React.act(async () => { root.unmount(); root2.unmount(); });
});
