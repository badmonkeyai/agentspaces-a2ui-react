// The composable shell on a phone and on a desktop, in headless Chrome over dist/layouts.html (the shell over golden
// surfaces): at 375x812 and 1440x900, with every navigation kind, nothing scrolls sideways; a rail is a bottom bar on
// the phone; the navigation's targets and a drawer's close are at least 44 by 44 px, and on the phone so are the
// buttons, the filter chips and a row's open link (.bma-btn, .as-chip, .as-row-open); the grid is one column on the
// phone and twelve on the desktop; the master-detail is a drawer on the phone and side by side on the desktop.
// Without Chrome the test says so and skips, as the other browser tests do.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { extname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromeSkip } from '../tools/chrome.mjs';

// without Chrome: skipped with a NOT CHECKED reason, and a failing test where the run requires Chrome (tools/chrome.mjs)
const { chrome: CHROME, skip, required: chromeMissing } = chromeSkip('responsive-mobile');
if (chromeMissing) test('Chrome is here, since this run requires it (REQUIRE_CHROME or CI)', () => assert.fail('no Chrome at ' + CHROME + '; set CHROME=<path to Chrome>'));
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.mjs': 'text/javascript' };

async function browser() {
  const server = createServer((req, res) => {
    const name = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '') || 'layouts.html';
    const path = join(dist, name);
    if (name.includes('..') || !existsSync(path)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }); res.end(readFileSync(path));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const debug = 9400 + Math.floor(Math.random() * 250);
  const profile = mkdtempSync(join(tmpdir(), 'as-responsive-'));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--window-size=1440,900', '--remote-debugging-port=' + debug, '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
  let targets;
  for (let i = 0; ; i++) { try { targets = await (await fetch(`http://127.0.0.1:${debug}/json`)).json(); break; } catch (e) { if (i >= 75) throw e; await new Promise(r => setTimeout(r, 200)); } }
  const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => (ws.onopen = r));
  let id = 0; const pending = new Map(); const thrown = [];
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') thrown.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  };
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
  await send('Runtime.enable'); await send('Page.enable');
  const open = async (query, width, height) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/layouts.html?${query}` });
    for (let i = 0; i < 60; i++) { if (await ev(`!!document.querySelector('.as-shell, .as-portal') && document.querySelectorAll('.bma-surface').length >= 3`)) break; await new Promise(r => setTimeout(r, 150)); }
    await new Promise(r => setTimeout(r, 400));
  };
  const close = async () => { ws.close(); server.close(); await new Promise(r => { chrome.once('exit', r); chrome.kill(); }); rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); };
  return { ev, open, close, thrown };
}

/** What the page measures: sideways overflow, the navigation's box and its targets, the grid's columns, the master-detail. */
const MEASURE = `(() => {
  const r = el => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
  const nav = document.querySelector('.as-shell-nav');
  const visible = el => el.offsetParent !== null || el.getClientRects().length > 0;
  const targets = [...document.querySelectorAll('.as-nav-item, .as-tab, .as-md-close, .as-overlay-close')].filter(visible).map(r);
  const areas = [...document.querySelectorAll('.as-page:not([hidden]) .as-grid-area')].map(r);
  const kind = el => (el.classList.contains('as-chip') ? 'as-chip' : el.classList.contains('as-row-open') ? 'as-row-open' : 'bma-btn');
  const small = [...document.querySelectorAll('.as-shell .bma-btn, .as-shell .as-chip, .as-shell .as-row-open')].filter(visible)
    .map(el => ({ ...r(el), kind: kind(el), text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24) }));
  const md = document.querySelector('.as-page:not([hidden]) .as-md');
  const sheet = md && md.querySelector('.as-md-sheet');
  return { innerWidth, scrollWidth: document.documentElement.scrollWidth, bodyScroll: document.body.scrollWidth,
    shell: r(document.querySelector('.as-shell')), nav: nav ? r(nav) : null, targets, areas, small,
    md: md ? { mode: md.dataset.mode, sheet: sheet && !sheet.hidden ? r(sheet) : null } : null };
})()`;

test('the shell fits a 375 px phone and a 1440 px desktop with every navigation kind', { skip, timeout: 240_000 }, async () => {
  const b = await browser();
  const seen = [];
  const measured = new Set();
  try {
    for (const [width, height] of [[375, 812], [1440, 900]]) {
      for (const nav of ['rail', 'bottom-bar', 'topbar', 'tabs']) {
        for (const page of ['intake', 'cases', 'analytics']) {
          const started = performance.now();
          await b.open(`nav=${nav}#page=${page}&selectedId=c-1`, width, height);
          const m = await b.ev(MEASURE);
          seen.push(performance.now() - started);
          const at = `${width}px, ${nav}, ${page}`;
          assert.ok(m.scrollWidth <= m.innerWidth && m.bodyScroll <= m.innerWidth, `${at}: nothing scrolls sideways (${m.scrollWidth} > ${m.innerWidth})`);
          assert.ok(m.shell.w <= width, `${at}: the shell fits`);
          for (const t of m.targets) assert.ok(t.w >= 44 && t.h >= 44, `${at}: a target of ${t.w}x${t.h} px is under 44x44`);
          if (width === 375) {
            for (const t of m.small) { measured.add(t.kind); assert.ok(t.w >= 44 && t.h >= 44, `${at}: the ${t.kind} "${t.text}" is ${t.w}x${t.h} px, under 44x44`); }
          }
          if (nav === 'rail' && width === 375) {
            assert.ok(m.nav.w >= width - 2 && m.nav.y + m.nav.h >= height - 2, `${at}: the rail is a bottom bar (${JSON.stringify(m.nav)})`);
          }
          if (nav === 'rail' && width === 1440) assert.ok(m.nav.h > m.nav.w, `${at}: a rail on the desktop`);
          if (page === 'analytics') {
            const lefts = new Set(m.areas.map(a => a.x));
            if (width === 375) assert.equal(lefts.size, 1, `${at}: one column`);
            else assert.ok(m.areas[0].y === m.areas[1].y && m.areas[0].w < m.areas[1].w, `${at}: a 4-column and an 8-column area side by side`);
          }
          if (page === 'cases') {
            assert.equal(m.md.mode, width === 375 ? 'drawer' : 'split', at);
            if (width === 375) assert.ok(m.md.sheet && m.md.sheet.w <= width, `${at}: the selection opens the drawer within the page`);
          }
        }
      }
    }
    assert.deepEqual([...measured].sort(), ['as-chip', 'as-row-open', 'bma-btn'], 'the phone\'s buttons, chips and row links were all measured');
    assert.deepEqual(b.thrown, [], 'the page threw nothing');
  } finally {
    await b.close();
  }
  // a measurement, not a deadline: the time to open and measure one page (goal 1.5 s; typical 0.6 to 1.2 s here)
  seen.sort((x, y) => x - y);
  console.log(`responsive-mobile: ${seen.length} pages, median ${Math.round(seen[Math.floor(seen.length / 2)])} ms, slowest ${Math.round(seen[seen.length - 1])} ms`);
});

/** The portal's measures: sideways overflow, its navigation's box and targets, its column, its brand's mark. */
const PORTAL = `(() => {
  const r = el => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
  const nav = document.querySelector('.as-portal-nav');
  const mark = document.querySelector('.as-portal-head img.as-brand-mark');
  return { innerWidth, innerHeight, scrollWidth: document.documentElement.scrollWidth, bodyScroll: document.body.scrollWidth, nav: r(nav), head: r(document.querySelector('.as-portal-head')),
    col: r(document.querySelector('.as-portal-col')), targets: [...document.querySelectorAll('.as-portal-link')].map(r), state: document.querySelector('.as-portal').dataset.nav,
    mark: mark ? { loaded: mark.complete && mark.naturalWidth > 0, h: Math.round(mark.getBoundingClientRect().height) } : null };
})()`;

test('the portal fits a 375 px phone with its navigation a bottom bar, and a 1280 px desktop with its column centred', { skip, timeout: 120_000 }, async () => {
  const b = await browser();
  try {
    for (const [width, height] of [[375, 812], [1280, 900]]) {
      await b.open('portal=1#page=intake', width, height);
      const m = await b.ev(PORTAL);
      const at = `portal, ${width}px`;
      assert.ok(m.scrollWidth <= m.innerWidth && m.bodyScroll <= m.innerWidth, `${at}: nothing scrolls sideways (${m.scrollWidth} > ${m.innerWidth})`);
      for (const t of m.targets) assert.ok(t.w >= 44 && t.h >= 44, `${at}: a target of ${t.w}x${t.h} px is under 44x44`);
      assert.ok(m.mark && m.mark.loaded && m.mark.h === 28, `${at}: the brand's mark drew as an image (${JSON.stringify(m.mark)})`);
      if (width === 375) {
        assert.equal(m.state, 'bottom', at);
        assert.ok(m.nav.y + m.nav.h >= height - 2 && m.nav.w >= width - 2, `${at}: the navigation is a bottom bar (${JSON.stringify(m.nav)})`);
      } else {
        assert.equal(m.state, 'top', at);
        assert.ok(m.nav.y < m.col.y && m.nav.y >= m.head.y + m.head.h - 1, `${at}: the navigation sits under the header (${JSON.stringify({ nav: m.nav, head: m.head })})`);
        assert.ok(m.col.w <= 880 && Math.abs(m.col.x - (width - m.col.w) / 2) <= 10, `${at}: the column is at most 880 px and centred (${JSON.stringify(m.col)})`);
      }
    }
    assert.deepEqual(b.thrown, [], 'the page threw nothing');
  } finally {
    await b.close();
  }
});
