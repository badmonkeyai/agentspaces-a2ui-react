#!/usr/bin/env node
/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The chat feel probe (the owner's direction of 2026-12-16: "a snappy feel ... no jerkiness to the screen, or delay
// between click and updating the message in the sent window"). It bundles a probe page from src/ with esbuild, serves it
// on a free port, and opens it in headless Chrome over the DevTools protocol. The page draws one Chat over a fake feed:
// a press of Send dispatches the page's write, and the feed carries the line back after 120 ms, the agent's progress
// (with one step) after 400 ms and its answer after 1 s, the answer growing in three writes of the same line as a streamed
// reply would. It runs the chat in each layout it appears in: a page with a chat (720 px wide), the conversation layout
// and the workspace layout (the window's full size). The probe measures, with real input (Input.dispatchMouseEvent and
// Input.dispatchKeyEvent):
//   send       the time from the press (the click's or the Enter key's event time) to the person's bubble in the log
//              (a MutationObserver), and to the next frame (requestAnimationFrame after it), five presses each way
//   shift      the layout shift (a PerformanceObserver of layout-shift entries, input or not) across the send, the
//              thinking indicator, the progress, the growing answer and its end, for a short thread and a full one
//   in place   the answer's top edge against the top edge of the thinking bubble it replaces, in the thread's own
//              coordinates (so the log following its end does not count): a row that appears above the answer in the
//              same moment moves it, and the browser counts no layout shift for that (the real-model rerun, 2026-12-16)
//   composer   how far the Send box moves on the screen across each exchange (the send, thinking, the answer, its end),
//              sampled every frame and at every change of the log
//   own send   scrolled up, the person's own line is in view once they send it
//   yank       a full thread scrolled up by the mouse wheel: whether a new answer moves the view (it must not), whether
//              a "New messages" button shows, and whether pressing it brings the view to the end, and how fast
// Each number is a measurement with its goal and limit (the owner's timing rule): send goal 16 ms, limit 50 ms; shift
// goal 0, limit 0.01 (a tenth of the "good" CLS); in place goal 0 px, limit 2 px; composer goal 0 px, limit 0 px (whole
// pixels); own send in view always; New messages to the end goal 100 ms, limit 1000 ms; yank none. A missed limit exits 1.
// It writes dist/chat-probe.json.
//   node tools/chat-probe.mjs [--headful] [--presses=5] [--layouts=page,conversation,workspace] [--verbose]
// Chrome takes a free debugging port (--remote-debugging-port=0, read back from its profile) and is stopped by its own
// process id, its profile removed, whatever happens.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PRESSES = Number(args.presses ?? 5);
const LAYOUTS = String(args.layouts ?? 'page,conversation,workspace').split(',').filter(Boolean);
export const GOALS = { sendMs: 16, sendLimitMs: 50, shift: 0, shiftLimit: 0.01, inPlacePx: 0, inPlaceLimitPx: 2, composerPx: 0, composerLimitPx: 0, pillMs: 100, pillLimitMs: 1000 };
if (!existsSync(CHROME)) { console.log('chat-probe: skipped (no Chrome at ' + CHROME + ')'); process.exit(0); }

const PAGE = `
import { createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as ui from './src/index';

const AGENT = 'helper';
const LAYOUT = new URLSearchParams(location.search).get('layout') || 'page';
let rows = [], progress = [], seq = 0, push = () => {};
const base = [
  { version: '1.0', createSurface: { surfaceId: 'probe', catalogId: 'agentspaces-widgets' } },
  { version: '1.0', updateComponents: { surfaceId: 'probe', components: [{ id: 'root', component: 'Chat', agent: AGENT, key: 'main', controls: ['copy', 'retry'] }] } },
];
const model = () => ({ version: '1.0', updateDataModel: { surfaceId: 'probe', path: '/', value: { conversations: rows, progress } } });
const at = () => new Date().toISOString();
const ANSWER = ['Here is what I found.', 'Here is what I found.\\n\\n- the first point, with a few words', 'Here is what I found.\\n\\n- the first point, with a few words\\n- the second point\\n\\nThat is all.'];
function feed(entry) {
  const id = 'm-' + (++seq);
  setTimeout(() => { rows = [...rows, { id, key: 'main', from: { kind: 'person', name: 'probe' }, text: entry.text, inReplyTo: entry.inReplyTo || '', at: at() }]; push(); }, 120);
  setTimeout(() => { progress = [{ id: 'progress-' + id, key: 'main', inReplyTo: id, agent: AGENT, state: 'working', steps: [{ label: 'asked the model', kind: 'tool', ref: '', at: at() }], at: at() }]; push(); }, 400);
  ANSWER.forEach((text, i) => setTimeout(() => {
    rows = [...rows.filter(r => r.id !== id + '-r'), { id: id + '-r', key: 'main', from: { kind: 'agent', name: AGENT }, text, format: 'text/markdown', inReplyTo: id, at: at() }];
    // the agent's progress ends with the answer's last part, its step kept (the chat keeps the steps it showed)
    if (i === ANSWER.length - 1) progress = [{ ...progress[0], state: 'completed', at: at() }];
    push();
  }, 1000 + i * 150));
}
const filler = id => h('div', { 'data-surface': id }, h('h3', null, id), h('p', null, 'The ' + id + ' area of the probe.'));
function Host() {
  const [env, setEnv] = useState(() => [...base, model()]);
  push = () => setEnv(e => [...e, model()]);
  const chat = h(ui.Surfaces, { envelopes: env, onAction: a => { if (a.name === 'write' && a.context && a.context.type === 'ChatMessage') feed(a.context.entry); } });
  if (LAYOUT === 'page') return chat;
  const render = id => id === 'chat' ? chat : filler(id);
  const layout = LAYOUT === 'workspace'
    ? { kind: 'workspace', menu: { page: 'menu', size: 240 }, chat: { page: 'chat' }, details: { size: 360, areas: [{ page: 'details', label: 'Details' }] } }
    : { kind: 'conversation', chat: 'chat', size: 0.5, areas: [{ page: 'details', label: 'Details' }] };
  return h(ui.Pages, { surfaces: LAYOUT === 'workspace' ? ['menu', 'chat', 'details'] : ['chat', 'details'], render, layout, title: 'Chat probe', lede: 'The ' + LAYOUT + ' layout.' });
}
document.body.className = 'layout-' + LAYOUT;
createRoot(document.getElementById('probe')).render(h(Host));

const shifts = [];
const log = () => document.querySelector('[role="log"]');
const form = () => document.querySelector('form.send');
// the box that scrolls the thread: the log where it scrolls itself, else the first ancestor that scrolls, else the page
const scroller = () => { for (let e = log(); e; e = e.parentElement) { const y = getComputedStyle(e).overflowY; if (y === 'auto' || y === 'scroll') return e; } return document.scrollingElement; };
const visibleBottom = s => s === document.scrollingElement ? innerHeight : s.getBoundingClientRect().bottom;
const visibleTop = s => s === document.scrollingElement ? 0 : s.getBoundingClientRect().top;
const atEnd = () => { const s = scroller(); return s === log() ? s.scrollHeight - s.scrollTop - s.clientHeight < 4 : form().getBoundingClientRect().bottom <= visibleBottom(s) + 4; };
// a line's top edge in the thread's own coordinates: where it sits in the log's content, whatever the log or page scrolled
const contentTop = el => el.getBoundingClientRect().top - log().getBoundingClientRect().top + log().scrollTop;
// each shift with its sources, and whether every source is in the thread (the log): the Send box moving down under a
// log that grows (before the log reaches its height) is a shift outside the thread
new PerformanceObserver(list => { for (const e of list.getEntries()) shifts.push({ value: e.value, recent: e.hadRecentInput, at: e.startTime - ((window.__t || {}).press || 0),
  inThread: (e.sources || []).every(s => s.node && log() && log().contains(s.node)),
  sources: (e.sources || []).map(s => ((s.node && s.node.className) || String(s.node && s.node.nodeName)) + ' ' + Math.round(s.previousRect.y) + '>' + Math.round(s.currentRect.y) + ' h' + Math.round(s.previousRect.height) + '>' + Math.round(s.currentRect.height)) }); }).observe({ type: 'layout-shift', buffered: true });
// what one exchange does to the screen: the Send box's top edge on the screen (every frame and every change of the log),
// the thinking bubble's top edge while it shows, and the answer's top edge the first time it shows
let watch = null;
function sample() {
  const w = watch; if (!w) return;
  const y = form().getBoundingClientRect().top; w.formMin = Math.min(w.formMin, y); w.formMax = Math.max(w.formMax, y);
  const waiting = log().querySelector('.as-chat-awaiting');
  if (waiting) { w.awaitTop = contentTop(waiting); w.awaitSeen = true; }
  if (w.answerTop === undefined) {
    const agents = [...log().querySelectorAll('.line.agent:not(.as-chat-awaiting)')];
    if (agents.length > w.agents) { w.answerTop = contentTop(agents[w.agents]); w.awaitAtAnswer = w.awaitTop; w.waitingGone = !waiting; }
  }
}
function frames() { if (!watch) return; sample(); requestAnimationFrame(frames); }
window.asChat = {
  ready: () => !!document.querySelector('form.send input'),
  fill(n) {
    for (let i = 0; i < n; i++) {
      const id = 'old-' + i, t = new Date(Date.now() - (n - i) * 60000).toISOString();
      rows.push({ id, key: 'main', from: { kind: 'person', name: 'probe' }, text: 'Earlier question ' + i, inReplyTo: '', at: t });
      rows.push({ id: id + '-r', key: 'main', from: { kind: 'agent', name: AGENT }, text: 'An earlier answer, number ' + i + ', long enough to wrap onto a second line in a bubble of this width.', inReplyTo: id, at: t });
    }
    push();
    return rows.length;
  },
  /** Arms the timing of the next press: the press's own event time, the bubble in the log, the frame after it; and the watch of the exchange. */
  arm() {
    const t = window.__t = {};
    const before = log().querySelectorAll('.line.person').length;
    const mark = e => { if (t.press === undefined && (e.type === 'click' || e.key === 'Enter')) t.press = e.timeStamp; };
    document.addEventListener('click', mark, { capture: true, once: true });
    document.addEventListener('keydown', mark, { capture: true, once: true });
    const mo = new MutationObserver(() => {
      if (t.dom !== undefined || log().querySelectorAll('.line.person').length <= before) return;
      t.dom = performance.now(); mo.disconnect();
      requestAnimationFrame(() => { t.frame = performance.now(); });
    });
    mo.observe(log(), { childList: true, subtree: true });
    shifts.length = 0;
    watch = { formMin: Infinity, formMax: -Infinity, agents: log().querySelectorAll('.line.agent:not(.as-chat-awaiting)').length, awaitSeen: false };
    watch.mo = new MutationObserver(sample); watch.mo.observe(log(), { childList: true, subtree: true, characterData: true, attributes: true });
    sample(); requestAnimationFrame(frames);
    return before;
  },
  /** Ends the watch of the exchange: how far the Send box moved, and the answer's top edge against the thinking bubble's. */
  watched() {
    const w = watch; if (!w) return null; sample(); w.mo.disconnect(); watch = null;
    return { composerMove: w.formMax - w.formMin, composerTops: [Math.round(w.formMin), Math.round(w.formMax)], awaitSeen: w.awaitSeen, awaitTop: w.awaitAtAnswer, answerTop: w.answerTop, waitingGone: w.waitingGone,
      inPlaceMove: w.answerTop === undefined || w.awaitAtAnswer === undefined ? null : w.answerTop - w.awaitAtAnswer };
  },
  timing: () => window.__t,
  shifts: () => shifts.slice(),
  input: () => { const i = document.querySelector('form.send input'); const r = i.getBoundingClientRect(); return { x: r.left + 10, y: r.top + r.height / 2, focused: document.activeElement === i, value: i.value }; },
  send: () => { const b = document.querySelector('form.send button[type="submit"]'); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, disabled: b.disabled }; },
  logBox: () => { const s = scroller(); const r = (s === document.scrollingElement ? log() : s).getBoundingClientRect(); const lr = log().getBoundingClientRect();
    return { x: lr.left + lr.width / 2, y: Math.max(r.top, 0) + Math.min(r.height, innerHeight) / 2 }; },
  scroll: () => { const s = scroller(); return { top: Math.round(s.scrollTop), height: s.scrollHeight, client: s.clientHeight, atEnd: atEnd(), scroller: s === log() ? 'the log' : s === document.scrollingElement ? 'the page' : String(s.className).split(' ')[0] }; },
  /** Whether the person's newest line (sent or carried back) shows inside what the thread's scroller shows. */
  ownInView(text) {
    const s = scroller(); const top = Math.max(visibleTop(s), 0), bottom = Math.min(visibleBottom(s), innerHeight);
    const line = [...log().querySelectorAll('.line.person')].reverse().find(l => l.textContent.includes(text)); if (!line) return { found: false };
    const r = line.getBoundingClientRect(); return { found: true, inView: r.top >= top - 1 && r.bottom <= bottom + 1, top: Math.round(r.top), bottom: Math.round(r.bottom), shows: [Math.round(top), Math.round(bottom)], atEnd: atEnd() };
  },
  /** Waits for the thread to reach its end after a press, counting the milliseconds (a frame at a time, up to 3 s). */
  async timeToEnd() { const t0 = performance.now(); while (performance.now() - t0 < 3000) { if (atEnd()) return performance.now() - t0; await new Promise(r => requestAnimationFrame(r)); } return null; },
  pill: () => { const b = document.querySelector('.as-chat-new button'); if (!b) return null; const r = b.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
    return { x, y, text: b.textContent, onTop: document.elementFromPoint(x, y) === b || b.contains(document.elementFromPoint(x, y)) }; },
  idle: () => !document.querySelector('.as-chat-outgoing') && !document.querySelector('.as-state-working, .as-state-thinking'),
  reply(text) { const id = 'late-' + (++seq); rows = [...rows, { id, key: 'main', from: { kind: 'agent', name: AGENT }, text, inReplyTo: '', at: new Date().toISOString() }]; push(); return id; },
};
document.body.dataset.ready = 'yes';
`;
const HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>chat probe</title><link rel="stylesheet" href="a2ui-react.css">
<style>html,body{margin:0;font:14px system-ui} body.layout-page #probe{width:720px;margin:24px auto} body:not(.layout-page) #probe{height:100vh;display:flex;flex-direction:column}</style></head>
<body><div id="probe"></div><script type="module" src="probe.js"></script></body></html>`;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

const dir = '/tmp/as_chat_probe_' + process.pid;
const profile = dir + '-profile';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const result = { when: new Date().toISOString(), goals: GOALS, layouts: {} };
let failed = 0, server, chrome;
const stats = xs => { const s = xs.filter(x => typeof x === 'number').sort((a, b) => a - b); return { n: s.length, min: s[0], median: s[Math.floor(s.length / 2)], max: s.at(-1) }; };
const ms = n => n === undefined || n === null ? 'n/a' : n.toFixed(1) + ' ms';
const px = n => n === undefined || n === null ? 'n/a' : Math.round(n) + ' px';
try {
  mkdirSync(dir, { recursive: true });
  await build({ stdin: { contents: PAGE, resolveDir: ROOT, loader: 'js', sourcefile: 'chat-probe-page.js' }, bundle: true, format: 'esm', target: 'es2022', platform: 'browser',
    jsx: 'automatic', minify: true, outfile: join(dir, 'probe.js'), define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'warning' });
  copyFileSync(join(ROOT, 'src/a2ui-react.css'), join(dir, 'a2ui-react.css'));
  writeFileSync(join(dir, 'index.html'), HTML);
  server = createServer((req, res) => {
    const path = join(dir, decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '') || 'index.html');
    if (!existsSync(path)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }); res.end(readFileSync(path));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const mode = args.headful ? ['--window-position=-1600,0'] : ['--headless=new'];
  chrome = spawn(CHROME, [...mode, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--window-size=1280,900', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
  let debug;
  for (let i = 0; i < 100 && !debug; i++) { await sleep(100); try { debug = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim(); } catch { /* not yet */ } }
  if (!debug) throw new Error('Chrome did not open its debugging port');
  let targets;
  for (let attempt = 0; ; attempt++) { try { targets = await (await fetch(`http://127.0.0.1:${debug}/json`)).json(); if (targets.some(t => t.type === 'page')) break; } catch (e) { if (attempt >= 75) throw e; } await sleep(200); }
  const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => (ws.onopen = r));
  let id = 0; const pending = {}; const errors = [];
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending[m.id]) { pending[m.id](m); delete pending[m.id]; }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pending[i] = res; ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async expression => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text); return r.result?.result?.value; };
  const until = async (expression, wait, what) => { const end = Date.now() + wait; while (Date.now() < end) { if (await evaluate(expression)) return; await sleep(50); } throw new Error('timed out waiting for ' + what); };
  const click = async ({ x, y }) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); };
  const type = async text => { await click(await evaluate('asChat.input()')); await send('Input.insertText', { text }); };
  const enter = async () => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined }); };
  const wheelUp = async () => { const box = await evaluate('asChat.logBox()'); for (let i = 0; i < 6; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: box.x, y: box.y, deltaX: 0, deltaY: -600 }); await sleep(60); } await sleep(500); };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

  for (const layout of LAYOUTS) {
    const L = result.layouts[layout] = { send: {}, shift: {}, inPlace: {}, composer: {}, ownSend: {}, yank: {} };
    errors.length = 0;
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?layout=${layout}` });
    await until('document.body && document.body.dataset.ready === "yes" && asChat.ready()', 15000, 'the probe page');
    const presses = layout === 'page' ? PRESSES * 2 : Math.max(4, PRESSES);
    // ---- send: the press to the bubble, by click and by Enter, on a short thread; the shift, the answer's place and the
    // Send box across each whole exchange
    const sends = { click: [], enter: [], clickFrame: [], enterFrame: [] }; const shortShift = []; const shortThread = []; const inputs = []; const exchanges = [];
    for (let i = 0; i < presses; i++) {
      const how = i % 2 ? 'enter' : 'click';
      await type('Question ' + i + ' about the order');
      await evaluate('asChat.arm()');
      if (how === 'click') await click(await evaluate('asChat.send()')); else await enter();
      await until('asChat.timing().frame !== undefined', 3000, 'the bubble');
      const t = await evaluate('asChat.timing()');
      const after = await evaluate('asChat.input()');
      inputs.push({ how, focused: after.focused, cleared: after.value === '', sendDisabledWhileEmpty: (await evaluate('asChat.send()')).disabled });
      sends[how].push(t.dom - t.press); sends[how + 'Frame'].push(t.frame - t.press);
      await until('asChat.idle()', 5000, 'the answer');
      await sleep(300);
      exchanges.push({ thread: 'short', ...(await evaluate('asChat.watched()')) });
      const got = await evaluate('asChat.shifts()');
      shortShift.push(got.reduce((a, s) => a + s.value, 0));
      shortThread.push(got.filter(s => s.inThread).reduce((a, s) => a + s.value, 0));
      if (got.length) (L.shift.sources ??= []).push(...got.map(g => ({ value: +g.value.toFixed(4), ms: Math.round(g.at), inThread: g.inThread, recentInput: g.recent, sources: g.sources })));
    }
    L.send = { click: stats(sends.click), enter: stats(sends.enter), clickToFrame: stats(sends.clickFrame), enterToFrame: stats(sends.enterFrame), input: inputs };
    L.shift.short = { perExchange: stats(shortShift), inThreadPerExchange: stats(shortThread) };
    if (args.verbose && L.shift.sources) console.log(layout + ' shift sources: ' + JSON.stringify(L.shift.sources, null, 1));

    // ---- the full thread: the exchange's shift while the log scrolls, then own send, then the yank test
    await evaluate('asChat.fill(30)');
    await sleep(600);
    const fullShift = [];
    for (let i = 0; i < 3; i++) {
      await type('Another question ' + i);
      await evaluate('asChat.arm()');
      await enter();
      await until('asChat.idle()', 5000, 'the answer');
      await sleep(900);
      exchanges.push({ thread: 'full', ...(await evaluate('asChat.watched()')) });
      const end = await evaluate('asChat.scroll()');
      const got = await evaluate('asChat.shifts()');
      if (args.verbose && got.length) console.log(layout + ' full-thread shift sources: ' + JSON.stringify(got));
      fullShift.push({ value: got.reduce((a, s) => a + s.value, 0), inThread: got.filter(s => s.inThread).reduce((a, s) => a + s.value, 0), followed: end.atEnd });
    }
    L.shift.full = { perExchange: stats(fullShift.map(s => s.value)), inThreadPerExchange: stats(fullShift.map(s => s.inThread)), followedToTheEnd: fullShift.every(s => s.followed) };
    const moves = exchanges.map(x => x.inPlaceMove).filter(x => typeof x === 'number').map(Math.abs);
    L.inPlace = { perExchange: stats(moves), measured: moves.length, of: exchanges.length, worst: exchanges.filter(x => typeof x.inPlaceMove === 'number').sort((a, b) => Math.abs(b.inPlaceMove) - Math.abs(a.inPlaceMove))[0] };
    if (args.verbose) console.log(layout + ' exchanges: ' + JSON.stringify(exchanges));
    L.composer = { short: stats(exchanges.filter(x => x.thread === 'short').map(x => x.composerMove)), full: stats(exchanges.filter(x => x.thread === 'full').map(x => x.composerMove)) };

    // own send: scrolled up, the person's own line comes into view as they send it, then they follow the reply at the end
    await wheelUp();
    const upBefore = await evaluate('asChat.scroll()');
    await type('My own line while scrolled up');
    await evaluate('asChat.arm()');
    await enter();
    const reach = await evaluate('asChat.timeToEnd()');
    const own = await evaluate('asChat.ownInView("My own line while scrolled up")');
    await until('asChat.idle()', 5000, 'the answer');
    await sleep(900);
    await evaluate('asChat.watched()');
    const ownAfter = await evaluate('asChat.scroll()');
    L.ownSend = { scrolledUpTo: upBefore.top, wasAtEnd: upBefore.atEnd, inView: own.inView === true, reachedEndMs: reach === null ? null : Math.round(reach), followedTheReply: ownAfter.atEnd, saw: own };

    // yank: scrolled up, a new line does not move the view; New messages shows; pressing it reaches the end (three presses)
    const pillMs = []; let yank = null;
    for (let i = 0; i < 3; i++) {
      await wheelUp();
      const up = await evaluate('asChat.scroll()');
      await evaluate('asChat.reply("A late answer arrives while you read, number ' + i + '.")');
      await sleep(900);
      const later = await evaluate('asChat.scroll()');
      const pill = await evaluate('asChat.pill()');
      const y = { scroller: up.scroller, scrolledUpTo: up.top, afterNewLine: later.top, moved: Math.abs(later.top - up.top) > 2, pill: pill ? pill.text : null };
      if (pill) {
        y.pillOnTop = pill.onTop;
        const timing = evaluate('asChat.timeToEnd()');
        await click(pill);
        const t = await timing;
        pillMs.push(t === null ? null : t);
        await sleep(300);
        y.pillBringsTheEnd = (await evaluate('asChat.scroll()')).atEnd; y.pillGoneAfter = !(await evaluate('asChat.pill()'));
      }
      if (!yank || y.moved || !y.pill || !y.pillBringsTheEnd) yank = y;
    }
    L.yank = { ...yank, pressToEndMs: pillMs.map(x => x === null ? null : Math.round(x)) };
    L.errors = errors.slice();

    // ---- the verdicts
    const s = L.send;
    console.log(`[${layout}] send: click to bubble median ${ms(s.click.median)} (min ${ms(s.click.min)}, max ${ms(s.click.max)}), to next frame median ${ms(s.clickToFrame.median)}`);
    console.log(`[${layout}] send: Enter to bubble median ${ms(s.enter.median)} (min ${ms(s.enter.min)}, max ${ms(s.enter.max)}), to next frame median ${ms(s.enterToFrame.median)}`);
    console.log(`[${layout}] send: goal ${GOALS.sendMs} ms, limit ${GOALS.sendLimitMs} ms; input kept focus ${inputs.filter(x => x.focused).length}/${inputs.length}, cleared ${inputs.filter(x => x.cleared).length}/${inputs.length}, Send disabled while empty ${inputs.filter(x => x.sendDisabledWhileEmpty).length}/${inputs.length}`);
    const sh = L.shift;
    console.log(`[${layout}] shift in the thread: short thread per exchange median ${sh.short.inThreadPerExchange.median.toFixed(4)}, max ${sh.short.inThreadPerExchange.max.toFixed(4)}; full thread median ${sh.full.inThreadPerExchange.median.toFixed(4)}, max ${sh.full.inThreadPerExchange.max.toFixed(4)} (goal ${GOALS.shift}, limit ${GOALS.shiftLimit})`);
    console.log(`[${layout}] shift on the page: short thread max ${sh.short.perExchange.max.toFixed(4)}, full thread max ${sh.full.perExchange.max.toFixed(4)} (reported); followed to the end: ${sh.full.followedToTheEnd}`);
    console.log(`[${layout}] in place: the answer's top edge against thinking's, median ${px(L.inPlace.perExchange.median)}, max ${px(L.inPlace.perExchange.max)} over ${L.inPlace.measured} of ${L.inPlace.of} exchanges (goal ${GOALS.inPlacePx} px, limit ${GOALS.inPlaceLimitPx} px)`);
    console.log(`[${layout}] composer: the Send box moved per exchange, short thread median ${px(L.composer.short.median)}, max ${px(L.composer.short.max)}; full thread max ${px(L.composer.full.max)} (goal ${GOALS.composerPx} px, limit ${GOALS.composerLimitPx} px)`);
    console.log(`[${layout}] own send: scrolled up to ${L.ownSend.scrolledUpTo}, the own line in view ${L.ownSend.inView}, the end reached in ${L.ownSend.reachedEndMs === null ? 'never (3 s)' : L.ownSend.reachedEndMs + ' ms'}, followed the reply ${L.ownSend.followedTheReply}`);
    console.log(`[${layout}] yank (${yank.scroller}): scrolled up to ${yank.scrolledUpTo}, after a new line ${yank.afterNewLine} (${yank.moved ? 'MOVED' : 'stayed'}); New messages: ${yank.pill ? 'shown' : 'none'}${yank.pill ? `; pressing it reaches the end: ${yank.pillBringsTheEnd} in ${L.yank.pressToEndMs.map(x => x === null ? 'never' : x + ' ms').join(', ')} (goal ${GOALS.pillMs} ms, limit ${GOALS.pillLimitMs} ms), then it goes: ${yank.pillGoneAfter}` : ''}`);
    if (errors.length) console.log(`[${layout}] page errors: ` + errors.join(' | '));
    const miss = what => { failed++; console.log(`[${layout}] MISSED: ${what}`); };
    if (Math.max(s.click.max, s.enter.max) > GOALS.sendLimitMs) miss('send limit');
    if (Math.max(sh.short.inThreadPerExchange.max, sh.full.inThreadPerExchange.max) > GOALS.shiftLimit) miss('shift in the thread');
    if (!L.inPlace.measured || L.inPlace.perExchange.max > GOALS.inPlaceLimitPx) miss('the answer in thinking\'s place');
    if (Math.round(Math.max(L.composer.short.max, L.composer.full.max)) > GOALS.composerLimitPx) miss('the Send box stays put');
    if (!L.ownSend.inView) miss('own send in view');
    if (!L.ownSend.followedTheReply) miss('own send: follows the reply at the end');
    if (yank.moved || !yank.pill) miss('no yank, New messages shown');
    if (yank.pill && (!yank.pillBringsTheEnd || pillMs.some(x => x === null || x > GOALS.pillLimitMs))) miss('New messages reaches the end in time');
    if (!L.shift.full.followedToTheEnd) miss('follows at the end');
    if (inputs.some(x => !x.focused || !x.cleared)) miss('focus and the cleared box');
    if (errors.length) miss('page errors');
  }
  writeFileSync(join(ROOT, 'dist/chat-probe.json'), JSON.stringify(result, null, 2));
} catch (e) {
  console.log('chat-probe: ' + (e && e.stack || e));
  failed++;
} finally {
  if (server) server.close();
  if (chrome) await new Promise(r => { if (chrome.exitCode !== null) r(); else { chrome.once('exit', r); chrome.kill(); } });
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `chat-probe: ${failed} target(s) missed` : 'chat-probe: every target met');
process.exit(failed ? 1 : 0);
