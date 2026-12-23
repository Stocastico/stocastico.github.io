/* The opening of publications.html, read from what is committed. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { PUBLICATIONS } from '../data/publications.js';

const html = fs.readFileSync(new URL('../publications.html', import.meta.url), 'utf8');
test('every year with papers is on the wave, says how many, and jumps to a heading that exists', () => {
  const years = Object.groupBy(PUBLICATIONS, (p) => p.year);
  const links = [...html.matchAll(/<a href="#papers-(\d{4})" aria-label="\d{4}: (\d+) papers?">/g)];
  assert.deepEqual(links.map((m) => [m[1], +m[2]]), Object.entries(years).sort().map(([y, ps]) => [y, ps.length]));
  for (const [, y] of links) assert.ok(html.includes(`id="papers-${y}"`), `no heading for ${y}`);
});
test('the wave is loud where papers are and flat in the years without', () => {
  const at = (y) => (y - 2008) / 17 * 2000;
  let x = 0; let v = 50; const loud = {};
  const d = /id="pub-wave-peak" d="M0 50([^"]+)V50Z"/.exec(html)[1];
  for (const m of d.matchAll(/l(\d+)\s*(-?\d+)/g)) {
    x += +m[1]; v += +m[2];
    for (const y of [2011, 2017, 2020]) if (x > at(y + 0.2) && x < at(y + 0.8)) loud[y] = Math.max(loud[y] || 0, 50 - v);
  }
  assert.ok(loud[2011] > 20 && loud[2020] > 20 && loud[2017] < 3, JSON.stringify(loud));
});
