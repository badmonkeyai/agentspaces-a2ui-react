#!/usr/bin/env node
/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The accessibility check of the gallery: serves dist/ on a free port, opens dist/gallery.html (and dist/layouts.html, the
// composable shell at a phone's and a desktop's width) in headless Chrome over
// the DevTools protocol in light and in dark mode, waits for every golden to draw, runs axe-core over the page twice
// (as drawn, then with every menu open), and fails on any violation of any impact (GEO-Q-31: the minor and moderate
// ones were fixed, so none may come back). It writes what it found to dist/axe.json. Without Chrome it says so and stops, as the platform's gallery shot does.
// Every built-in look (A2UI Remix themes, 2026-12-15: the default, light, metal, clean) is checked in each mode it has,
// the gallery at 1440 and 375 px and the layouts below; AXE_LOOKS=bad-monkey,metal narrows the run to some looks.
//   node tools/gallery-axe.mjs
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromeOrExit } from './chrome.mjs';

const CHROME = chromeOrExit('gallery-axe');   // without Chrome: NOT CHECKED, or a failure where the run requires it (tools/chrome.mjs)
const AXE = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = createServer((req, res) => {
  const path = join('dist', decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '') || 'gallery.html');
  if (!existsSync(path)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }); res.end(readFileSync(path));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const debug = 9100 + Math.floor(Math.random() * 300);
const profile = '/tmp/as_axe_' + debug;
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--window-size=1280,1600', '--remote-debugging-port=' + debug, '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
let targets;
for (let attempt = 0; ; attempt++) { try { targets = await (await fetch(`http://127.0.0.1:${debug}/json`)).json(); break; } catch (e) { if (attempt >= 50) throw e; await new Promise(r => setTimeout(r, 200)); } }
const ws = new WebSocket((targets.find(t => t.type === 'page') || targets[0]).webSocketDebuggerUrl);
await new Promise(r => (ws.onopen = r));
let id = 0; const pending = {}; const errors = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending[m.id]) { pending[m.id](m); delete pending[m.id]; }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending[i] = res; ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expression, awaitPromise = false) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise })).result?.result?.value;
await send('Runtime.enable'); await send('Page.enable');

const report = {};
let failed = 0;
// the built-in looks and the modes each has (a look without a dark mode draws its light tokens in either)
const LOOK_MODES = { 'bad-monkey': ['light', 'dark'], light: ['light'], metal: ['light', 'dark'], clean: ['light'] };
const LOOKS = (process.env.AXE_LOOKS ? process.env.AXE_LOOKS.split(',') : Object.keys(LOOK_MODES)).filter(l => LOOK_MODES[l]);
const RUNS = LOOKS.flatMap(look => LOOK_MODES[look].map(mode => ({ look, mode })));
const named = (look, mode) => (look === 'bad-monkey' ? mode : `${look} ${mode}`);
try {
  for (const { look, mode: m } of RUNS) for (const width of [1440, 375]) {
    const mode = m;
    await send('Emulation.setDeviceMetricsOverride', { width, height: width < 600 ? 812 : 1600, deviceScaleFactor: 1, mobile: width < 600 });
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/gallery.html?mode=${mode}&look=${look}` });
    for (let i = 0; i < 50; i++) { if ((await evaluate(`document.querySelectorAll('[data-golden]').length`)) >= 20) break; await new Promise(r => setTimeout(r, 200)); }
    // the deprecated Chart, Map and Graph draw from a chunk loaded on first use: the check waits for their drawings
    for (let i = 0; i < 50; i++) { if ((await evaluate(`document.querySelectorAll('.as-pending').length`)) === 0) break; await new Promise(r => setTimeout(r, 200)); }
    await new Promise(r => setTimeout(r, 800));
    await evaluate(AXE);
    for (const pass of ['drawn', 'menus open']) {
      // a Menu's and a LayerMenu's lists are hidden until their trigger opens them, and axe skips hidden content, so the
      // second pass opens every one and fails when one stayed shut: an unchecked list would pass as no violation
      if (pass === 'menus open') {
        const opened = await evaluate(`(() => { const b = [...document.querySelectorAll('[data-component="Menu"] > button:not([disabled]), [data-component="LayerMenu"] > button:not([disabled])')];
          b.forEach(x => x.click()); return b.length; })()`);
        await new Promise(r => setTimeout(r, 300));
        const shut = await evaluate(`[...document.querySelectorAll('[data-component="Menu"] > button:not([disabled]), [data-component="LayerMenu"] > button:not([disabled])')].filter(x => x.getAttribute('aria-expanded') !== 'true').length`);
        console.log(`gallery-axe: ${named(look, mode)} mode, ${width} px, ${opened} menu(s) opened, ${shut} still shut`);
        if (shut) { console.log('gallery-axe: a menu did not open, so its list goes unchecked'); failed += shut; }
      }
      await new Promise(r => setTimeout(r, 300));
      const found = JSON.parse(await evaluate(`axe.run(document, { resultTypes: ['violations'] }).then(r => JSON.stringify(r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 5).map(n => n.target.join(' ')) }))))`, true));
      const serious = found.filter(v => v.impact === 'serious' || v.impact === 'critical');
      report[`${named(look, mode)}, ${width} px, ${pass}`] = found;
      failed += found.length;
      console.log(`gallery-axe: ${named(look, mode)} mode, ${width} px, ${pass}: ${found.length} violation(s), ${serious.length} serious or critical`);
      for (const v of found) console.log(`  ${v.impact} ${v.id}: ${v.help}\n    ${v.nodes.join('\n    ')}`);
    }
  }
  // the composable shell (dist/layouts.html): every navigation kind, the grid and the master-detail (its drawer open on a
  // phone), at 375 and 1440 px, in both modes; on the cases page a row of the case list is picked, so its bulk bar shows;
  // with app=grid, an app-level grid under the navigation on the pages without a layout of their own
  const LAYOUTS = [['rail', 'cases', 1440], ['rail', 'analytics', 375], ['bottom-bar', 'cases', 375], ['topbar', 'intake', 1440], ['tabs', 'analytics', 1440], ['topbar', 'cases', 375],
    ['tabs', 'analytics', 1440, 'app=grid'], ['rail', 'intake', 375, 'app=grid']];
  for (const { look, mode } of RUNS) {
    for (const [nav, page, width, extra] of LAYOUTS) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: width < 600 ? 812 : 900, deviceScaleFactor: 1, mobile: width < 600 });
      await send('Page.navigate', { url: `http://127.0.0.1:${port}/layouts.html?mode=${mode}&look=${look}&nav=${nav}${extra ? '&' + extra : ''}#page=${page}&selectedId=c-1` });
      for (let i = 0; i < 50; i++) { if ((await evaluate(`document.querySelectorAll('.bma-surface').length`)) >= 3) break; await new Promise(r => setTimeout(r, 200)); }
      if (page === 'cases') {
        await evaluate(`document.querySelector('input.as-bulk-box')?.click()`);
        await new Promise(r => setTimeout(r, 200));
        if (!(await evaluate(`Boolean(document.querySelector('.as-bulk-bar'))`))) { errors.push(`layouts ${nav} cases: the bulk bar did not show`); }
        // Phase B part 3: the case list is a server page whose source is offline, so its pager and its status line are checked
        if (!(await evaluate(`Boolean(document.querySelector('.as-server-pager') && document.querySelector('[data-component="DataTable"] .as-source-status'))`))) errors.push(`layouts ${nav} cases: the server pager or the source status did not show`);
      }
      if (extra === 'app=grid' && !(await evaluate(`Boolean(document.querySelector('[data-app-layout]:not([hidden]) .as-grid'))`))) errors.push(`layouts ${nav} ${page}: the app grid did not show`);
      await new Promise(r => setTimeout(r, 600));
      await evaluate(AXE);
      const found = JSON.parse(await evaluate(`axe.run(document, { resultTypes: ['violations'] }).then(r => JSON.stringify(r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 5).map(n => n.target.join(' ')) }))))`, true));
      const key = `layouts ${named(look, mode)}, ${nav}, ${page}, ${width} px${extra ? ', ' + extra : ''}`;
      report[key] = found;
      failed += found.length;
      console.log(`gallery-axe: ${key}: ${found.length} violation(s)`);
      for (const v of found) console.log(`  ${v.impact} ${v.id}: ${v.help}\n    ${v.nodes.join('\n    ')}`);
    }
  }
  await send('Emulation.clearDeviceMetricsOverride');
} finally {
  ws.close(); server.close();
  await new Promise(r => { chrome.once('exit', r); chrome.kill(); });
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
writeFileSync('dist/axe.json', JSON.stringify({ report, errors }, null, 2) + '\n');
if (errors.length) { console.log('gallery-axe: the page threw:\n  ' + errors.join('\n  ')); process.exit(1); }
if (failed) { console.log(`gallery-axe: FAILED, ${failed} violation(s)`); process.exit(1); }
console.log(`gallery-axe: no violation in ${RUNS.length} look and mode pair(s): ${RUNS.map(r => named(r.look, r.mode)).join(', ')}`);
