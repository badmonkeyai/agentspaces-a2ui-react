// The portal layout: a centred, mobile-first branded page (a chunk loaded on first use) with a hero, pages a visitor
// moves between by a one-stop navigation, a footer, the column's width, the look's brand in its header, the page's tools
// claimed into that header, and the navigation as a bottom bar below 768 px of its width; its styles are put on the
// document once; axe finds nothing at 375 and 1280 px.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { mount, key, click, React, ui } from './setup.mjs';

const render = id => React.createElement('p', { 'data-surface': id }, 'surface ' + id);
const flush = () => React.act(async () => { await new Promise(r => setTimeout(r, 0)); });
const LAYOUT = { kind: 'portal', hero: 'welcome', footer: 'contact', maxWidth: 880, kicker: 'Open every day',
  pages: [{ page: 'report', label: 'Report', icon: 'list' }, { page: 'claims', label: 'Your claims' }, { page: 'help', label: 'Help' }] };
const SURFACES = ['welcome', 'report', 'claims', 'help', 'contact'];
const BRAND = { title: 'Harbour Claims', mark: { src: '/apps/claims/brand/mark?v=1', alt: 'Harbour Claims mark' }, colors: { header: '#0B3D5C', headerInk: '#FFFFFF' } };
const BRANDED = { ...ui.DEFAULT_LOOK, schemaVersion: 2, brand: BRAND };
const portal = (layout = LAYOUT, look = BRANDED, more = {}) => React.createElement(ui.LookAndFeelProvider, { look },
  React.createElement(ui.Pages, { surfaces: SURFACES, render, layout, title: 'Report a claim', ...more }));
async function withWidth(px, fn) {
  const was = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { value: px, configurable: true });
  try { return await fn(); } finally { Object.defineProperty(window, 'innerWidth', { value: was, configurable: true }); }
}

test('the portal draws from a chunk of its own: a loading status until it arrives', async () => {
  history.replaceState(null, '', '#');
  const first = await mount(portal());
  const pending = first.container.querySelector('[data-layout="portal"][role="status"]');
  if (pending) assert.match(pending.textContent, /Loading the page/);
  await ui.loadPortal();
  await flush(); await flush();
  assert.ok(first.container.querySelector('.as-portal'), 'drawn once the chunk loaded');
  await first.unmount();
});

test('the hero, the current page, the footer, the column width and the navigation', async () => {
  await ui.loadPortal();
  history.replaceState(null, '', '#page=claims');
  const { container, unmount } = await mount(portal());
  const p = container.querySelector('.as-portal');
  assert.equal(p.style.getPropertyValue('--as-portal-max'), '880px');
  const hero = container.querySelector('section.as-portal-hero');
  assert.equal(hero.getAttribute('aria-label'), 'Introduction');
  assert.ok(hero.querySelector('[data-surface="welcome"]'));
  assert.ok(container.querySelector('footer.as-portal-foot [data-surface="contact"]'), 'the footer slot');
  const shown = [...container.querySelectorAll('.as-portal-page')].filter(s => !s.hidden).map(s => s.dataset.page);
  assert.deepEqual(shown, ['claims'], 'the fragment chose the page');
  assert.equal(container.querySelectorAll('.as-portal-page').length, 3, 'every page stays mounted');
  const links = [...container.querySelectorAll('nav.as-portal-nav a')];
  assert.deepEqual(links.map(a => a.textContent), ['Report', 'Your claims', 'Help']);
  assert.equal(container.querySelector('nav.as-portal-nav').getAttribute('aria-label'), 'Pages');
  assert.equal(links[1].getAttribute('aria-current'), 'page');
  assert.deepEqual(links.map(a => a.tabIndex), [-1, 0, -1], 'one Tab stop');
  assert.equal(container.querySelector('.as-portal-kicker').textContent, 'Open every day');
  assert.equal(container.querySelectorAll('[data-surface="welcome"]').length, 1, 'the hero is not a page too');
  await unmount();
});

test('the arrow keys, Home and End move between the pages; a click too', async () => {
  await ui.loadPortal();
  history.replaceState(null, '', '#');
  const { container, unmount } = await mount(portal());
  const links = () => [...container.querySelectorAll('nav.as-portal-nav a')];
  const current = () => [...container.querySelectorAll('.as-portal-page')].find(s => !s.hidden).dataset.page;
  assert.equal(current(), 'report', 'the first page without a fragment');
  await key(links()[0], 'ArrowRight');
  assert.equal(current(), 'claims');
  assert.equal(ui.readFragment().get('page'), 'claims');
  assert.equal(document.activeElement, links()[1], 'the focus follows');
  await key(links()[1], 'End');
  assert.equal(current(), 'help');
  await key(links()[2], 'ArrowRight');
  assert.equal(current(), 'report', 'it wraps');
  await key(links()[0], 'ArrowLeft');
  assert.equal(current(), 'help');
  await key(links()[2], 'Home');
  assert.equal(current(), 'report');
  await click(links()[2]);
  assert.equal(current(), 'help');
  assert.deepEqual(links().map(a => a.tabIndex), [-1, -1, 0]);
  await unmount();
});

test('below 768 px of its width the navigation is a bottom bar; from 768 px it sits under the header', async () => {
  await ui.loadPortal();
  for (const [px, nav, width] of [[375, 'bottom', 'mobile'], [767, 'bottom', 'mobile'], [768, 'top', 'desktop'], [1280, 'top', 'desktop']]) {
    await withWidth(px, async () => {
      const { container, unmount } = await mount(portal());
      const p = container.querySelector('.as-portal');
      assert.equal(p.dataset.nav, nav, px + ' px');
      assert.equal(p.dataset.width, width, px + ' px');
      await unmount();
    });
  }
});

test('the same portal widened past 768 px moves its navigation to the top, and back to the foot when narrowed (it re-measures on a resize)', async () => {
  await ui.loadPortal();
  await withWidth(375, async () => {
    const { container, unmount } = await mount(portal());
    const p = () => container.querySelector('.as-portal');
    assert.equal(p().dataset.nav, 'bottom', 'drawn at 375 px');
    for (const [px, nav, width] of [[1280, 'top', 'desktop'], [375, 'bottom', 'mobile'], [768, 'top', 'desktop']]) {
      Object.defineProperty(window, 'innerWidth', { value: px, configurable: true });
      await React.act(async () => { window.dispatchEvent(new window.Event('resize')); });
      assert.equal(p().dataset.nav, nav, 'resized to ' + px + ' px');
      assert.equal(p().dataset.width, width, 'resized to ' + px + ' px');
    }
    await unmount();
  });
});

test('the styles live in the chunk and are put on the document once: a bottom bar by container query, safe areas, 44 px targets', async () => {
  await ui.loadPortal();
  const a = await mount(portal());
  const b = await mount(portal());
  const sheets = [...(document.adoptedStyleSheets ?? [])].map(s => [...s.cssRules].map(r => r.cssText).join('\n')).filter(t => t.includes('as-portal'));
  const styles = [...document.querySelectorAll('style[data-as-portal]')].map(s => s.textContent);
  assert.equal(sheets.length + styles.length, 1, 'one stylesheet for every portal on the page');
  // the test DOM's stylesheet object rewrites what it parses, so the words are read from the chunk the page loaded
  // (the library's chunk is the one its entry's light part imports; the gallery's own build makes another of the name)
  const named = readFileSync(new URL('../dist/index.js', import.meta.url), 'utf8').match(/portal-view-[A-Z0-9]+\.js/g)
    ?? readdirSync(new URL('../dist/chunks/', import.meta.url)).filter(f => /^chunk-/.test(f)).flatMap(f => readFileSync(new URL('../dist/chunks/' + f, import.meta.url), 'utf8').match(/portal-view-[A-Z0-9]+\.js/g) ?? []);
  assert.equal(new Set(named).size, 1, 'the portal is a chunk of its own: ' + named);
  const text = readFileSync(new URL('../dist/chunks/' + named[0], import.meta.url), 'utf8');
  assert.match(text, /@container as-portal \(max-width:\$\{\w+-1\}px\)|@container as-portal \(max-width:767px\)/, 'the bottom bar follows the portal\'s width, not the window\'s');
  assert.match(text, /safe-area-inset-bottom/);
  assert.match(text, /safe-area-inset-top/);
  assert.match(text, /min-height:44px/);
  assert.doesNotMatch(text, /position:\s*fixed|100vh/, 'nothing fixed to the window');
  const main = readFileSync(new URL('../dist/a2ui-react.css', import.meta.url), 'utf8');
  assert.doesNotMatch(main, /as-portal/, 'the package stylesheet carries none of it');
  await a.unmount(); await b.unmount();
});

test('the brand: the look\'s mark and title in the header with its colours, else the app\'s title', async () => {
  await ui.loadPortal();
  const branded = await mount(portal({ ...LAYOUT, brand: true }));
  const head = branded.container.querySelector('header.as-portal-head');
  assert.equal(head.querySelector('img.as-brand-mark').getAttribute('src'), BRAND.mark.src);
  assert.equal(head.querySelector('.as-brand-title').textContent, 'Harbour Claims');
  assert.equal(head.style.getPropertyValue('--as-portal-head'), '#0B3D5C');
  assert.equal(head.style.getPropertyValue('--as-portal-head-ink'), '#FFFFFF');
  await branded.unmount();
  const plain = await mount(portal({ ...LAYOUT, brand: false }));
  assert.equal(plain.container.querySelector('.as-brand'), null);
  assert.equal(plain.container.querySelector('.as-portal-title').textContent, 'Report a claim');
  await plain.unmount();
  const noBrand = await mount(portal({ ...LAYOUT, brand: true }, ui.DEFAULT_LOOK));
  assert.equal(noBrand.container.querySelector('.as-brand').dataset.brand, 'title', 'a look without a brand: the app\'s title');
  assert.equal(noBrand.container.querySelector('.as-brand-title').textContent, 'Report a claim');
  assert.equal(noBrand.container.querySelector('img'), null);
  await noBrand.unmount();
});

test('the portal claims the page\'s bar, so the page\'s tools ride in its header', async () => {
  await ui.loadPortal();
  let claimed;
  function Page() {
    const tools = React.createElement('button', { type: 'button', className: 'bma-mode' }, 'Sign out');
    const p = ui.useFrameProvider(tools);
    claimed = p.claimed;
    return React.createElement(ui.FrameContext.Provider, { value: p.frame }, portal());
  }
  const { container, unmount } = await mount(React.createElement(Page));
  await flush();
  assert.equal(claimed, true, 'the page draws no bar of its own');
  assert.equal(container.querySelector('header.as-portal-head .as-portal-tools button').textContent, 'Sign out');
  await unmount();
});

test('the pages default to every surface but the hero and the footer; one page draws no navigation; the width is bounded', async () => {
  assert.deepEqual(ui.portalPages({ kind: 'portal', hero: 'welcome', footer: 'contact' }, SURFACES).map(p => p.page), ['report', 'claims', 'help']);
  assert.deepEqual(ui.portalPages({ kind: 'portal', hero: 'a', pages: [{ page: 'a' }, { page: 'b' }, { page: 'b' }, { page: '' }, null] }, []).map(p => p.page), ['b'], 'the hero, a repeat and a blank are left out');
  assert.deepEqual(ui.portalSurfaces(LAYOUT, SURFACES), ['welcome', 'report', 'claims', 'help', 'contact']);
  assert.deepEqual([ui.portalWidth(undefined), ui.portalWidth(10), ui.portalWidth(99999), ui.portalWidth(720.4), ui.portalWidth('720')], [960, 480, 1440, 720, 960]);
  await ui.loadPortal();
  const one = await mount(portal({ kind: 'portal', pages: [{ page: 'report', label: 'Report' }] }));
  assert.equal(one.container.querySelector('nav'), null);
  assert.equal(one.container.querySelector('.as-portal').dataset.nav, 'none');
  assert.equal(one.container.querySelector('.as-portal').style.getPropertyValue('--as-portal-max'), '960px');
  await one.unmount();
});

// found by a functional test run: the field adjuster's portal names Visits, a page with no components whose own
// layout is a master-detail of visitList and visit (pageLayouts, as the app page passes it); the portal drew render('visits')
// alone, so the page was empty. A page with its own layout draws through it, inside the portal; the others as before.
test('a portal page with a layout of its own (a master-detail) draws its master and detail surfaces inside the portal', async () => {
  await ui.loadPortal();
  history.replaceState(null, '', '#page=visits');
  const layout = { kind: 'portal', hero: 'welcome', footer: 'contact', pages: [{ page: 'visits', label: 'Visits' }, { page: 'help', label: 'Help' }] };
  const pageLayouts = { visits: { kind: 'master-detail', master: 'visitList', detail: 'visit', mode: 'split', emptyDetail: 'Pick a visit to open its claim.' } };
  const { container, unmount } = await mount(React.createElement(ui.LookAndFeelProvider, { look: BRANDED },
    React.createElement(ui.Pages, { surfaces: ['welcome', 'visitList', 'visit', 'visits', 'help', 'contact'], render, layout, pageLayouts, title: 'Field adjuster' })));
  await flush();
  const visits = container.querySelector('.as-portal-page[data-page="visits"]');
  assert.ok(visits && !visits.hidden, 'the Visits page is the current one');
  assert.ok(visits.querySelector('[data-surface="visitList"]'), 'the master surface draws inside the portal page');
  assert.match(visits.textContent, /Pick a visit to open its claim\./, 'the detail says its empty words until a selection');
  assert.equal(visits.querySelector('[data-surface="visits"]'), null, 'the page itself is drawn through its layout, not as a surface');
  assert.ok(container.querySelector('.as-portal-page[data-page="help"] [data-surface="help"]'), 'a page without a layout draws as before');
  assert.ok(container.querySelector('section.as-portal-hero [data-surface="welcome"]'), 'the hero as before');
  await unmount();
});

const source = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
new Function('window', 'document', source)(window, document);
const axe = window.axe;

test('axe: the branded portal at 375 and 1280 px finds nothing', async () => {
  await ui.loadPortal();
  for (const px of [375, 1280]) {
    await withWidth(px, async () => {
      history.replaceState(null, '', '#page=claims');
      // a test that failed before may have left its page in the DOM: axe judges this portal alone
      for (const el of [...document.body.children]) el.remove();
      const { container, unmount } = await mount(React.createElement('main', null, portal({ ...LAYOUT, brand: true })));
      await flush();
      assert.equal(container.querySelector('.as-portal').dataset.width, px < 768 ? 'mobile' : 'desktop');
      // colour contrast needs a layout the test DOM has not; the gallery's run in Chrome (npm run axe) checks it
      const r = await axe.run(container, { rules: { 'color-contrast': { enabled: false } }, resultTypes: ['violations'] });
      assert.deepEqual(r.violations.map(v => `${v.id} (${v.impact}): ${v.nodes.map(n => n.target.join(' ')).join(', ')}`), [], px + ' px');
      await unmount();
    });
  }
});
