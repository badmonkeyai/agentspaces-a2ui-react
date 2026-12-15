// The conversation, workspace and split layouts, the heatmap and the file tree draw from chunks of their own, each loaded
// the first time a page draws one: the main entry does not carry their drawings, a page shows a loading status a screen
// reader announces until the chunk arrives, and then it draws as it did. This file loads the chunks itself (setup.mjs
// loads them ahead for every other test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.AS_LAZY_VIEWS = true;
const { React, ui, envelope } = await import('./setup.mjs');
const { createRoot } = await import('react-dom/client');
const dist = new URL('../dist/', import.meta.url);
const main = readFileSync(new URL('index.js', dist), 'utf8');
const size = JSON.parse(readFileSync(new URL('size.json', dist), 'utf8'));

// each chunk, a mark of its drawing the main entry must not carry
const CHUNKS = { 'layout-views': ['Resize the menu', 'as-conversation-body'], HeatmapView: ['as-heatmap'], 'tree-view': ['for everyone in the group?'] };

test('the main entry loads the layouts, the heatmap and the file tree on first use, each from a chunk of its own', () => {
  for (const [name, marks] of Object.entries(CHUNKS)) {
    const lazy = [...main.matchAll(new RegExp(`import\\("\\./chunks/(${name}-[A-Z0-9]+\\.js)"\\)`, 'g'))].map(m => m[1]);
    assert.equal(lazy.length, 1, `${name}: one chunk, loaded by a dynamic import`);
    const chunk = readFileSync(new URL('chunks/' + lazy[0], dist), 'utf8');
    for (const mark of marks) {
      assert.ok(chunk.includes(mark), `${name} draws ${mark}`);
      assert.ok(!main.includes(mark), `the main entry does not carry ${mark}`);
    }
    assert.equal(typeof size.library.chunks[name], 'number', `the size report measures ${name}`);
  }
});

/** Renders the element; returns the container, every loading status drawn on the way, and the unmount. */
async function watch(element) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  // a chunk can arrive within the first act (it is a file read away), so an observer keeps every status drawn on the way
  const seen = [];
  const obs = new MutationObserver(records => records.forEach(r => r.addedNodes.forEach(n => {
    if (n.nodeType === 1) seen.push(...(n.matches('.as-pending') ? [n] : []), ...n.querySelectorAll('.as-pending'));
  })));
  obs.observe(container, { childList: true, subtree: true });
  await React.act(async () => { root.render(element); });
  obs.disconnect();
  return { container, seen, unmount: async () => { await React.act(async () => root.unmount()); container.remove(); } };
}
const settle = () => React.act(async () => { await new Promise(r => setTimeout(r, 0)); });
const announced = p => {
  assert.equal(p.getAttribute('role'), 'status', 'a status a screen reader announces');
  assert.equal(p.getAttribute('aria-live'), 'polite');
  assert.equal(p.getAttribute('aria-busy'), 'true');
  assert.equal(p.getAttribute('data-state'), 'loading');
};

test('a conversation shows a loading status until its layout arrives, then draws as before; a workspace and a split then draw at once', async () => {
  const render = id => React.createElement('p', { 'data-surface': id }, 'surface ' + id);
  const layout = { kind: 'conversation', chat: 'chat', areas: [{ page: 'plan', label: 'Plan' }, { page: 'about', label: 'About' }] };
  const first = await watch(React.createElement(ui.Pages, { surfaces: ['chat', 'plan', 'about'], render, layout, title: 'Trip planner' }));
  assert.equal(first.seen.length, 1, 'one status for the page');
  announced(first.seen[0]);
  assert.equal(first.seen[0].getAttribute('data-layout'), 'conversation');
  assert.match(first.seen[0].textContent, /Loading the page/);
  await ui.loadLayouts();
  await settle();
  assert.equal(first.container.querySelector('.as-pending'), null, 'the status is gone');
  assert.equal(first.container.querySelector('.as-conversation-name').textContent, 'Trip planner');
  assert.equal(first.container.querySelector('section[aria-label="Chat"] [data-surface]').dataset.surface, 'chat');
  assert.deepEqual([...first.container.querySelectorAll('[role="tab"]')].map(t => t.textContent), ['Plan', 'About']);
  await first.unmount();
  const workspace = { kind: 'workspace', chat: { page: 'chat' }, details: { areas: [{ page: 'plan', label: 'Plan' }] } };
  const second = await watch(React.createElement(ui.Pages, { surfaces: ['chat', 'plan'], render, layout: workspace, title: 'T' }));
  assert.deepEqual(second.seen, [], 'no loading status once the chunk is in');
  assert.ok(second.container.querySelector('.as-workspace section[aria-label="Chat"] [data-surface="chat"]'));
  await second.unmount();
  const split = { kind: 'split', panes: [{ page: 'a', size: 0.5 }, { page: 'b', size: 0.5 }] };
  const third = await watch(React.createElement(ui.Pages, { surfaces: ['a', 'b'], render, layout: split }));
  assert.deepEqual(third.seen, []);
  assert.ok(third.container.querySelector('agentspaces-split [data-page="b"] [data-surface="b"]'));
  await third.unmount();
});

test('a heatmap and a file tree show a loading status until their drawings arrive, then draw as before', async () => {
  const env = envelope('lazy', [
    { id: 'hm', component: 'Visualize', rows: '/cells', mark: 'heatmap', x: 'x', row: 'y', y: 'v' },
  ], { cells: [{ x: '1', y: 'Mon', v: 2 }, { x: '2', y: 'Mon', v: 5 }] });
  const files = [
    { version: '1.0', createSurface: { surfaceId: 'lazy-files', catalogId: 'agentspaces-widgets' } },
    { version: '1.0', updateComponents: { surfaceId: 'lazy-files', components: [{ id: 'root', component: 'FileTree', reads: '/files', label: 'Files' }] } },
    { version: '1.0', updateDataModel: { surfaceId: 'lazy-files', path: '/', value: { files: [{ name: 'a.txt', path: 'docs/a.txt', size: 3 }] } } },
  ];
  const page = await watch(React.createElement(ui.Surfaces, { envelopes: [...env, ...files] }));
  // a surface's root may draw more than once while its data arrives, so the statuses are counted by component
  const pending = [...new Set(page.seen.map(p => p.getAttribute('data-component')))].sort();
  assert.deepEqual(pending, ['FileTree', 'Visualize'], 'each kept its place, named, while its chunk loaded');
  page.seen.forEach(announced);
  assert.match(page.seen.find(p => p.getAttribute('data-component') === 'Visualize').textContent, /Loading the heatmap/);
  await Promise.all([ui.loadHeatmap(), ui.loadFileTree()]);
  await settle();
  assert.equal(page.container.querySelector('.as-pending'), null, 'the statuses are gone');
  assert.ok(page.container.querySelector('.as-heatmap[data-component="Visualize"] [data-cell]'), 'the heatmap draws its cells');
  assert.ok(page.container.querySelector('.as-filetree[data-component="FileTree"] agentspaces-tree'), 'the tree draws');
  await page.unmount();
});
