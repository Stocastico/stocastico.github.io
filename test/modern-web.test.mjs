/* Modern replacements the Chrome team's legacy-scan (Modern Web Guidance) found.
   Baseline target is 2026 (CLAUDE.md), which covers every one of these. Static
   checks over source: each is a pattern that should not come back. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('scrollbar: the standard properties, not the vendor pseudo-elements', () => {
  const css = read('css/styles.css');
  assert.doesNotMatch(css, /::-webkit-scrollbar/, 'vendor scrollbar pseudo-elements are back');
  assert.match(css, /scrollbar-width:\s*thin/);
  assert.match(css, /scrollbar-color:\s*var\(--accent\)\s+var\(--bg\)/);
});

test('.places-more links: a real underline, not a border simulating one', () => {
  const css = read('css/styles.css');
  const rule = css.match(/\.places-more a \{[^}]*\}/);
  assert.ok(rule, '.places-more a rule not found');
  assert.doesNotMatch(rule[0], /border-bottom/);
  assert.match(rule[0], /text-decoration-thickness:\s*1px/);
  assert.match(rule[0], /text-underline-offset/);
  assert.doesNotMatch(rule[0], /text-decoration:\s*none/, 'the link lost its underline');
});

test('check-links: the probe timeout is AbortSignal.timeout, not a controller and a timer', () => {
  const src = read('scripts/check-links.mjs');
  assert.match(src, /AbortSignal\.timeout\(TIMEOUT_MS\)/);
  assert.doesNotMatch(src, /new AbortController/);
  assert.doesNotMatch(src, /controller\.abort/);
});

test('generate-locations: a geocoding failure keeps the original error as its cause', () => {
  const src = read('scripts/generate-locations.js');
  assert.match(src, /Geocoding failed for[^\n]*\{\s*cause:\s*error\s*\}/);
});

test('no copy-then-sort or copy-then-reverse where the scan found one', () => {
  /* Only the arrays the scan flagged. `[...map.entries()].sort(` in the same
     file spreads an iterator, which has no toSorted(), so it stays. */
  assert.doesNotMatch(read('js/cylinder-carousel.js'), /\[\.\.\.this\._frames\]\.sort\(/);
  assert.doesNotMatch(read('scripts/lib/career-edit.mjs'), /\[\.\.\.items\]\.sort\(/);
  assert.doesNotMatch(read('scripts/generate-world-map.js'), /\.slice\(\)\.reverse\(/);
  assert.match(read('js/cylinder-carousel.js'), /\.toSorted\(/);
  assert.match(read('scripts/lib/career-edit.mjs'), /\.toSorted\(/);
  assert.match(read('scripts/generate-world-map.js'), /\.toReversed\(\)/);
});
