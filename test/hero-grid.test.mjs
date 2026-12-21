/* Tests for the homepage hero's pure maths (js/hero-grid.js).

   The hero draws the name as a grid of pixels and, every few seconds, a burst
   of broadcast static tears a few horizontal bands sideways and tints their
   edges. Where the bands fall and how far they slip is decided by pure
   functions, tested here against the invariants that keep the name legible
   (a band stays inside the grid, never slips by zero, never swallows most of
   the picture) rather than against exact output. The renderer around them is
   DOM and is covered by the browser suite. */
import test from 'node:test';
import assert from 'node:assert/strict';

import { glitchBands, sampleShifted, fitFont, stretchKeyword, denoiseCell, barIndex, snowDensity, saltPepper, BURST, DENOISE } from '../js/hero-grid.js';

/* A small seeded generator, so a failure names a reproducible burst. */
const lcg = (seed) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
const COLORS = ['#dad25e', '#59c1c9', '#5cbf54', '#e17edc', '#e0574d', '#6d8cf0'];

test('glitchBands: every band sits inside the grid and slips sideways by a real amount', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const rows = 12 + (seed % 40), cols = 60 + (seed % 90);
    const bands = glitchBands(lcg(seed), cols, rows, COLORS);
    assert.ok(bands.length >= BURST.minBands && bands.length <= BURST.maxBands, `seed ${seed}: ${bands.length} bands`);
    for (const b of bands) {
      assert.ok(b.y >= 0 && b.y + b.h <= rows, `seed ${seed}: band ${b.y}+${b.h} leaves ${rows} rows`);
      assert.ok(b.h >= 1 && b.h <= BURST.maxHeight, `seed ${seed}: height ${b.h}`);
      assert.ok(Number.isInteger(b.dx) && b.dx !== 0 && Math.abs(b.dx) <= BURST.maxShift, `seed ${seed}: dx ${b.dx}`);
    }
  }
});

test('glitchBands: bands never overlap, and never cover more than half the picture', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const rows = 8 + (seed % 40);
    const bands = glitchBands(lcg(seed), 100, rows, COLORS);
    const taken = new Set();
    for (const b of bands) {
      for (let y = b.y; y < b.y + b.h; y++) {
        assert.ok(!taken.has(y), `seed ${seed}: row ${y} is in two bands`);
        taken.add(y);
      }
    }
    assert.ok(taken.size <= Math.ceil(rows / 2), `seed ${seed}: ${taken.size} of ${rows} rows torn`);
  }
});

test('glitchBands: one or two bands carry a colour pair taken from the palette, the rest are plain', () => {
  let tinted = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const bands = glitchBands(lcg(seed), 120, 30, COLORS);
    const coloured = bands.filter((b) => b.tint);
    assert.ok(coloured.length >= 1 && coloured.length <= BURST.maxTinted, `seed ${seed}: ${coloured.length} tinted`);
    for (const b of coloured) {
      assert.equal(b.tint.length, 2);
      assert.notEqual(b.tint[0], b.tint[1], `seed ${seed}: a tint of one colour is not a split`);
      for (const c of b.tint) assert.ok(COLORS.includes(c), `seed ${seed}: ${c} is not a palette colour`);
    }
    tinted += coloured.length;
  }
  assert.ok(tinted > 300, 'colours should appear in every burst');
});

test('glitchBands: the extremes of the random source still give a legal burst', () => {
  for (const r of [() => 0, () => 0.999999]) {
    const bands = glitchBands(r, 80, 20, COLORS);
    assert.ok(bands.length >= 1);
    for (const b of bands) assert.ok(b.y >= 0 && b.y + b.h <= 20 && b.dx !== 0);
  }
});

test('glitchBands: a grid too short to tear returns no bands rather than throwing', () => {
  assert.deepEqual(glitchBands(lcg(1), 80, 0, COLORS), []);
  assert.deepEqual(glitchBands(lcg(1), 80, 1, COLORS).every((b) => b.y === 0 && b.h === 1), true);
});

test('sampleShifted: a slipped row reads from the cell it slipped from, and wraps around the edge', () => {
  const w = 5;
  const g = Float32Array.from([0, 0.25, 0.5, 0.75, 1]);
  assert.equal(sampleShifted(g, w, 0, 0, 0), 0);
  assert.equal(sampleShifted(g, w, 2, 0, 1), 0.25, 'slipped right by 1: cell 2 shows what was in cell 1');
  assert.equal(sampleShifted(g, w, 0, 0, 1), 1, 'the left edge wraps to the right end');
  assert.equal(sampleShifted(g, w, 4, 0, -1), 0, 'slipped left by 1: the right edge wraps to the start');
  assert.equal(sampleShifted(g, w, 3, 0, 12), sampleShifted(g, w, 3, 0, 2), 'a slip longer than the row wraps');
});

test('fitFont: the longer line fills the grid width exactly, so the <h1> can be sized by the same ratio', () => {
  /* A fake measure: every glyph is 0.6 em wide, like a monospace. */
  const measure = (text, size) => text.length * size * 0.6;
  for (const cols of [93, 140, 169, 1180 / 7]) {
    const size = fitFont(['Stefano', 'Masneri'], cols, measure);
    const w = measure('Stefano', size);
    assert.ok(w <= cols, `${w} overflows ${cols}`);
    assert.ok(w > cols * 0.999, `${w} leaves ${(100 * (1 - w / cols)).toFixed(2)}% of ${cols} unused`);
  }
  /* The CSS sizes the text as width / K with K the advance in em, so the size
     must be the width over that advance: no integer rounding in between. */
  assert.ok(Math.abs(fitFont(['Stefano Masneri'], 169, measure) - 169 / (15 * 0.6)) < 0.02);
});

test('stretchKeyword: percentages map to the nearest keyword the canvas font accepts', () => {
  assert.equal(stretchKeyword('62%'), 'extra-condensed');
  assert.equal(stretchKeyword('100%'), 'normal');
  assert.equal(stretchKeyword('125%'), 'expanded');
  assert.equal(stretchKeyword('normal'), 'normal', 'a keyword or junk falls back to normal');
  assert.equal(stretchKeyword(''), 'normal');
});

/* B1: the name is born from the snow. */
test('denoiseCell: starts as the noise, ends as the mask, and never leaves [0, 1]', () => {
  const T = DENOISE.ms;
  for (const mask of [0, 0.3, 1]) for (const noise of [0, 0.4, 0.7]) {
    assert.equal(denoiseCell(mask, noise, 0, T), noise);
    assert.equal(denoiseCell(mask, noise, T, T), mask);
    assert.equal(denoiseCell(mask, noise, T * 3, T), mask, 'past the end it stays on the mask');
    assert.equal(denoiseCell(mask, noise, -50, T), noise, 'before the start it is the noise');
    for (let t = 0; t <= T; t += T / 40) {
      const v = denoiseCell(mask, noise, t, T);
      assert.ok(v >= 0 && v <= 1, `t=${t}: ${v}`);
    }
  }
});

test('denoiseCell: only ever moves toward the mask', () => {
  const T = DENOISE.ms;
  for (const [mask, noise] of [[1, 0.2], [0, 0.6], [0.5, 0.1]]) {
    let prev = Infinity;
    for (let t = 0; t <= T; t += T / 50) {
      const d = Math.abs(denoiseCell(mask, noise, t, T) - mask);
      assert.ok(d <= prev + 1e-12, `distance grew at t=${t}`);
      prev = d;
    }
  }
});

test('denoise is long enough to watch (review: "should last a bit longer"), under 4 s', () => {
  assert.ok(DENOISE.ms >= 2400 && DENOISE.ms <= 4000, `DENOISE.ms is ${DENOISE.ms}`);
  assert.ok(DENOISE.stepMs >= 30 && DENOISE.stepMs <= 100);
});

/* The salt-and-pepper over the whole screen: it opens as pure noise and holds
   there for a moment, then thins out to nothing by the end. */
test('snowDensity: full at the start, held a while, falling, none at the end', () => {
  const T = DENOISE.ms;
  assert.equal(snowDensity(0, T), 1);
  assert.equal(snowDensity(0.2 * T, T), 1, 'pure noise for the first fifth');
  assert.equal(snowDensity(T, T), 0);
  assert.equal(snowDensity(2 * T, T), 0);
  let prev = 1;
  for (let t = 0; t <= T; t += T / 50) {
    const d = snowDensity(t, T);
    assert.ok(d >= 0 && d <= 1 && d <= prev + 1e-12, `density ${d} at ${t}`);
    prev = d;
  }
});

test('saltPepper: at density 1 every pixel is salt or pepper, about half each; at 0 none', () => {
  const SALT = 0xffeeeeee;
  const PEPPER = 0xff000000;
  let s = 7;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const buf = new Uint32Array(10000);
  saltPepper(buf, 1, rand, SALT, PEPPER);
  const salt = buf.filter((v) => v === SALT).length;
  const pepper = buf.filter((v) => v === PEPPER).length;
  assert.equal(salt + pepper, buf.length);
  assert.ok(salt > 4500 && salt < 5500, `${salt} salt`);
  saltPepper(buf, 0, rand, SALT, PEPPER);
  assert.ok(buf.every((v) => v === 0));
  saltPepper(buf, 0.3, rand, SALT, PEPPER);
  const lit = buf.filter((v) => v !== 0).length;
  assert.ok(lit > 2700 && lit < 3300, `${lit} noisy pixels at density 0.3`);
});

test('barIndex: seven bars left to right, mirrored in the lower strip', () => {
  const seen = new Set();
  let prev = -1;
  for (let x = 0; x < 140; x++) {
    const i = barIndex(x, 140);
    assert.ok(i >= prev && i >= 0 && i <= 6);
    prev = i; seen.add(i);
    assert.equal(barIndex(x, 140, 7, true), 6 - i);
  }
  assert.equal(seen.size, 7);
});
