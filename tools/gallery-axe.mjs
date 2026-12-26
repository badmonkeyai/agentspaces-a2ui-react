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
// axe skips what is hidden, so the states a person opens are opened and checked too, failing when one did not open: at
// 1440 px the gallery with a board's move menu open, every form and stepper in its error state, every FlowCanvas with a
// node selected (its inspector open), every editor's table with the caret in it (its table tools ready), and every
// calendar in its week, day and agenda views (the resource view draws as its own golden); on the layouts page, the case list's and the chart's Export menus, an overlay drawer
// and an overlay modal; the shell drawing a look's brand, and the portal (look-and-feel version 2) at 375 and 1280 px.
//   node tools/gallery-axe.mjs
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromeOrExit } from './chrome.mjs';

const CHROME = chromeOrExit('gallery-axe');   // without Chrome: NOT CHECKED, or a failure where the run requires it (tools/chrome.mjs)
const AXE = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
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
// the gallery's hidden states: a board's move menu (its first card selected), every form's and stepper's error state (a
// submit or a Next with the required fields empty), and any export menu (the layouts page's case list and chart have one)
const STATES = `(() => {
  const by = (root, sel, text) => [...root.querySelectorAll(sel)].find(b => b.textContent.trim() === text);
  const out = { exportMenus: 0, boardMenus: 0, forms: 0, steppers: 0, flowNodes: 0, editorTables: 0 };
  for (const b of document.querySelectorAll('.as-export > button[aria-expanded="false"]')) { b.click(); out.exportMenus++; }
  for (const board of document.querySelectorAll('[data-component="Board"]')) { const m = by(board, 'button', 'Move to lane…'); if (m && !m.disabled) { m.click(); out.boardMenus++; } }
  for (const f of document.querySelectorAll('form.as-form')) { const s = f.querySelector('button[type="submit"]'); if (s) { s.click(); out.forms++; } }
  for (const st of document.querySelectorAll('.as-stepper')) { const n = by(st, 'button', 'Next'); if (n) { n.click(); out.steppers++; } }
  // RMX-K-06: a FlowCanvas with its first node selected, so its inspector (fields, connect, connections) is checked
  for (const f of document.querySelectorAll('[data-component="FlowCanvas"]')) { const n = f.querySelector('.as-flow-node-body'); if (n) { n.click(); out.flowNodes++; } }
  // RMX-K-12: an editor whose text holds a table, with the caret in it, so its table tools are ready
  for (const t of document.querySelectorAll('[data-component="RichEditor"] textarea')) { const at = t.value.indexOf('|'); if (at >= 0) { t.focus(); t.setSelectionRange(at + 2, at + 2); t.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true })); out.editorTables++; } }
  return out; })()`;
const SHOWN = `({ boardMenus: document.querySelectorAll('[data-component="Board"] [role="menu"]').length,
  formErrors: document.querySelectorAll('form.as-form [aria-invalid="true"]').length, stepperErrors: document.querySelectorAll('.as-stepper [aria-invalid="true"]').length,
  flowInspectors: document.querySelectorAll('[data-component="FlowCanvas"] .as-flow-inspector-head').length,
  editorTableTools: document.querySelectorAll('[data-component="RichEditor"] .as-richeditor-table-tool:not([aria-disabled])').length })`;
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
    for (const pass of ['drawn', 'menus open', ...(width >= 1024 ? ['calendar week', 'calendar day', 'calendar agenda'] : [])]) {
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
      if (pass.startsWith('calendar ')) {
        const view = pass.slice('calendar '.length);
        // the first of these passes also opens every export menu and a board's move menu, and puts every form and stepper
        // in its error state (each stays so for the later views)
        if (view === 'week') {
          const opened = await evaluate(STATES);
          await new Promise(r => setTimeout(r, 300));
          const shown = await evaluate(SHOWN);
          console.log(`gallery-axe: ${named(look, mode)} mode, ${width} px, opened ${JSON.stringify(opened)}, shown ${JSON.stringify(shown)}`);
          for (const [k, n] of Object.entries(shown)) if (!n) { console.log(`gallery-axe: no ${k} showed, so it goes unchecked`); failed++; }
        }
        const views = await evaluate(`(() => { let n = 0; for (const c of document.querySelectorAll('[data-component="Calendar"]')) { const b = [...c.querySelectorAll('.as-cal-views button')].find(x => x.textContent.trim().toLowerCase() === ${JSON.stringify(view)}); if (b) { b.click(); n++; } } return n; })()`);
        for (let i = 0; i < 25; i++) { if ((await evaluate(`document.querySelectorAll('.as-calendar[data-view=${JSON.stringify(view)}]${view === 'agenda' ? '' : ' .as-cal-slots'}').length`)) >= views && views) break; await new Promise(r => setTimeout(r, 200)); }
        const drawn = await evaluate(`document.querySelectorAll('.as-calendar[data-view=${JSON.stringify(view)}]${view === 'agenda' ? '' : ' .as-cal-slots'}').length`);
        if (!views || drawn < views) { console.log(`gallery-axe: the calendar's ${view} view did not draw (${drawn} of ${views})`); failed++; }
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
    ['tabs', 'analytics', 1440, 'app=grid'], ['rail', 'intake', 375, 'app=grid'],
    // the shell's overlays (the openOverlay client function): a drawer on the desktop, a modal on the phone
    ['rail', 'analytics', 1440, 'overlay=drawer'], ['topbar', 'intake', 375, 'overlay=modal'],
    // look-and-feel version 2: a shell's nav drawing the look's brand (its mark, title and header colours) with the look's
    // breakpoints, and the portal (its hero, pages, footer and brand) at a phone's width (a bottom bar) and a desktop's
    ['topbar', 'intake', 1440, 'brand=1'], ['rail', 'intake', 375, 'brand=1'], ['tabs', 'intake', 1280, 'brand=1'],
    ['portal', 'intake', 375, 'portal=1'], ['portal', 'intake', 1280, 'portal=1'], ['portal', 'caseList', 375, 'portal=1']];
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
      if (extra === 'portal=1') {
        // The same URL at a new width is a fragment navigation, so the page is not reloaded: the portal is the one drawn at
        // the last width, and it re-measures in the page's next rendering update (the resize steps, its ResizeObserver).
        // On a busy machine that update can come after the read (the 0.8.0 gate, 2026-12-24: nav "bottom" at 1280 px), so
        // wait for the portal's settled signal: its data-width agrees with the width of its own box.
        for (let i = 0; i < 25; i++) { if (await evaluate(`(() => { const h = document.querySelector('.as-portal-host'), p = h?.querySelector('.as-portal');
          return !!(p && h.offsetWidth > 0 && p.dataset.width === (h.offsetWidth < 768 ? 'mobile' : 'desktop')); })()`)) break; await new Promise(r => setTimeout(r, 200)); }
        const drawn = await evaluate(`(() => { const p = document.querySelector('.as-portal'); const m = document.querySelector('.as-portal-head img.as-brand-mark');
          return p ? { nav: p.dataset.nav, hero: !!p.querySelector('.as-portal-hero .bma-surface'), foot: !!p.querySelector('.as-portal-foot .bma-surface'), mark: !!(m && m.complete && m.naturalWidth) } : null; })()`);
        if (!drawn || !drawn.hero || !drawn.foot || !drawn.mark || drawn.nav !== (width < 768 ? 'bottom' : 'top')) errors.push(`layouts portal ${page} ${width}: the portal did not draw whole: ${JSON.stringify(drawn)}`);
      }
      if (extra === 'brand=1' && !(await evaluate(`Boolean(document.querySelector('.as-brand-bar'))`))) errors.push(`layouts ${nav} ${page}: the brand bar did not show`);
      if (extra === 'app=grid' && !(await evaluate(`Boolean(document.querySelector('[data-app-layout]:not([hidden]) .as-grid'))`))) errors.push(`layouts ${nav} ${page}: the app grid did not show`);
      // the Export menus (the case list's, the chart's): opened, and the run fails when none showed
      if (page === 'cases' || page === 'analytics') {
        await evaluate(`[...document.querySelectorAll('.as-page:not([hidden]) .as-export > button[aria-expanded="false"]')].forEach(b => b.click())`);
        await new Promise(r => setTimeout(r, 200));
        if (!(await evaluate(`document.querySelectorAll('.as-page:not([hidden]) .as-export-menu:not([hidden])').length`))) errors.push(`layouts ${nav} ${page}: no Export menu opened, so it goes unchecked`);
      }
      if (extra?.startsWith('overlay=')) {
        const as = extra.slice('overlay='.length);
        for (let i = 0; i < 25; i++) { if (await evaluate(`Boolean(document.querySelector('.as-overlay-${as}:not([hidden]) .bma-surface'))`)) break; await new Promise(r => setTimeout(r, 200)); }
        if (!(await evaluate(`Boolean(document.querySelector('.as-overlay-${as}:not([hidden]) .bma-surface'))`))) errors.push(`layouts ${nav} ${page}: the overlay ${as} did not show`);
      }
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
