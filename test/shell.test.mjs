// The composable shell: a navigation of four kinds around pages, each page whole or through its own grid or
// master-detail, overlays the client functions open, and the page values a design names mirrored in the URL fragment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, key, click, React, ui } from './setup.mjs';

const render = id => React.createElement('p', { 'data-surface': id }, 'surface ' + id);
const flush = () => React.act(async () => { await new Promise(r => setTimeout(r, 0)); });
const nav = kind => ({ kind, pages: [{ page: 'intake', title: 'Intake', icon: 'list' }, { page: 'cases', title: 'Cases' }, { page: 'analytics', title: 'Analytics' }] });
const pageLayouts = {
  cases: { kind: 'master-detail', master: 'caseList', detail: 'caseDossier', mode: 'split', emptyDetail: 'Select a record to inspect or edit.' },
  analytics: { kind: 'grid', columns: 12, gap: 'lg', areas: [{ surface: 'kpis', colSpan: 12 }, { surface: 'byPeril', colSpan: 6, mdSpan: 6 }, { surface: 'byRegion', colSpan: 6, rowSpan: 2 }] },
};
const surfaces = ['intake', 'cases', 'analytics', 'caseList', 'caseDossier', 'kpis', 'byPeril', 'byRegion', 'editor'];

test('each of the four navigation kinds wraps the pages, and each page draws through its own layout', async () => {
  for (const kind of ['tabs', 'rail', 'topbar', 'bottom-bar']) {
    history.replaceState(null, '', '#page=analytics');
    ui.resetPageState();
    const { container, unmount } = await mount(React.createElement(ui.Pages, { surfaces, render, shell: { nav: nav(kind) }, pageLayouts }));
    const shell = container.querySelector('.as-shell');
    assert.ok(shell.classList.contains('as-shell-' + kind), kind);
    assert.ok(container.querySelector('.as-shell-host'), 'the host is the query container');
    const current = container.querySelector('.as-page:not([hidden])');
    assert.equal(current.dataset.page, 'analytics', kind + ': the fragment chose the page');
    const grid = current.querySelector('.as-grid');
    assert.ok(grid.classList.contains('as-grid-gap-lg'));
    const areas = [...grid.querySelectorAll('.as-grid-area')];
    assert.deepEqual(areas.map(a => a.dataset.page), ['kpis', 'byPeril', 'byRegion']);
    assert.equal(areas[1].style.getPropertyValue('--as-span'), '6');
    assert.equal(areas[2].style.getPropertyValue('--as-row-span'), '2');
    assert.equal(areas[2].style.getPropertyValue('--as-md-span'), '3', 'half the wide span by default');
    assert.equal(container.querySelectorAll('[data-surface="caseList"]').length, 1, 'a composed page draws once, in its layout');
    assert.equal(container.querySelector('[data-surface="editor"]'), null, 'a page nothing names waits until a function opens it');
    if (kind === 'tabs') assert.equal(container.querySelectorAll('[role="tab"]').length, 3);
    else assert.equal(container.querySelector('nav [aria-current="page"]').textContent, 'Analytics');
    assert.ok(container.querySelector('.as-nav-' + kind) || kind === 'tabs');
    await unmount();
  }
});

test('the navigation moves by the arrow keys; a shell with URL state adds a history entry per page', async () => {
  history.replaceState(null, '', '#');
  const before = history.length;
  const { container, unmount } = await mount(React.createElement(ui.Pages, { surfaces, render, shell: { nav: nav('topbar'), urlState: { keys: ['selectedId'] } }, pageLayouts }));
  const links = () => [...container.querySelectorAll('nav a')];
  assert.equal(links()[0].getAttribute('aria-current'), 'page');
  await key(links()[0], 'ArrowRight');
  assert.equal(ui.readFragment().get('page'), 'cases');
  assert.equal(document.activeElement, links()[1], 'the focus follows');
  assert.ok(history.length > before, 'pushState: Back returns to the page before');
  await key(links()[1], 'End');
  assert.equal(ui.readFragment().get('page'), 'analytics');
  await unmount();
});

test('a master-detail in split mode says its empty words until a selection, then shows the detail', async () => {
  history.replaceState(null, '', '#page=cases');
  ui.resetPageState();
  const { container, unmount } = await mount(React.createElement(ui.Pages, { surfaces, render, shell: { nav: nav('rail') }, pageLayouts }));
  const md = container.querySelector('.as-md');
  assert.equal(md.dataset.mode, 'split');
  assert.match(md.querySelector('.as-md-detail').textContent, /Select a record to inspect or edit\./);
  assert.equal(md.querySelector('[data-surface="caseDossier"]').closest('[hidden]') !== null, true, 'the detail stays mounted, hidden');
  await React.act(async () => { ui.pageSet('/_page/selectedId', 'c-42'); });
  assert.doesNotMatch(md.querySelector('.as-md-detail').textContent, /Select a record/);
  assert.equal(md.querySelector('[data-surface="caseDossier"]').closest('[hidden]'), null);
  await unmount();
});

test('a master-detail drawer takes the focus as it opens, keeps it, closes on Escape, clears the selection and gives it back', async () => {
  ui.resetPageState();
  const layout = { kind: 'master-detail', master: 'caseList', detail: 'caseDossier', mode: 'drawer', selectionPath: '/_page/caseId', detailLabel: 'Case' };
  const rowButton = id => React.createElement('button', { type: 'button', 'data-surface': id }, 'row');
  const { container, unmount } = await mount(React.createElement(ui.Pages, { surfaces: ['caseList', 'caseDossier'], render: rowButton, layout }));
  const sheet = container.querySelector('.as-md-sheet');
  assert.equal(sheet.getAttribute('role'), 'dialog');
  assert.equal(sheet.hidden, true);
  const row = container.querySelector('.as-md-master button');
  row.focus();
  await React.act(async () => { ui.pageSet('/_page/caseId', 'c-7'); });
  assert.equal(sheet.hidden, false);
  assert.equal(sheet.getAttribute('aria-label'), 'Case');
  assert.equal(document.activeElement, sheet.querySelector('.as-md-close'), 'the close button takes the focus');
  assert.ok(container.querySelector('.as-md-master').hasAttribute('inert'), 'the master is inert behind the drawer');
  await key(sheet.querySelector('.as-md-close'), 'Escape');
  assert.equal(sheet.hidden, true);
  assert.equal(ui.pageGet('/_page/caseId'), undefined, 'closing clears the selection');
  assert.equal(document.activeElement, row, 'the focus goes back to the row');
  await unmount();
});

test('auto mode is split from 960 px of its own width and a drawer below; the size and the path have safe defaults', async () => {
  assert.equal(ui.MASTER_DETAIL_SPLIT_PX, 960);
  assert.equal(ui.masterSizeOf('320px'), '320px');
  assert.equal(ui.masterSizeOf('calc(1px)'), '38%');
  assert.equal(ui.masterSizeOf(0.25), '25%');
  assert.equal(ui.selectionPathOf({ selectionPath: '/rows/0' }), '/_page/selectedId', 'only a page value selects');
  assert.equal(ui.selectionPathOf({ selectionPath: '/_page/caseId' }), '/_page/caseId');
  const wide = window.innerWidth;
  try {
    Object.defineProperty(window, 'innerWidth', { value: 700, configurable: true });
    const { container, unmount } = await mount(React.createElement(ui.Pages, { surfaces: ['m', 'd'], render, layout: { kind: 'master-detail', master: 'm', detail: 'd' } }));
    assert.equal(container.querySelector('.as-md').dataset.mode, 'drawer');
    await unmount();
  } finally {
    Object.defineProperty(window, 'innerWidth', { value: wide, configurable: true });
  }
});

test('the URL state restores the named page values on load, writes their changes, and follows Back', async () => {
  ui.resetPageState();
  history.replaceState(null, '', '#page=cases&selectedId=c-9&filter.peril=' + encodeURIComponent('~["Fire","Flood"]') + '&other=x');
  const { unmount } = await mount(React.createElement(ui.Pages, { surfaces, render, shell: { nav: nav('rail'), urlState: { keys: ['selectedId', 'peril', 'bad key'] } }, pageLayouts }));
  assert.equal(ui.pageGet('/_page/selectedId'), 'c-9');
  assert.deepEqual(ui.pageGet('/_page/filters/peril'), ['Fire', 'Flood']);
  const before = history.length;
  await React.act(async () => { ui.pageSet('/_page/filters/peril', ['Fire']); });
  assert.equal(ui.readFragment().get('filter.peril'), '~["Fire"]');
  assert.equal(history.length, before, 'a filter changes the entry in place');
  await React.act(async () => { ui.pageSet('/_page/selectedId', 'c-10'); });
  assert.equal(ui.readFragment().get('selectedId'), 'c-10');
  assert.equal(history.length, before + 1, 'a selection adds an entry');
  assert.equal(ui.readFragment().get('page'), 'cases', 'the page stays first');
  assert.equal(ui.readFragment().get('other'), 'x', 'a parameter the shell does not own is kept');
  // Back: the fragment of the entry before comes back, and the page values with it
  history.replaceState(null, '', '#page=cases&selectedId=c-9');
  await React.act(async () => { window.dispatchEvent(new PopStateEvent('popstate')); });
  assert.equal(ui.pageGet('/_page/selectedId'), 'c-9');
  assert.equal(ui.pageGet('/_page/filters/peril'), undefined);
  await unmount();
  assert.equal(ui.encodeValue('~x'), '~"~x"', 'a text that starts with ~ is carried as JSON');
  assert.equal(ui.decodeValue(ui.encodeValue('~x')), '~x');
  assert.equal(ui.encodeValue([]), undefined);
});

test('options without a shell, a page layout or a grid draw as before: v1 and v2 unchanged', async () => {
  history.replaceState(null, '', '#');
  const tabs = await mount(React.createElement(ui.Pages, { surfaces: ['intake', 'extra'], render, navigation: { kind: 'tabs', pages: [{ page: 'intake' }] } }));
  assert.ok(tabs.container.querySelector('.as-pages-tabs'), 'the v2 tabs');
  assert.equal(tabs.container.querySelector('.as-shell'), null);
  assert.ok(tabs.container.querySelector('[data-surface="extra"]'), 'a v2 page keeps its loose surfaces stacked below');
  await tabs.unmount();
  const grid = await mount(React.createElement(ui.Pages, { surfaces: ['a', 'b'], render, layout: { kind: 'grid', areas: [{ surface: 'a', colSpan: 4 }, { surface: 'b' }] } }));
  assert.ok(grid.container.querySelector('.as-shell-plain .as-grid'), 'an app-level grid draws through the shell');
  assert.equal(grid.container.querySelectorAll('[data-surface]').length, 2, 'each area once, nothing stacked twice');
  await grid.unmount();
});

test('under navigation the app-level layout is the layout of every page without one of its own, drawn once', async () => {
  history.replaceState(null, '', '#page=intake');
  ui.resetPageState();
  // intake and settings have no layout of their own; cases has one; the app grid composes kpis and byPeril
  const appGrid = { kind: 'grid', areas: [{ surface: 'kpis', colSpan: 12 }, { surface: 'byPeril', colSpan: 6 }] };
  const pages = [{ page: 'intake', title: 'Intake' }, { page: 'cases', title: 'Cases' }, { page: 'settings', title: 'Settings' }, { page: 'kpis', title: 'KPIs' }];
  const { container, unmount } = await mount(React.createElement(ui.Pages, { surfaces: ['intake', 'cases', 'settings', 'caseList', 'caseDossier', 'kpis', 'byPeril'], render,
    shell: { nav: { kind: 'tabs', pages } }, layout: appGrid, pageLayouts: { cases: pageLayouts.cases } }));
  const app = () => container.querySelector('[data-app-layout]');
  const shown = () => [...container.querySelectorAll('.as-shell-content > :not([hidden]) [data-surface]')].map(s => s.dataset.surface);
  assert.ok(app().querySelector('.as-grid'), 'the app grid draws under the shell');
  assert.deepEqual(shown(), ['intake', 'kpis', 'byPeril'], 'a page without its own layout: its surface, then the app layout below it');
  assert.equal(container.querySelectorAll('[data-surface="kpis"]').length, 1, 'the app layout is mounted once, not once a page');
  const tabs = [...container.querySelectorAll('[role="tab"]')];
  await click(tabs[1]);
  assert.equal(app().hidden, true, 'a page with its own layout draws that layout alone');
  assert.deepEqual(shown(), ['caseList', 'caseDossier'], 'the master-detail alone');
  await click(tabs[2]);
  assert.equal(app().hidden, false);
  assert.deepEqual(shown(), ['settings', 'kpis', 'byPeril'], 'every page without a layout gets the app layout');
  // a page the app layout composes draws inside it and nowhere else; its tab panel stays, empty
  await click(tabs[3]);
  assert.deepEqual(shown(), ['kpis', 'byPeril']);
  assert.equal(container.querySelector('#as-page-kpis').children.length, 0, 'the panel of a composed page is empty');
  assert.equal(container.querySelectorAll('[data-surface="kpis"]').length, 1, 'still drawn once');
  await unmount();
  // every page with a layout of its own: the app layout is not mounted at all
  history.replaceState(null, '', '#');
  const own = await mount(React.createElement(ui.Pages, { surfaces: ['cases', 'caseList', 'caseDossier', 'kpis', 'byPeril'], render,
    shell: { nav: { kind: 'rail', pages: [{ page: 'cases' }] } }, layout: appGrid, pageLayouts: { cases: pageLayouts.cases } }));
  assert.equal(own.container.querySelector('[data-app-layout]'), null);
  assert.equal(own.container.querySelector('[data-surface="kpis"]'), null);
  await own.unmount();
});

test('the layouts fill their container: no position: fixed and no viewport height in the shell, geo or workspace rules', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../src/a2ui-react.css', import.meta.url), 'utf8');
  const rule = sel => (css.match(new RegExp('(^|\\n)' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}')) ?? [])[2] ?? '';
  for (const sel of ['.as-geo-layout', '.as-workspace', '.as-shell', '.as-shell-host', '.as-md', '.as-grid', '.as-conversation', '.as-conversation-area']) {
    const body = rule(sel);
    assert.ok(body, sel + ' has a rule');
    assert.doesNotMatch(body, /position:\s*fixed|100vh|100dvh/, sel);
  }
  assert.match(rule('.as-geo-layout'), /height: 100%/);
  assert.match(rule('.as-workspace'), /container: as-workspace/);
  assert.match(css, /@container as-workspace \(max-width: 900px\)/, 'the workspace narrows by its own width');
  // the conversation layout: its sticky area and its narrow rules follow its container, not the window
  assert.match(rule('.as-conversation'), /container: as-conversation \/ inline-size/);
  assert.match(rule('.as-conversation-area'), /max-height: calc\(100cqh - var\(--as-bar-h\)\)/);
  assert.match(css, /@container as-conversation \(max-width: 900px\)/);
  assert.match(css, /@container as-conversation \(max-width: 760px\)/);
  assert.doesNotMatch(css, /@media \(max-width: (900|760)px\)/, 'no viewport rule left for the conversation layout');
  assert.match(css, /@container as-shell \(max-width: 767px\)/, 'a rail becomes a bottom bar by the shell\'s width');
  assert.match(css, /@container as-grid \(max-width: 1023px\)/);
  assert.match(css, /@container as-grid \(max-width: 639px\)/);
});
