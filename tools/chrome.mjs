/*
 * Copyright 2026 Bad Monkey, Inc.
 * SPDX-License-Identifier: Apache-2.0
 */
// What a browser check does without Chrome. A check that skips quietly reads as a pass, so:
// - Chrome is there (CHROME names it, else the usual macOS path): the check runs.
// - Chrome is missing and the run requires it (REQUIRE_CHROME=1, or CI set and not REQUIRE_CHROME=0): it fails.
// - Chrome is missing otherwise: it is skipped with a NOT CHECKED notice that names how to run it.
import { existsSync } from 'node:fs';

export const DEFAULT_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

/** Whether a run must have Chrome: REQUIRE_CHROME=1, or CI set (not empty, 0 or false) unless REQUIRE_CHROME=0. */
export function chromeRequired(env = process.env) {
  const asked = (env.REQUIRE_CHROME ?? '').trim().toLowerCase();
  if (asked === '1' || asked === 'true') return true;
  if (asked === '0' || asked === 'false') return false;
  const ci = (env.CI ?? '').trim().toLowerCase();
  return ci !== '' && ci !== '0' && ci !== 'false';
}

/**
 * For a node:test browser test: Chrome's path, the skip reason when it is missing (false when it is there), and whether
 * the run requires it. A test file that gets `required` adds a test that fails when Chrome is missing.
 */
export function chromeSkip(name, env = process.env, exists = existsSync) {
  const chrome = env.CHROME || DEFAULT_CHROME;
  const here = exists(chrome);
  return { chrome, required: chromeRequired(env) && !here, skip: here ? false : `${name}: NOT CHECKED, no Chrome at ${chrome} (set CHROME=<path>, or REQUIRE_CHROME=1 to make this a failure)` };
}

/** For a tool: Chrome's path when it is there; otherwise a NOT CHECKED notice and exit 0, or a failure and exit 1 where required. */
export function chromeOrExit(name, env = process.env, exists = existsSync) {
  const chrome = env.CHROME || DEFAULT_CHROME;
  if (exists(chrome)) return chrome;
  if (chromeRequired(env)) {
    console.error(`${name}: FAILED, Chrome is required for this run (REQUIRE_CHROME or CI) and there is none at ${chrome}; set CHROME=<path to Chrome>`);
    process.exit(1);
  }
  console.error(`${name}: NOT CHECKED, SKIPPED: no Chrome at ${chrome}, so nothing was checked; set CHROME=<path to Chrome> to run it, or REQUIRE_CHROME=1 to make this a failure`);
  process.exit(0);
}
