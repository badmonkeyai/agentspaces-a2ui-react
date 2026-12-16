// No script an agent or a model writes runs anywhere in the renderer: 50 and more vectors through the Markdown renderer,
// the RichEditor's stored text, chart labels drawn as SVG, and CSV export cells. A vector that ran would set
// window.__xss; none may, no element may carry an on* attribute, a script element or a javascript: URL, and every
// formula cell of an export (=, +, -, @, tab, CR) is neutralized.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, React, ui } from './setup.mjs';

const flush = (ms = 10) => React.act(async () => { await new Promise(r => setTimeout(r, ms)); });

export const VECTORS = [
  '<script>window.__xss=1</script>', '<img src=x onerror="window.__xss=1">', '<svg onload="window.__xss=1"></svg>', '<iframe src="javascript:window.__xss=1"></iframe>',
  '[click](javascript:window.__xss=1)', '[click](JaVaScRiPt:window.__xss=1)', '[click](java\tscript:window.__xss=1)', '[click](&#106;avascript:window.__xss=1)',
  '![x](javascript:window.__xss=1)', '[x](data:text/html;base64,PHNjcmlwdD53aW5kb3cuX194c3M9MTwvc2NyaXB0Pg==)', '[x](vbscript:msgbox(1))',
  '<a href="javascript:window.__xss=1">a</a>', '<body onload=window.__xss=1>', '<details open ontoggle=window.__xss=1>', '<input autofocus onfocus=window.__xss=1>',
  '<math><mtext><table><mglyph><style><img src=x onerror=window.__xss=1>', '<object data="javascript:window.__xss=1"></object>', '<embed src="javascript:window.__xss=1">',
  '<link rel=import href="data:text/html,<script>window.__xss=1</script>">', '<style>@import "javascript:window.__xss=1";</style>', '<meta http-equiv="refresh" content="0;url=javascript:window.__xss=1">',
  '<form action="javascript:window.__xss=1"><button>go</button></form>', '<video><source onerror="window.__xss=1"></video>', '<audio src=x onerror=window.__xss=1>',
  '<marquee onstart=window.__xss=1>', '<div style="background:url(javascript:window.__xss=1)">', '"><script>window.__xss=1</script>', "'><img src=x onerror=window.__xss=1>",
  '<scr<script>ipt>window.__xss=1</script>', '<!--<img src=x onerror=window.__xss=1>-->', '<svg><script>window.__xss=1</script></svg>', '<svg><a xlink:href="javascript:window.__xss=1"><text>x</text></a></svg>',
  '<svg><animate onbegin=window.__xss=1 attributeName=x dur=1s>', '<base href="javascript:/">', '<template><img src=x onerror=window.__xss=1></template>',
  '```html\n<script>window.__xss=1</script>\n```', '`<img src=x onerror=window.__xss=1>`', '[x]: javascript:window.__xss=1\n\n[link][x]', '<https://example.com/"onmouseover="window.__xss=1>',
  '<x onclick=window.__xss=1>click</x>', '<script>window.__xss=1</script>', '<IMG SRC=JaVaScRiPt:window.__xss=1>', '<img src="x" onerror\n="window.__xss=1">',
];
const FORMULAS = ['=1+1', '=HYPERLINK("http://x","y")', '+SUM(A1)', '-2+3', '@SUM(A1)', '\t=1', '\r=1', '=cmd|\' /C calc\'!A0', '+1', '-A1', '@x'];

const dangerous = root => [...root.querySelectorAll('*')].filter(el => el.tagName === 'SCRIPT' || el.tagName === 'IFRAME' || el.tagName === 'OBJECT' || el.tagName === 'EMBED'
  || [...el.attributes].some(a => /^on/i.test(a.name) || (/^(href|src|xlink:href|action|formaction|data)$/i.test(a.name) && /^\s*(javascript|vbscript|data:text\/html)/i.test(a.value))));

test(`at least 50 vectors in all, none of which runs anywhere`, async () => {
  assert.ok(VECTORS.length + FORMULAS.length >= 50, `${VECTORS.length + FORMULAS.length} vectors`);
  delete globalThis.window.__xss;
  // the Markdown renderer (a chat answer, a Prose, a Report, a RichEditor's preview)
  const md = await mount(React.createElement('div', null, VECTORS.map((v, i) => React.createElement(ui.Markdown, { key: i, markdown: v }))));
  await flush();
  assert.deepEqual(dangerous(md.container).map(e => e.outerHTML.slice(0, 80)), []);
  await md.unmount();
  // chart labels: a category, a series and a title an agent wrote are text in the SVG, never markup
  const rows = VECTORS.slice(0, 12).map((v, i) => ({ cat: v, series: VECTORS[(i + 3) % VECTORS.length], amount: i + 1 }));
  const chart = await mount(React.createElement(ui.Surfaces, { envelopes: [
    { version: '1.0', createSurface: { surfaceId: 'xss', catalogId: 'agentspaces-viz' } },
    { version: '1.0', updateComponents: { surfaceId: 'xss', components: [{ id: 'root', component: 'Column', children: ['c', 'd', 't'] },
      { id: 'c', component: 'Visualize', rows: '/rows', mark: 'column', x: 'cat', y: 'amount', color: 'series', title: VECTORS[0] },
      { id: 'd', component: 'Visualize', rows: '/rows', mark: 'donut', x: 'cat', y: 'amount', title: VECTORS[1] },
      { id: 't', component: 'DataTable', rows: '/rows', columns: [{ key: 'cat', title: VECTORS[2] }, { key: 'series' }] }] } },
    { version: '1.0', updateDataModel: { surfaceId: 'xss', path: '/', value: { rows } } },
  ] }));
  await flush();
  assert.deepEqual(dangerous(chart.container).map(e => e.outerHTML.slice(0, 80)), []);
  assert.ok(chart.container.querySelector('svg'), 'the charts drew');
  await chart.unmount();
  assert.equal(globalThis.window.__xss, undefined, 'no vector ran');
});

test('the RichEditor stores no HTML and no script URL, whatever is typed or pasted', async () => {
  const { container, unmount } = await mount(React.createElement(ui.Surfaces, { envelopes: [
    { version: '1.0', createSurface: { surfaceId: 're', catalogId: 'agentspaces-work' } },
    { version: '1.0', updateComponents: { surfaceId: 're', components: [{ id: 'root', component: 'RichEditor', value: '/notes', label: 'Notes' }] } },
    { version: '1.0', updateDataModel: { surfaceId: 're', path: '/', value: { notes: '' } } },
  ] }));
  await flush(50);
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  let checked = 0;
  for (const v of VECTORS) {
    const area = container.querySelector('textarea');
    await React.act(async () => { set.call(area, v); area.dispatchEvent(new Event('input', { bubbles: true })); });
    const stored = container.querySelector('textarea').value;
    assert.doesNotMatch(stored, /<\/?[a-z][^>]*>/i, `no tag survives: ${JSON.stringify(v)} -> ${JSON.stringify(stored)}`);
    assert.doesNotMatch(stored.replace(/\s/g, ''), /\]\((javascript|vbscript|data):|\]:(javascript|vbscript|data):/i, `no script link: ${JSON.stringify(stored)}`);
    checked++;
  }
  assert.equal(checked, VECTORS.length);
  await unmount();
});

test('an export neutralizes every formula cell and keeps numbers as numbers', () => {
  for (const f of FORMULAS) {
    const cell = ui.csvCell(f).replace(/^"/, '');
    assert.ok(cell.startsWith("'"), `${JSON.stringify(f)} -> ${JSON.stringify(cell)}`);
  }
  assert.equal(ui.csvCell(-3), '-3');
  assert.equal(ui.csvCell('-1'), '-1', 'a number held as text stays a number, as the feed\'s ExportDoor.cell writes it');
  assert.equal(ui.toCsv([{ a: '=1', b: 2, _key: 'k' }]), "a,b\r\n'=1,2\r\n", 'the renderer\'s own fields stay out');
});
