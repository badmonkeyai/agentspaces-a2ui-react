// The built-in looks (A2UI Remix themes, 2026-12-15): the default unchanged and first, then Light, Metal (a light and a
// dark mode, finish 'gradient') and Clean; every mode passes the palette's six checks and text contrast at WCAG 2.2 AA,
// also at both ends of Metal's sheens; a flat look draws exactly as before; a light-only look keeps a light colour
// scheme under a dark system setting.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, React, ui } from './setup.mjs';

const modes = look => [['light', look.tokens], ...(look.dark ? [['dark', look.dark]] : [])];
/** a over b at alpha, as a hex colour */
function over(a, alpha, b) {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(alpha * v + (1 - alpha) * y[i]).toString(16).padStart(2, '0')).join('');
}

test('the built-in looks: the default first and unchanged, then light, metal and clean, each named', () => {
  assert.deepEqual(ui.BUILT_IN_LOOKS.map(l => l.id), ['bad-monkey', 'light', 'metal', 'clean']);
  assert.equal(ui.BUILT_IN_LOOKS[0], ui.DEFAULT_LOOK);
  assert.equal(ui.DEFAULT_LOOK.tokens.color.surface, '#F5F3EC');
  assert.equal(ui.DEFAULT_LOOK.dark.color.surface, '#1E1F26');
  assert.equal(ui.DEFAULT_LOOK.tokens.finish, undefined, 'the default names no finish, so it draws flat as before');
  assert.deepEqual(ui.BUILT_IN_LOOKS.map(l => l.name), ['Bad Monkey', 'Light', 'Metal', 'Clean']);
  assert.equal(ui.builtInLook('metal').id, 'metal');
  assert.equal(ui.builtInLook('nope'), undefined);
  assert.equal(ui.builtInLook(null), undefined);
  assert.deepEqual(ui.BUILT_IN_LOOKS.map(ui.hasDarkMode), [true, false, true, false]);
  assert.ok(ui.BUILT_IN_LOOKS.every(l => l.schemaVersion === 1 && l.texture?.fill === 'diagonal'));
});

test('every mode of every built-in look passes the six checks and text contrast at WCAG 2.2 AA', () => {
  for (const look of ui.BUILT_IN_LOOKS) {
    const report = ui.validateLook(look);
    assert.ok(report.ok, `${look.id}: ${JSON.stringify(report)}`);
    for (const [mode, t] of modes(look)) {
      const r = mode === 'dark' ? report.dark : report.light;
      assert.equal(r.failures, 0, `${look.id} ${mode}`);
      const text = ui.textContrast(t.color);
      assert.equal(text.level, 'pass', `${look.id} ${mode}: ${text.detail}`);
    }
  }
});

test('text contrast fails a look whose muted ink is too faint, and names the pair', () => {
  const faint = { ...ui.DEFAULT_LOOK.tokens.color, inkMuted: '#A9A9A9' };
  const c = ui.textContrast(faint);
  assert.equal(c.level, 'fail');
  assert.match(c.detail, /muted ink on surface 2\.\d\d:1/);
  assert.equal(ui.textContrast({ ...faint, inkMuted: undefined }).level, 'pass', 'the muted ink falls back to the ink');
});

test('validateLook answers the text contrast per mode beside the six checks, as advice: ok is unchanged', () => {
  const look = ui.builtInLook('metal');
  const faint = { ...look, tokens: { ...look.tokens, color: { ...look.tokens.color, inkMuted: '#A9A9A9' } } };
  const report = ui.validateLook(faint);
  assert.equal(report.text?.light?.check, 'text contrast');
  assert.equal(report.text.light.level, 'fail');
  assert.match(report.text.light.detail, /muted ink on surface \d\.\d\d:1/);
  assert.equal(report.text.dark?.level, 'pass', 'the dark mode keeps its own inks');
  assert.equal(report.ok, true, 'text contrast refuses nothing');
  assert.equal(report.ok, ui.validateLook(look).ok);
  assert.ok(!report.light.checks.some(c => c.check === 'text contrast'), 'the six checks stay six');
  const oneMode = ui.validateLook(ui.builtInLook('clean'));
  assert.equal(oneMode.text.light.level, 'pass');
  assert.equal(oneMode.text.dark, undefined);
});

test("Metal's sheens keep the text at 4.5:1 from the top of a control or bar to its foot", () => {
  const metal = ui.builtInLook('metal');
  for (const [mode, t] of modes(metal)) {
    assert.equal(t.finish, 'gradient', mode);
    const c = t.color;
    const k = ui.SHEEN[mode];
    const button = over(c.ink, 0.05, c.surface);   // .bma-btn: the ink at 5% over the surface
    for (const [what, fg, bg] of [
      ['ink on a button top', c.ink, over('#FFFFFF', k.controlTop, button)],
      ['ink on a button foot', c.ink, over('#000000', k.controlFoot, button)],
      ['muted ink on a table head top', c.inkMuted, over('#FFFFFF', k.controlTop, button)],
      ['muted ink on a table head foot', c.inkMuted, over('#000000', k.controlFoot, button)],
      ['accent ink on a primary top', c.accentInk, over('#FFFFFF', k.accentTop, c.accent)],
      ['accent ink on a primary foot', c.accentInk, over('#000000', k.accentFoot, c.accent)],
      ['muted ink on a bar top', c.inkMuted, over('#FFFFFF', k.barTop, c.bar)],
      ['ink on the current page', c.ink, c.highlight],
    ]) assert.ok(ui.contrast(fg, bg) >= 4.5, `${mode} ${what}: ${ui.contrast(fg, bg).toFixed(2)}`);
  }
});

test('a flat look draws no sheen and its current page as before; a gradient look draws both', async () => {
  for (const id of ['bad-monkey', 'light', 'clean']) {
    for (const mode of ['light', 'dark']) {
      const v = ui.cssVariables(ui.builtInLook(id), mode);
      assert.equal(v['--bma-sheen-control'], 'none', id);
      assert.equal(v['--bma-sheen-accent'], 'none', id);
      assert.equal(v['--bma-sheen-bar'], 'none', id);
      assert.equal(v['--bma-nav-current'], 'color-mix(in srgb, var(--bma-color-ink) 6%, transparent)', id);
      assert.ok(!String(v['--a2ui-button-background']).includes('gradient'), id);
    }
  }
  const light = ui.cssVariables(ui.builtInLook('metal'), 'light');
  assert.match(light['--bma-sheen-control'], /^linear-gradient\(180deg, rgba\(255, 255, 255, 0\.72\)/);
  assert.match(light['--bma-sheen-bar'], /color-mix\(in srgb, #D8E2EC 55%, #ffffff\), #D8E2EC\)$/);
  assert.equal(light['--bma-nav-current'], '#C6D7E8');
  assert.match(light['--a2ui-button-background'], /^linear-gradient\(.*\), #FFFFFF$/);
  const dark = ui.cssVariables(ui.builtInLook('metal'), 'dark');
  assert.match(dark['--bma-sheen-control'], /rgba\(255, 255, 255, 0\.07\)/);
  assert.equal(dark['--bma-nav-current'], '#2C4966');
  // the stylesheet reads them
  const css = (await import('node:fs')).readFileSync(new URL('../dist/a2ui-react.css', import.meta.url), 'utf8');
  for (const name of ['--bma-sheen-control', '--bma-sheen-accent', '--bma-sheen-bar', '--bma-nav-current']) assert.ok(css.includes(`var(${name}`), name);
});

test('a light-only look keeps a light colour scheme under the dark mode; a dark mode takes a dark one', async () => {
  for (const [id, mode, scheme] of [['clean', 'dark', 'light'], ['light', 'dark', 'light'], ['metal', 'dark', 'dark'], ['metal', 'light', 'light'], ['bad-monkey', 'dark', 'dark']]) {
    const { container, unmount } = await mount(React.createElement(ui.LookAndFeelProvider, { look: ui.builtInLook(id), mode }, React.createElement('select', null)));
    const wrap = container.querySelector('.bma-look');
    assert.equal(wrap.dataset.look, id);
    assert.equal(wrap.style.colorScheme, scheme, `${id} ${mode}`);
    await unmount();
  }
});

test('a light-only look as a console carries it, with an empty dark mode (dark: {}), draws its light tokens in dark mode and offers no dark mode', async () => {
  // the console's LookAndFeel record always has a dark map, empty for a one-mode look; its app host and its looks list
  // serve it as "dark": {} (the survey-suite FIT of 2026-12-15: the page threw reading 'line' of undefined in dark mode)
  const carried = { ...ui.builtInLook('clean'), dark: {} };
  assert.equal(ui.modeTokens(carried, 'dark'), carried.tokens);
  assert.equal(ui.cssVariables(carried, 'dark')['--bma-color-surface'], '#FFFFFF');
  assert.equal(ui.hasDarkMode(carried), false);
  assert.equal(ui.validateLook(carried).dark, undefined);
  const { container, unmount } = await mount(React.createElement(ui.LookAndFeelProvider, { look: carried, mode: 'dark' }, React.createElement('p', null, 'drawn')));
  assert.equal(container.querySelector('.bma-look').style.colorScheme, 'light');
  assert.match(container.textContent, /drawn/);
  await unmount();
});
