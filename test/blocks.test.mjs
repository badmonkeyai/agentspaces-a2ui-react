// The blocks of an answer (agentspaces-blocks): a Chat's blocks draw fenced blocks with reviewed components and every
// other block as code; a block past its size, or one that does not read, draws as code with the reason; a diagram's
// SVG keeps no script, no handler and no foreign HTML; code is highlighted with its text escaped; an image draws only
// one of the page's files, and a remote one stays words with its address.
const { React, mount, ui } = await import('./setup.mjs');
const { default: test } = await import('node:test');
const { default: assert } = await import('node:assert/strict');

const settle = async () => { await React.act(async () => { for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 5)); }); };

/** A chat with one agent answer of the given Markdown, the given blocks, and the page's files. */
async function answer(text, blocks, files = []) {
  const rows = [{ id: 'q', key: 'k', from: { kind: 'person', name: 'ana' }, text: 'show me', at: '2026-12-12T10:00:00Z' },
    { id: 'a', key: 'k', from: { kind: 'agent', name: 'helper' }, text, format: 'text/markdown', inReplyTo: 'q', at: '2026-12-12T10:00:01Z' }];
  const env = [
    { version: '1.0', createSurface: { surfaceId: 's', catalogId: 'agentspaces-widgets' } },
    { version: '1.0', updateComponents: { surfaceId: 's', components: [{ id: 'root', component: 'Column', children: ['chat'] }, { id: 'chat', component: 'Chat', key: 'k', blocks }] } },
    { version: '1.0', updateDataModel: { surfaceId: 's', path: '/', value: { conversations: rows, files } } },
  ];
  ui.fileSources.set('s', { url: f => `/files/app/${f.root}?view=1` });
  const m = await mount(React.createElement(ui.Surfaces, { envelopes: env, onAction: () => undefined }));
  await settle();
  return { ...m, text: () => m.container.textContent ?? '' };
}

const fence = (lang, body) => '```' + lang + '\n' + body + '\n```';

test('a block the chat does not enable draws as code with its Copy button', async () => {
  const a = await answer(fence('mermaid', 'graph TD; A-->B'), []);
  assert.ok(a.container.querySelector('.as-code .as-code-copy'), 'the chat\'s code block');
  assert.equal(a.container.querySelector('.as-block-diagram'), null);
  await a.unmount();
});

test('a diagram draws through the pack with its SVG sanitized and its source as text; a large or broken one draws as code', async () => {
  ui.useMermaidDraw(async (_id, src) => `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><foreignObject><div>html</div></foreignObject><a href="javascript:alert(3)"><text>${src.length}</text></a><g onclick="alert(4)"><rect width="10" height="10"/></g></svg>`);
  const a = await answer(fence('mermaid', 'graph TD; A-->B'), ['mermaid']);
  // the drawing passes the SVG sanitizer (tools/blocks-check.mjs checks the sanitizer and Mermaid itself in Chrome)
  const drawn = a.container.querySelector('.as-block-diagram .as-block-svg');
  assert.ok(drawn, 'the drawing');
  assert.equal(drawn.getAttribute('role'), 'img');
  assert.doesNotMatch(drawn.innerHTML, /<script|onload|onclick|foreignObject|javascript:/i, 'no script, handler, foreign HTML or script link: ' + drawn.innerHTML);
  assert.match(a.container.querySelector('details.as-block-source').textContent, /graph TD; A-->B/, 'the source as its text');
  await a.unmount();
  const big = await answer(fence('mermaid', 'graph TD;\n' + 'A-->B;\n'.repeat(4000)), ['mermaid']);
  assert.match(big.text(), /too large to draw/);
  await big.unmount();
  ui.useMermaidDraw(async () => { throw new Error('Parse error on line 1\nmore'); });
  const broken = await answer(fence('mermaid', 'not a diagram'), ['mermaid']);
  assert.match(broken.text(), /could not be drawn: Parse error on line 1/);
  assert.match(broken.text(), /not a diagram/, 'its text still shows');
  await broken.unmount();
});

test('code is highlighted with its text escaped, in its language or any other when code is enabled', async () => {
  const a = await answer(fence('js', 'const x = "<img src=x onerror=alert(1)>"; // note'), ['code']);
  const code = a.container.querySelector('.as-block-highlighted code.hljs');
  assert.ok(code, 'highlighted');
  assert.ok(code.querySelector('span[class^="hljs-"]'), 'spans with highlight classes');
  assert.equal(code.querySelector('img'), null, 'the code\'s text stays text');
  assert.match(code.textContent, /<img src=x onerror=alert\(1\)>/);
  await a.unmount();
});

test('a dependency graph draws its nodes and edges, with the edges as a list; a source that does not read draws as code', async () => {
  const g = ui.parseGraph('api -> db, cache : reads\nweb -> api\n# a comment\nlonely', 'deps');
  assert.deepEqual(g.nodes.map(n => n.id).sort(), ['api', 'cache', 'db', 'lonely', 'web']);
  assert.equal(g.edges.length, 3);
  assert.equal(g.edges[0].label, 'reads');
  assert.deepEqual([...ui.graphColumns(g.nodes, g.edges)].filter(([k]) => ['web', 'api', 'db'].includes(k)).sort(), [['api', 1], ['db', 2], ['web', 0]]);
  const a = await answer(fence('deps', 'web -> api\napi -> db'), ['deps']);
  assert.equal(a.container.querySelectorAll('.as-block-graph .as-block-node').length, 3);
  assert.equal(a.container.querySelectorAll('.as-block-graph .as-block-edge').length, 2);
  assert.match(a.container.querySelector('.as-block-graph details').textContent, /web → api/);
  await a.unmount();
  const j = await answer(fence('graph', JSON.stringify({ nodes: [{ id: 'a', label: 'Alpha' }], edges: [{ from: 'a', to: 'b' }] })), ['graph']);
  assert.match(j.text(), /Alpha/);
  await j.unmount();
  const bad = await answer(fence('graph', '{not json'), ['graph']);
  assert.match(bad.text(), /could not be drawn: the graph is not JSON/);
  await bad.unmount();
});

test('a chart draws as Visualize does from its spec and rows; one with no rows draws as code', async () => {
  const a = await answer(fence('chart', JSON.stringify({ mark: 'column', x: 'month', y: ['spend'], title: 'Spend', rows: [{ month: 'Jan', spend: 3 }, { month: 'Feb', spend: 5 }] })), ['chart']);
  assert.ok(a.container.querySelector('.as-block-chart [data-component="Visualize"]'), 'drawn as Visualize');
  assert.match(a.text(), /Spend/);
  await a.unmount();
  assert.throws(() => ui.parseChart('{"x":"m"}'), /no rows/);
  const bad = await answer(fence('chart', '{"x": "m"}'), ['chart']);
  assert.match(bad.text(), /could not be drawn: the chart has no rows/);
  await bad.unmount();
});

test('a table draws from CSV or JSON rows, the first 500 and the count of the rest', async () => {
  const csv = 'crew,free\n' + Array.from({ length: 600 }, (_, i) => `c${i},yes`).join('\n');
  const a = await answer(fence('csv', csv), ['csv']);
  assert.equal(a.container.querySelectorAll('.as-block-table tbody tr').length, 500);
  assert.match(a.text(), /The first 500 of 600 rows/);
  await a.unmount();
  assert.deepEqual(ui.parseTable('[{"a":1,"b":{"c":2}},{"a":3}]', 'table'), { header: ['a', 'b'], rows: [['1', '{"c":2}'], ['3', '']], total: 2 });
});

test('an image draws only one of the page\'s files; a remote one stays words with its address; without the pack it is its words', async () => {
  const files = [{ id: 'f-1', name: 'chart.png', mediaType: 'image/png', root: 'bafy1' }];
  const md = '![The chart](file:f-1) and ![A cat](https://evil.example/cat.png) and ![Gone](file:f-9)';
  const a = await answer(md, ['image'], files);
  const imgs = [...a.container.querySelectorAll('img')];
  assert.equal(imgs.length, 1, 'only the page\'s file');
  assert.equal(imgs[0].getAttribute('src'), '/files/app/bafy1?view=1');
  assert.equal(imgs[0].getAttribute('alt'), 'The chart');
  assert.match(a.text(), /A cat \(https:\/\/evil\.example\/cat\.png\)/);
  assert.match(a.text(), /not one of this page's files: f-9/);
  await a.unmount();
  const off = await answer(md, [], files);
  assert.equal(off.container.querySelectorAll('img').length, 0);
  assert.doesNotMatch(off.text(), /evil\.example/);
  await off.unmount();
});

test('the catalog\'s components draw on their own from their source', async () => {
  const env = [
    { version: '1.0', createSurface: { surfaceId: 'b', catalogId: 'agentspaces-blocks' } },
    { version: '1.0', updateComponents: { surfaceId: 'b', components: [{ id: 'root', component: 'Column', children: ['g', 't'] },
      { id: 'g', component: 'DependencyGraph', source: 'a -> b' }, { id: 't', component: 'TableBlock', format: 'table', source: '[{"x":1}]' }] } },
  ];
  const m = await mount(React.createElement(ui.Surfaces, { envelopes: env, onAction: () => undefined }));
  await settle();
  assert.equal(m.container.querySelectorAll('[data-component="DependencyGraph"] .as-block-node').length, 2);
  assert.equal(m.container.querySelectorAll('[data-component="TableBlock"] td').length, 1);
  await m.unmount();
});

// The gallery's axe run at 375 px (the integration of the 2026-12-15 remix round): the code block's pre and the graph's
// and table's scroll boxes overflowed with nothing focusable inside (scrollable-region-focusable, serious), once the
// blocks' examples joined the gallery. A scroll box that overflows is a named group in the tab order, as a split's pane
// is; one that fits stays out of it. happy-dom lays nothing out, so the boxes' sizes are set here.
test('a block that scrolls sideways is a named group a keyboard reaches; one that fits is not in the tab order', async () => {
  const proto = globalThis.HTMLElement.prototype;
  const saved = ['scrollWidth', 'clientWidth'].map(k => [k, Object.getOwnPropertyDescriptor(proto, k)]);
  const size = (scroll, client) => { Object.defineProperty(proto, 'scrollWidth', { configurable: true, get() { return scroll; } }); Object.defineProperty(proto, 'clientWidth', { configurable: true, get() { return client; } }); };
  try {
    size(900, 300);
    const text = [fence('js', 'const wide = "' + 'x'.repeat(200) + '";'), fence('deps', 'web -> api\napi -> db\ndb -> backup'), fence('csv', 'a,b,c\n1,2,3')].join('\n\n');
    const a = await answer(text, ['code', 'deps', 'csv']);
    const boxes = [a.container.querySelector('.as-code pre'), a.container.querySelector('.as-block-graph .as-block-scroll'), a.container.querySelector('.as-block-table .as-block-scroll')];
    assert.deepEqual(boxes.map(b => b && [b.getAttribute('tabindex'), b.getAttribute('role'), !!b.getAttribute('aria-label')]),
      [['0', 'group', true], ['0', 'group', true], ['0', 'group', true]], 'every overflowing scroll box is reachable and named');
    await a.unmount();
    size(300, 300);
    const f = await answer(fence('js', 'const x = 1;'), ['code']);
    assert.equal(f.container.querySelector('.as-code pre').getAttribute('tabindex'), null, 'a block that fits adds no tab stop');
    await f.unmount();
  } finally {
    saved.forEach(([k, d]) => (d ? Object.defineProperty(proto, k, d) : delete proto[k]));
  }
});

// srad/a2ui-remix.md RMX-G-09: an a2ui block is a screen its host compiles and checks; the open renderer draws none
test('an a2ui block where no host draws one is a short note, never its markup', async () => {
  const a = await answer('Here.\n\n' + fence('a2ui', 'root = Text("<b>hi</b>")') + '\n\nAfter.', ['a2ui']);
  assert.match(a.text(), /This answer holds a screen this page cannot show\./);
  assert.doesNotMatch(a.text(), /root =|<b>/, 'no markup of the block');
  assert.match(a.text(), /Here\.[\s\S]*After\./, 'the words around it stay');
  const big = await answer(fence('a2ui', 'x'.repeat(300 * 1024)), ['a2ui']);
  assert.match(big.text(), /holds a screen this page cannot show/, 'a large one too, never as code');
  await a.unmount();
  await big.unmount();
});

test('a host\'s a2ui renderer reads the answer\'s line, and a person\'s line never reaches it', async () => {
  const seen = [];
  const Host = ({ code }) => { const b = React.useContext(ui.BlocksContext); seen.push({ code, line: b.line }); return React.createElement('span', { className: 'host-screen' }, 'drawn'); };
  ui.registerBlockRenderer(['a2ui'], { Component: Host, maxBytes: 1 << 20, pack: 'test' });
  try {
    const rows = [{ id: 'q', key: 'k', from: { kind: 'person', name: 'ana' }, text: fence('a2ui', 'root = Text("mine")'), format: 'text/markdown', at: '2026-12-12T10:00:00Z' },
      { id: 'a', key: 'k', from: { kind: 'agent', name: 'helper' }, text: 'Look:\n' + fence('a2ui', 'root = Text("theirs")'), format: 'text/markdown', inReplyTo: 'q', at: '2026-12-12T10:00:01Z' }];
    const env = [
      { version: '1.0', createSurface: { surfaceId: 's2', catalogId: 'agentspaces-widgets' } },
      { version: '1.0', updateComponents: { surfaceId: 's2', components: [{ id: 'root', component: 'Column', children: ['chat'] }, { id: 'chat', component: 'Chat', key: 'k', blocks: ['a2ui'] }] } },
      { version: '1.0', updateDataModel: { surfaceId: 's2', path: '/', value: { conversations: rows } } },
    ];
    const m = await mount(React.createElement(ui.Surfaces, { envelopes: env, onAction: () => undefined }));
    await settle();
    assert.equal(m.container.querySelectorAll('.host-screen').length, 1, 'the agent\'s block alone');
    assert.ok(seen.every(s => s.line?.id === 'a' && s.line?.kind === 'agent' && s.line?.surface === 's2'), JSON.stringify(seen));
    assert.ok(seen.some(s => s.code.includes('theirs')) && !seen.some(s => s.code.includes('mine')));
    assert.match(m.container.textContent, /root = Text\("mine"\)/, 'the person\'s line stays their words');
    await m.unmount();
  } finally {
    ui.registerBlockRenderer(['a2ui'], { Component: ui.HostScreen, maxBytes: Number.MAX_SAFE_INTEGER, pack: 'host' });
  }
});
