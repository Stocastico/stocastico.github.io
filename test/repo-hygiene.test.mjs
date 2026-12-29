/* repo-hygiene — the repository root holds no throwaway scripts.

   Three one-off Playwright probes (dv-tmp.mjs, .rv.mjs, .z.mjs) were committed
   at the root by sessions that wrote their scratch work into the checkout. One
   launched Chromium with --ignore-certificate-errors and a hard-coded browser
   path. Scratch belongs outside the repo; a real tool belongs in scripts/ or
   tools/ with a name and a header saying what it is for. Checked against what
   git tracks, so an untracked local file does not fail the suite. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const ROOT_SCRIPTS_ALLOWED = new Set(['vite.config.mjs']);

test('repo-hygiene: no tracked script at the repository root but vite.config.mjs', () => {
  const tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n');
  const stray = tracked.filter((f) => !f.includes('/') && /\.(c|m)?js$/.test(f) && !ROOT_SCRIPTS_ALLOWED.has(f));
  assert.deepEqual(stray, [], `move to scripts/ or tools/, or delete: ${stray.join(', ')}`);
});
