// A look's brand and breakpoints (look-and-feel version 2): a mark's address is a same-origin path or an https URL and
// nothing else (every obfuscated javascript:, data:, protocol-relative and parent-path form is refused); the header's
// colours are used only at 4.5:1; the breakpoints give the density, type scale and radius of the wrapper's width; a
// shell whose nav asks for the brand draws the look's mark and title before its navigation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, React, ui } from './setup.mjs';

const render = id => React.createElement('p', { 'data-surface': id }, 'surface ' + id);
const BRAND = { title: 'Harbour Claims', mark: { src: '/apps/claims/brand/mark?v=0a1b2c', alt: 'Harbour Claims mark' }, colors: { header: '#0B3D5C', headerInk: '#FFFFFF' } };
const look = (more = {}) => ({ ...ui.DEFAULT_LOOK, schemaVersion: 2, ...more });
async function withWidth(px, fn) {
  const was = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { value: px, configurable: true });
  try { return await fn(); } finally { Object.defineProperty(window, 'innerWidth', { value: was, configurable: true }); }
}

test('a mark is drawn only from a same-origin path or an https URL', () => {
  for (const ok of ['/apps/claims/brand/mark?v=0a1b2c', '/m.svg', '/a/b..c/m.png', 'https://cdn.example/brand/mark.svg', 'https://cdn.example']) {
    assert.equal(ui.safeMarkSrc(ok), true, ok);
  }
  const refused = [
    'javascript:alert(1)', 'JAVASCRIPT:alert(1)', ' JaVaScRiPt:alert(1)', 'java\tscript:alert(1)', 'java\nscript:alert(1)', '\u0000javascript:alert(1)', 'jav&#x61;script:alert(1)',
    'vbscript:msgbox(1)', 'data:image/svg+xml,<svg onload=alert(1)>', 'DATA:image/png;base64,AAAA', ' data:image/png;base64,AAAA',
    '//elsewhere.example/m.svg', '/\\elsewhere.example/m.svg', '\\\\elsewhere.example/m.svg', 'http://plain.example/m.svg', 'HTTP://plain.example/m.svg',
    'https://elsewhere.example\\@good.example/m.svg', 'https:///m.svg', 'https:m.svg',
    '/a/../b.svg', '/..', '/a/%2e%2e/b.svg', '/a/%2E%2E/b.svg', '/a/.%2e/b.svg',
    ' /m.svg', '/m .svg', '/m.svg\n', 'm.svg', './m.svg', '', '#x', 'blob:https://x/1', 'file:///etc/passwd', 'x'.repeat(10) + ':' + '/'.repeat(2),
  ];
  for (const bad of refused) assert.equal(ui.safeMarkSrc(bad), false, JSON.stringify(bad));
  for (const notText of [undefined, null, 1, {}, ['/m.svg']]) assert.equal(ui.safeMarkSrc(notText), false, String(notText));
  assert.equal(ui.safeMarkSrc('/' + 'a'.repeat(2048)), false, 'an address past 2048 characters');
});

test('brandOf drops an unsafe mark and keeps the title; the header colours need 4.5:1', () => {
  assert.equal(ui.brandOf(ui.DEFAULT_LOOK), undefined, 'a version 1 look has no brand');
  assert.equal(ui.brandOf(look({ brand: { title: '   ' } })), undefined, 'a brand needs a title');
  const full = ui.brandOf(look({ brand: BRAND }));
  assert.deepEqual(full, { title: 'Harbour Claims', mark: { src: BRAND.mark.src, alt: 'Harbour Claims mark' }, header: '#0B3D5C', headerInk: '#FFFFFF' });
  for (const src of ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'data:image/svg+xml,<svg/>', '//elsewhere.example/m.svg', 'http://plain.example/m.svg', '/a/../m.svg']) {
    const b = ui.brandOf(look({ brand: { ...BRAND, mark: { src, alt: 'x' } } }));
    assert.equal(b.mark, undefined, src);
    assert.equal(b.title, 'Harbour Claims', 'the title stays: ' + src);
  }
  const grey = ui.brandOf(look({ brand: { ...BRAND, colors: { header: '#888888', headerInk: '#777777' } } }));
  assert.equal(grey.header, undefined, 'grey on grey reads under 4.5:1, so the bar keeps its own colours');
  assert.equal(ui.brandOf(look({ brand: { ...BRAND, colors: { header: '#0B3D5C' } } })).header, undefined, 'a header without its ink is not used');
  assert.equal(ui.brandOf(look({ brand: { ...BRAND, colors: { header: 'red', headerInk: '#FFFFFF' } } })).header, undefined, 'a colour is a hex triplet');
  const long = ui.brandOf(look({ brand: { title: 'A\u0007' + 'b'.repeat(80) } }));
  assert.equal(long.title.length, ui.BRAND_TITLE_MAX, 'at most 60 characters, no control character');
  assert.ok(!long.title.includes('\u0007'));
  assert.equal(ui.brandOf(look({ brand: { title: 'T', mark: { src: '/m.svg' } } })).mark.alt, 'T', 'a mark without its words takes the title\'s');
});

test('breakpointTokens: mobile below 768 px, desktop from 768 px; values out of bounds are left out', () => {
  const t = ui.DEFAULT_LOOK.tokens;
  const bp = { mobile: { density: 'compact', scale: [12, 13, 15, 18, 24], radius: 8 }, desktop: { radius: 2 } };
  const phone = ui.breakpointTokens(t, bp, 375);
  assert.equal(phone.space.density, 'compact');
  assert.deepEqual(phone.type.scale, [12, 13, 15, 18, 24]);
  assert.equal(phone.radius, 8);
  assert.equal(phone.color, t.color, 'the colours stay the mode\'s');
  assert.equal(ui.breakpointTokens(t, bp, 767).radius, 8);
  const desk = ui.breakpointTokens(t, bp, 768);
  assert.equal(desk.radius, 2);
  assert.equal(desk.space, t.space, 'the desktop names no density');
  assert.equal(ui.breakpointTokens(t, undefined, 375), t, 'no breakpoints: the tokens unchanged');
  assert.equal(ui.breakpointTokens(t, bp, 0), t, 'no width yet: the tokens unchanged');
  const wrong = ui.breakpointTokens(t, { mobile: { density: 'airy', scale: [12, 14], radius: 99 } }, 375);
  assert.deepEqual([wrong.space, wrong.type, wrong.radius], [t.space, t.type, t.radius], 'an unknown density, a short scale and a radius over 24 are not used');
  assert.equal(ui.widthClass(375), 'mobile');
  assert.equal(ui.widthClass(1280), 'desktop');
  assert.equal(ui.widthClass(0), undefined);
});

test('the provider draws a look\'s breakpoints by its own width, and a look without them as before', async () => {
  const bp = look({ breakpoints: { mobile: { density: 'compact', radius: 8 }, desktop: { radius: 2 } } });
  const child = React.createElement('span', null, 'x');
  for (const [px, cls, radius, space] of [[375, 'mobile', '8px', '8px'], [1280, 'desktop', '2px', '16px']]) {
    await withWidth(px, async () => {
      const { container, unmount } = await mount(React.createElement(ui.LookAndFeelProvider, { look: bp }, child));
      const wrap = container.querySelector('.bma-look');
      assert.equal(wrap.dataset.width, cls, px + ' px');
      assert.equal(wrap.style.getPropertyValue('--bma-radius'), radius, px + ' px: the radius');
      assert.equal(wrap.style.getPropertyValue('--bma-space-m'), space, px + ' px: the density');
      await unmount();
    });
  }
  await withWidth(375, async () => {
    const { container, unmount } = await mount(React.createElement(ui.LookAndFeelProvider, { look: ui.DEFAULT_LOOK }, child));
    const wrap = container.querySelector('.bma-look');
    assert.equal(wrap.dataset.width, undefined, 'no breakpoints: no width class');
    const vars = ui.cssVariables(ui.DEFAULT_LOOK, 'light');
    for (const k of ['--bma-radius', '--bma-space-m', '--bma-font-m']) assert.equal(wrap.style.getPropertyValue(k), vars[k], k);
    await unmount();
  });
});

const nav = (kind, brand) => ({ kind, brand, pages: [{ page: 'intake', title: 'Intake' }, { page: 'cases', title: 'Cases' }] });
const shell = (kind, brand, l = look({ brand: BRAND })) => React.createElement(ui.LookAndFeelProvider, { look: l },
  React.createElement(ui.Pages, { surfaces: ['intake', 'cases'], render, shell: { nav: nav(kind, brand) } }));

test('a shell whose nav asks for the brand draws the look\'s mark and title before its navigation', async () => {
  history.replaceState(null, '', '#');
  for (const kind of ['topbar', 'rail', 'tabs']) {
    const { container, unmount } = await mount(shell(kind, true));
    const bar = container.querySelector('.as-shell > .as-brand-bar');
    assert.ok(bar, kind + ': the brand bar is the shell\'s nav');
    const img = bar.querySelector('img.as-brand-mark');
    assert.equal(img.getAttribute('src'), BRAND.mark.src);
    assert.equal(img.getAttribute('alt'), 'Harbour Claims mark');
    assert.equal(bar.querySelector('.as-brand-title').textContent, 'Harbour Claims');
    assert.ok(['#0b3d5c', 'rgb(11,61,92)'].includes(bar.querySelector('.as-brand').style.background.toLowerCase().replace(/\s/g, '')), kind + ': the header colours');
    assert.ok(bar.querySelector(kind === 'tabs' ? '[role="tablist"]' : 'nav'), kind + ': the navigation inside it');
    await unmount();
  }
  const off = await mount(shell('topbar', false));
  assert.equal(off.container.querySelector('.as-brand'), null, 'nav.brand off: no brand');
  await off.unmount();
  const foot = await mount(shell('bottom-bar', true));
  assert.equal(foot.container.querySelector('.as-brand'), null, 'a bottom bar keeps every target for the pages');
  await foot.unmount();
  await withWidth(375, async () => {
    const narrow = await mount(shell('rail', true));
    assert.equal(narrow.container.querySelector('.as-brand-bar').dataset.brandShown, 'false', 'a rail at the foot draws no brand');
    assert.equal(narrow.container.querySelector('.as-brand'), null, 'no brand takes a target from the bar at the foot');
    assert.ok(narrow.container.querySelector('.as-brand-bar nav.as-nav-rail'), 'the rail itself is still drawn');
    await narrow.unmount();
  });
  const unsafe = await mount(shell('topbar', true, look({ brand: { ...BRAND, mark: { src: ' JaVaScRiPt:alert(1)', alt: 'x' } } })));
  assert.equal(unsafe.container.querySelector('.as-brand img'), null, 'an unsafe mark is not drawn');
  assert.equal(unsafe.container.querySelector('.as-brand-title').textContent, 'Harbour Claims');
  await unsafe.unmount();
  const same = await mount(shell('topbar', true, look({ brand: { title: 'Harbour', mark: { src: '/m.svg', alt: 'Harbour' } } })));
  assert.equal(same.container.querySelector('.as-brand img').getAttribute('alt'), '', 'a mark whose words are the title\'s is not read twice');
  await same.unmount();
  const none = await mount(shell('topbar', true, ui.DEFAULT_LOOK));
  assert.equal(none.container.querySelector('.as-brand'), null, 'a look without a brand: the shell draws no title of its own');
  await none.unmount();
});
