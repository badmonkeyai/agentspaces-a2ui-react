#!/usr/bin/env node
/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The blocks' check in a real browser: bundles the blocks with Mermaid, highlight.js and DOMPurify (without the ELK
// layout, as every bundle of this package), opens them in headless Chrome over the DevTools protocol, and checks what a
// test DOM cannot: Mermaid draws a flowchart and a sequence diagram at the strict level; a diagram that plants a script
// in a label, a click handler or a javascript: link draws with none of them; a diagram that asks for the ELK layout
// draws or fails with a reason and never loads it; the SVG sanitizer drops script, handlers, styles and foreign HTML;
// the highlighter escapes the code. Without Chrome it says so and stops, as the gallery's check does.
//   node tools/blocks-check.mjs
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { noElk } from './no-elk.mjs';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!existsSync(CHROME)) { console.log('blocks-check: skipped (no Chrome at ' + CHROME + ')'); process.exit(0); }
mkdirSync('dist/blocks-check', { recursive: true });
writeFileSync('dist/blocks-check/entry.ts', `
import { mermaidDraw, sanitizeSvg } from '../../src/blocks/mermaid';
import { highlighter } from '../../src/blocks/code';
(window as any).blocks = { mermaidDraw, sanitizeSvg, highlighter };
`);
await build({ entryPoints: ['dist/blocks-check/entry.ts'], bundle: true, format: 'esm', splitting: true, outdir: 'dist/blocks-check', target: 'es2022', platform: 'browser',
  plugins: [noElk], logLevel: 'warning', define: { 'process.env.NODE_ENV': '"production"' } });
// the package's stylesheet with a light look, so the check sees a diagram as the page draws it
writeFileSync('dist/blocks-check/a2ui-react.css', readFileSync('src/a2ui-react.css'));
writeFileSync('dist/blocks-check/index.html', '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="a2ui-react.css">'
  + '<body style="--bma-color-panel:#ffffff;--bma-color-surface:#f6f6f6;--bma-color-line:#8a8a8a;--bma-color-ink:#1a1a1a;--bma-color-ink-muted:#5a5a5a;background:#f6f6f6">'
  + '<div id="shown" class="as-block-svg as-block-mermaid" style="width:640px"></div><script type="module" src="entry.js"></script></body>');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer((req, res) => {
  const path = join('dist/blocks-check', decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '') || 'index.html');
  if (!existsSync(path)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }); res.end(readFileSync(path));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const debug = 9400 + Math.floor(Math.random() * 300);
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--remote-debugging-port=' + debug, '--user-data-dir=/tmp/as_blocks_' + debug, 'about:blank'], { stdio: 'ignore' });
let targets;
for (let attempt = 0; ; attempt++) { try { targets = await (await fetch(`http://127.0.0.1:${debug}/json`)).json(); break; } catch (e) { if (attempt >= 50) throw e; await new Promise(r => setTimeout(r, 200)); } }
const ws = new WebSocket((targets.find(t => t.type === 'page') || targets[0]).webSocketDebuggerUrl);
await new Promise(r => (ws.onopen = r));
let id = 0; const pending = {}; const loaded = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending[m.id]) { pending[m.id](m); delete pending[m.id]; }
  if (m.method === 'Network.requestWillBeSent') loaded.push(m.params.request.url); };
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending[i] = res; ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async expression => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); return r.result?.result?.value ?? { error: r.result?.exceptionDetails?.exception?.description }; };
await send('Runtime.enable'); await send('Network.enable');
await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
for (let i = 0; i < 100 && !(await evaluate('!!window.blocks')); i++) await new Promise(r => setTimeout(r, 100));
const failures = [];
const check = (name, ok, detail) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ': ' + detail)); if (!ok) failures.push(name); };
const draw = src => evaluate(`window.blocks.mermaidDraw().then(d => d('c' + Math.random().toString(36).slice(2), ${JSON.stringify(src)})).then(s => ({ svg: s }), e => ({ error: String(e && e.message || e) }))`);

const flow = await draw('graph TD\n  A[Ask] --> B{Plan}\n  B -->|yes| C[Run]\n  B -->|no| D[Stop]');
check('a flowchart draws as SVG with its labels', /<svg/.test(flow.svg || '') && /Plan/.test(flow.svg || ''), JSON.stringify(flow).slice(0, 300));
// the drawing as the page shows it: the sanitizer took Mermaid's <style>, so the stylesheet must fill the shapes (not
// SVG's black), colour the labels apart from the shapes, and each label must fit its shape (the agent apps study,
// 2026-12-12, found black shapes and cut labels)
const shown = await evaluate(`(() => { const d = document.getElementById('shown'); d.innerHTML = ${JSON.stringify(flow.svg || '')};
  const shape = d.querySelector('.node rect, .node polygon, .node path'); const label = d.querySelector('.node text');
  const nodes = [...d.querySelectorAll('.node')].map(n => { const s = n.querySelector('rect, polygon, path'), t = n.querySelector('text');
    if (!s || !t) return null; const a = s.getBoundingClientRect(), b = t.getBoundingClientRect();
    return { shape: a.width, label: b.width, left: b.left - a.left, right: a.right - b.right }; }).filter(Boolean);
  return { fill: shape && getComputedStyle(shape).fill, ink: label && getComputedStyle(label).fill, nodes }; })()`);
check('the stylesheet fills the shapes in the page\'s colour and draws the labels apart from them',
  shown.fill && shown.fill !== 'rgb(0, 0, 0)' && shown.ink && shown.ink !== shown.fill, JSON.stringify(shown).slice(0, 300));
check('the diagram keeps its own width', /^<svg width="\d+"/.test(flow.svg || ''), String(flow.svg || '').slice(0, 120));
check('each label fits inside its shape, centred', shown.nodes && shown.nodes.length >= 4 && shown.nodes.every(n => n.label <= n.shape + 1 && n.left >= 0 && n.right >= 0 && Math.abs(n.left - n.right) <= Math.max(4, n.shape * 0.1)), JSON.stringify(shown.nodes));
const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 700, height: 520, scale: 1 } });
if (shot.result && shot.result.data) writeFileSync('dist/blocks-check/flowchart.png', Buffer.from(shot.result.data, 'base64'));
const seq = await draw('sequenceDiagram\n  Ana->>Agent: Which crews are free?\n  Agent-->>Ana: Two');
check('a sequence diagram draws', /<svg/.test(seq.svg || '') && /crews/.test(seq.svg || ''), JSON.stringify(seq).slice(0, 300));
const evil = await draw('graph TD\n  A["<img src=x onerror=alert(1)>"] --> B["<script>alert(2)</script>"]\n  click A href "javascript:alert(3)"\n  click B callback "alert(4)"');
const evilSvg = evil.svg || '';
check('a planted script, handler or javascript: link draws with none of them', !/onerror|<script|javascript:|onclick/i.test(evilSvg), (evil.error || evilSvg).slice(0, 400));
const elk = await draw('%%{init: {"layout": "elk"}}%%\nflowchart TD\n  A --> B');
check('a diagram that asks for ELK draws or fails with a reason', Boolean(elk.svg) || Boolean(elk.error), JSON.stringify(elk).slice(0, 300));
// Mermaid's own ELK wrapper (MIT) may load; the ELK layout itself (elkjs) is in no file of the bundle
const elkCode = (await import('node:fs')).readdirSync('dist/blocks-check').filter(f => f.endsWith('.js'))
  .filter(f => /org\.eclipse\.elk/.test(readFileSync(join('dist/blocks-check', f), 'utf8')));
check('the bundle carries no ELK layout code (elkjs)', elkCode.length === 0, elkCode.join(', '));
const clean = await evaluate(`window.blocks.sanitizeSvg('<svg xmlns="http://www.w3.org/2000/svg"><style>*{}</style><script>x()</script><g style="x" onclick="x()"><text>Hi</text></g><foreignObject><b>no</b></foreignObject><a href="javascript:x()"><text>link</text></a></svg>')`);
check('the SVG sanitizer keeps the drawing and drops script, handlers, styles, foreign HTML and javascript: links',
  /<svg/.test(clean) && /Hi/.test(clean) && !/script|onclick|style|foreignObject|javascript:/i.test(clean), String(clean));
const code = await evaluate(`window.blocks.highlighter().then(h => h('const x = "<img src=x onerror=alert(1)>";', 'js'))`);
check('the highlighter escapes the code and adds spans only', /hljs-/.test(code) && !/<img/.test(code) && /&lt;img/.test(code), String(code).slice(0, 300));
ws.close(); chrome.kill(); server.close();
if (failures.length) { console.error('blocks-check: ' + failures.length + ' failed'); process.exit(1); }
console.log('blocks-check: all passed');
