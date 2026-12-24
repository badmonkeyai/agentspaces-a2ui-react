/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// The package's text is public (rule B, 2026-12-22): no file cites a platform-only design document, and none names the
// platform. The list of platform-only documents and the rule's wording live once, in test/platform-documents.txt. Every
// text file git lists (tracked, or new and not ignored) is read: src/ and its comments, the docs, the README, the
// CHANGELOG, the tools, the tests and the shipped dist/ that `npm test` has just built. tools/import-check.mjs still
// guards src/'s imports. node_modules, binary files, the list and this test are not read. Outside a git checkout (an
// unpacked tarball) there is nothing to check, and the test passes.
const { default: test } = await import('node:test');
const { default: assert } = await import('node:assert/strict');
const { execFileSync } = await import('node:child_process');
const { mkdtempSync, mkdirSync, readFileSync, writeFileSync, statSync } = await import('node:fs');
const { join, dirname } = await import('node:path');
const { tmpdir } = await import('node:os');

const ROOT = new URL('..', import.meta.url).pathname;
const LIST = 'test/platform-documents.txt';
const SELF = 'test/public-text.test.mjs';
const SKIPPED_DIRS = new Set(['node_modules', '.git', 'target']);

// A platform name. The bma- CSS class and custom-property names are this renderer's styling API (code, kept); the
// platform's own module names, the bare prefix as a word, its namespaces, projects and product name are not.
const NAMES = new RegExp([
  '(?<![A-Za-z0-9-])[Bb][Mm][Aa](?![A-Za-z0-9_-])',
  'bma-(?:console|connect|examples?|models?|apps?|guardrail|commerce|ui-react|widgets|viz|blocks|vault|trusted|records|prompted|planner|persistence|package|oci|observer|notifier|mesh|idp|hitl|gateway|flow|embabel|deployer|connector|composition|card-host|bom|audit|agent|a2ui|a2a)(?![A-Za-z0-9])',
  'badmonkey\\.ai/(?:ns|console|platform|package|ucp)(?![A-Za-z0-9])', 'enterprise-(?:platform|runtime)',
  '[Bb]ad [Mm]onkey [Aa]gentic [Aa][Ii] [Pp]latform', '(?<![A-Za-z])Evolution(?![A-Za-z])'].join('|'), 'g');

/** A reference: srad/ and a listed name, a listed name and .md, .html or §, or a2ui-remix. */
export function documentPattern(listText) {
  const quote = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const alt = listText.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'))
    .sort((a, b) => b.length - a.length).map(quote).join('|');
  return new RegExp(`(?<![A-Za-z0-9_-])(?:srad/(?:bma-[A-Za-z0-9-]+|${alt})(?![A-Za-z0-9_-])`
    + `|(?:bma-[A-Za-z0-9-]+|${alt})(?:\\.md|\\.html|\\s?§)|a2ui-remix)`, 'g');
}

/** Every platform-only document reference and platform name in the public text under a root: [file, line, text]. */
export function scan(root, files, listText, skipped = new Set()) {
  const docs = documentPattern(listText);
  const found = [];
  for (const name of files) {
    const parts = name.split('/');
    if (skipped.has(name) || parts.slice(0, -1).some(p => SKIPPED_DIRS.has(p))) continue;
    let bytes;
    try { if (!statSync(join(root, name)).isFile() || statSync(join(root, name)).size > 5_000_000) continue; bytes = readFileSync(join(root, name)); } catch { continue; }
    if (bytes.subarray(0, 8192).includes(0)) continue;
    bytes.toString('utf8').split('\n').forEach((line, i) => {
      for (const pattern of [docs, NAMES]) for (const m of line.matchAll(pattern)) found.push([name, i + 1, m[0]]);
    });
  }
  return found;
}

/** The files git lists under a root, tracked or new and not ignored; null outside a git checkout. */
function listed(root) {
  try {
    return execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString('utf8').split('\0').filter(Boolean);
  } catch { return null; }
}

test('the scanner finds each kind of platform reference and leaves the styling API and an open design document alone', () => {
  const root = mkdtempSync(join(tmpdir(), 'public-text-'));
  const put = (name, text) => { mkdirSync(dirname(join(root, name)), { recursive: true }); writeFileSync(join(root, name), text); };
  put('src/a.ts', '// the default check (srad/a2ui-remix.md §6.8)\nexport const ok = 1;\n');
  put('README.md', 'See [person subjects](docs/person-subject.md).\n');
  put('dist/b.d.ts', '/** as the bma-console-common looks do */\n');
  put('test/c.test.mjs', '// labels (kismet-life-patterns §10.13)\n');
  put('src/d.css', '/* the caught-up signal (srad/replica-caught-up.md §2.5) */ .bma-btn { color: var(--bma-color-accent); }\n');
  const files = ['src/a.ts', 'README.md', 'dist/b.d.ts', 'test/c.test.mjs', 'src/d.css'];
  assert.deepEqual(scan(root, files, readFileSync(join(ROOT, LIST), 'utf8')), [
    ['src/a.ts', 1, 'srad/a2ui-remix'], ['README.md', 1, 'person-subject.md'],
    ['dist/b.d.ts', 1, 'bma-console'], ['test/c.test.mjs', 1, 'kismet-life-patterns §']]);
});

test('the public text cites no platform document and names no platform (rule B)', () => {
  const files = listed(ROOT);
  if (files === null) return;
  const found = scan(ROOT, files, readFileSync(join(ROOT, LIST), 'utf8'), new Set([LIST, SELF]));
  assert.deepEqual(found, [], `rule B (${LIST}): say what and why, or cite a SPEC section:\n`
    + found.map(([f, l, t]) => `${f}:${l}: ${t}`).join('\n'));
});
