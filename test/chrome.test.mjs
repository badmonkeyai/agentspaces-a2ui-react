// A browser check without Chrome must not read as a pass: it is skipped with a NOT CHECKED reason, or fails where the
// run requires Chrome (REQUIRE_CHROME=1, or CI). Decided without Chrome, so this runs everywhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromeRequired, chromeSkip, DEFAULT_CHROME } from '../tools/chrome.mjs';

test('with Chrome nothing is skipped; without it the reason says NOT CHECKED, and a run that requires it is told so', () => {
  assert.deepEqual(chromeSkip('t', {}, p => p === DEFAULT_CHROME), { chrome: DEFAULT_CHROME, required: false, skip: false });
  const quiet = chromeSkip('responsive-mobile', { CHROME: '/no/chrome' }, () => false);
  assert.equal(quiet.required, false);
  assert.match(quiet.skip, /^responsive-mobile: NOT CHECKED, no Chrome at \/no\/chrome/);
  for (const env of [{ REQUIRE_CHROME: '1' }, { REQUIRE_CHROME: 'true' }, { CI: 'true' }, { CI: '1' }]) assert.equal(chromeSkip('t', env, () => false).required, true, JSON.stringify(env));
  assert.equal(chromeSkip('t', { CI: 'true' }, () => true).required, false, 'Chrome is there: nothing to fail');
  assert.equal(chromeRequired({ CI: 'true', REQUIRE_CHROME: '0' }), false);
  assert.equal(chromeRequired({ CI: 'false' }), false);
});

test('the browser tools say NOT CHECKED and exit 0 without Chrome, and exit 1 where the run requires it', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  for (const tool of ['tools/gallery-axe.mjs', 'tools/blocks-check.mjs']) {
    const env = { PATH: process.env.PATH, CHROME: '/no/chrome' };
    const skipped = spawnSync(process.execPath, [tool], { cwd: root, env, encoding: 'utf8' });
    assert.equal(skipped.status, 0, tool);
    assert.match(skipped.stderr, /NOT CHECKED, SKIPPED/, tool);
    const required = spawnSync(process.execPath, [tool], { cwd: root, env: { ...env, REQUIRE_CHROME: '1' }, encoding: 'utf8' });
    assert.equal(required.status, 1, tool);
    assert.match(required.stderr, /FAILED, Chrome is required/, tool);
  }
});
