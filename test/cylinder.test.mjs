/* The maths behind the cylindrical carousel (js/cylinder.js).

   The picture is the inside of a cylinder seen from its axis: a strip at arc
   length s sits at angle θ = s / R, lands on screen at x = f·tan θ, and is
   1 / cos θ taller than the strip straight ahead. Pure functions, so the
   invariants that make it look like a curve and not a mess are checked here
   without a browser. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cylinderX, cylinderScale, stripSpans, snapTarget, MAX_ANGLE } from '../js/cylinder.js';

const R = 900;
const F = 900;
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

test('straight ahead: no offset, no growth', () => {
  near(cylinderX(0, R, F), 0);
  near(cylinderScale(0, R), 1);
});

test('x follows f·tan(θ) and is odd', () => {
  const s = 400;
  near(cylinderX(s, R, F), F * Math.tan(s / R));
  near(cylinderX(-s, R, F), -cylinderX(s, R, F));
});

test('height grows as 1/cos(θ), symmetric, and never shrinks below 1', () => {
  const s = 500;
  near(cylinderScale(s, R), 1 / Math.cos(s / R));
  near(cylinderScale(-s, R), cylinderScale(s, R));
  for (let i = -20; i <= 20; i++) assert.ok(cylinderScale(i * 50, R) >= 1);
});

test('x is strictly increasing in s across the visible arc, so a card can never fold over itself', () => {
  let prev = -Infinity;
  const limit = Math.floor(R * MAX_ANGLE) - 1; // beyond it x is clamped, by design
  for (let s = -limit; s <= limit; s += 10) {
    const x = cylinderX(s, R, F);
    assert.ok(x > prev, `not increasing at s=${s}`);
    prev = x;
  }
});

test('the angle is clamped: nothing is projected past MAX_ANGLE', () => {
  assert.ok(MAX_ANGLE < Math.PI / 2);
  const huge = cylinderX(1e6, R, F);
  assert.ok(Number.isFinite(huge));
  near(huge, F * Math.tan(MAX_ANGLE));
  assert.ok(Number.isFinite(cylinderScale(1e6, R)));
});

test('strips tile the card without a gap or an overlap', () => {
  const spans = stripSpans({ width: 760, step: 4, offset: -300, radius: R, focal: F });
  assert.equal(spans.length, 190);
  assert.equal(spans[0].sx, 0);
  for (let i = 1; i < spans.length; i++) {
    near(spans[i].sx, spans[i - 1].sx + spans[i - 1].sw);
    near(spans[i].dx, spans[i - 1].dx + spans[i - 1].dw); // contiguous on screen
  }
  const last = spans[spans.length - 1];
  near(last.sx + last.sw, 760);
});

test('the strip straight ahead is not stretched; the far ones are', () => {
  const spans = stripSpans({ width: 760, step: 4, offset: -380, radius: R, focal: F });
  const mid = spans[Math.floor(spans.length / 2)];
  near(mid.scale, 1, 1e-3);
  assert.ok(spans[0].scale > mid.scale);
  assert.ok(spans[spans.length - 1].scale > mid.scale);
});

test('a card entirely off the visible arc yields no strips', () => {
  const spans = stripSpans({ width: 760, step: 4, offset: 1e6, radius: R, focal: F });
  assert.equal(spans.length, 0);
});

test('snapTarget rounds to the nearest item and lets a flick carry one more', () => {
  assert.equal(snapTarget(2.4, 0, 10), 2);
  assert.equal(snapTarget(2.6, 0, 10), 3);
  assert.equal(snapTarget(2.4, 1.2, 10), 3); // flicked forward
  assert.equal(snapTarget(2.6, -1.2, 10), 2); // flicked back
  assert.equal(snapTarget(-3, 0, 10), 0); // clamped
  assert.equal(snapTarget(99, 5, 10), 9);
});

/* The reference keeps its cards' width and its gaps almost unstretched while
   their height grows, which is the equidistant mapping (x = f·θ), not the
   rectilinear one (x = f·tan θ), whose side cards fatten. Both are offered so
   the look can be chosen by eye. */
import { cylinderS } from '../js/cylinder.js';

test('equidistant mapping: x is linear in the angle, height unchanged', () => {
  near(cylinderX(300, R, F, 'equidistant'), F * (300 / R));
  near(cylinderX(-300, R, F, 'equidistant'), -cylinderX(300, R, F, 'equidistant'));
  near(cylinderScale(300, R), 1 / Math.cos(300 / R));
});

test('cylinderS inverts cylinderX in both mappings, inside the visible arc', () => {
  for (const mode of ['tan', 'equidistant']) {
    for (const s of [-800, -250, 0, 40, 500, 900]) {
      near(cylinderS(cylinderX(s, R, F, mode), R, F, mode), s, 1e-6);
    }
  }
});

test('stripSpans takes the mapping too and still tiles contiguously', () => {
  const spans = stripSpans({ width: 760, step: 4, offset: -300, radius: R, focal: F, mode: 'equidistant' });
  for (let i = 1; i < spans.length; i++) near(spans[i].dx, spans[i - 1].dx + spans[i - 1].dw);
  // linear mapping, f = R: a 4px strip is 4px wide on screen
  near(spans[10].dw, 4);
});

test('snapTarget wraps instead of clamping when the carousel loops', () => {
  assert.equal(snapTarget(-3, 0, 10, true), -3);
  assert.equal(snapTarget(12.4, 0, 10, true), 12);
  assert.equal(snapTarget(12.4, 1.2, 10, true), 13);
});

/* Where a release settles: the nearest card to where its speed would carry it. */
import { momentumTarget } from '../js/cylinder.js';

test('momentumTarget: a slow release settles on the nearest card, a flick carries on', () => {
  assert.equal(momentumTarget(2.4, 0.1), 2);
  assert.equal(momentumTarget(2.6, -0.1), 3);
  assert.equal(momentumTarget(2.4, 2), 3); // 2.4 + 2·0.35 = 3.1
  assert.equal(momentumTarget(2.6, -2), 2); // 2.6 - 0.7 = 1.9
});

test('momentumTarget never jumps more than a few cards, however hard the flick', () => {
  assert.equal(momentumTarget(0, 1000), 3);
  assert.equal(momentumTarget(0, -1000), -3);
});

/* The renderer snaps every strip edge to a device pixel. If the right edge of
   one strip and the left edge of the next are two separately computed floats
   that merely agree to 1e-13, a value sitting on a .5 boundary rounds one way
   for one and the other way for its neighbour: a one-pixel gap (a dark line
   through the card) or overlap. So a strip must hand over its right edge, and
   the next strip's left edge must be that very number. */
test('a strip\'s right edge is exactly the next strip\'s left edge', () => {
  for (const mode of ['tan', 'equidistant']) {
    for (const offset of [-300, -299.5, -123.25, 0.5, 17.1]) {
      const spans = stripSpans({ width: 760, step: 4, offset, radius: R, focal: F, mode });
      for (let i = 1; i < spans.length; i++) {
        assert.equal(spans[i].dx, spans[i - 1].dx2, `gap at strip ${i}, offset ${offset}, ${mode}`);
      }
    }
  }
});

/* The reference ("bend"). Measured on the real thing at 1440px: the visible
   height of the carousel is 430px (the card) from the centre out to the edge of
   the centre card and its gap, then climbs — slowly at first, then to ~0.35px
   per px — to 581px at the screen edge. It depends on the screen x only, not on
   which card is passing: the same heights were read at the same x after
   dragging. Horizontally nothing is compressed (cards and the 27px gap keep
   their flat width). So it is not a cylinder: it is a flat middle and a hyperbola. */
import { bendParams, bendScale, easeStep } from '../js/cylinder.js';

const MITO = bendParams({ halfWidth: 720, flat: 407, edgeScale: 581 / 430 });

test('bend: dead flat across the centre card and its gap', () => {
  for (const x of [0, 100, 380, 406, 407, -300, -407]) near(bendScale(x, MITO), 1);
});

test('bend: symmetric, rising, and exactly edgeScale at the screen edge', () => {
  near(bendScale(720, MITO), 581 / 430, 1e-9);
  near(bendScale(-720, MITO), bendScale(720, MITO));
  let prev = 1;
  for (let x = 408; x <= 720; x += 8) {
    const v = bendScale(x, MITO);
    assert.ok(v > prev, `not rising at x=${x}`);
    prev = v;
  }
});

test('bend: leaves the flat part tangentially, with no kink', () => {
  assert.ok(bendScale(408, MITO) - 1 < 1e-4);
  assert.ok(bendScale(420, MITO) - 1 < 0.002);
});

test('bend reproduces the heights measured on the reference, within 1.5%', () => {
  // [distance from the centre in px, visible height / 430], read off a screenshot
  const measured = [[440, 435], [480, 445], [520, 459], [560, 479], [600, 501], [640, 525], [680, 553], [720, 581]];
  for (const [d, h] of measured) {
    const got = bendScale(d, MITO);
    assert.ok(Math.abs(got - h / 430) < 0.015, `x=${d}: ${got.toFixed(3)} vs ${(h / 430).toFixed(3)}`);
  }
});

test('edgeScale 1 is flat everywhere, and a card that fills the screen has nothing to bend', () => {
  const flat = bendParams({ halfWidth: 720, flat: 407, edgeScale: 1 });
  for (const x of [0, 450, 720]) near(bendScale(x, flat), 1);
  const full = bendParams({ halfWidth: 200, flat: 300, edgeScale: 1.4 });
  for (const x of [0, 100, 200]) near(bendScale(x, full), 1);
});

test('bend strips: linear in x, contiguous to the bit, flat inside the flat zone', () => {
  const spans = stripSpans({ width: 760, step: 4, offset: -380, radius: 1, focal: 1, mode: 'bend', bend: MITO });
  for (let i = 1; i < spans.length; i++) assert.equal(spans[i].dx, spans[i - 1].dx2);
  for (const sp of spans) near(sp.dw, sp.sw, 1e-9); // widths never compressed
  for (const sp of spans.filter((s) => Math.abs(s.dx) < 400)) near(sp.scale, 1);
});

test('bend strips: a card far beyond the screen edge yields none', () => {
  assert.equal(stripSpans({ width: 760, step: 4, offset: 5000, radius: 1, focal: 1, mode: 'bend', bend: MITO }).length, 0);
  assert.equal(stripSpans({ width: 760, step: 4, offset: -5800, radius: 1, focal: 1, mode: 'bend', bend: MITO }).length, 0);
});

/* The reference's motion, measured by sampling the transform every frame: from
   the first frame the card moves at its top speed and the remaining distance
   decays exponentially, tau ≈ 0.22 s (99% of a 787px move in ~1 s), no
   overshoot, no spring. */
test('easeStep: the remaining distance decays by e per tau, exactly, for any frame time', () => {
  near(easeStep(0, 1, 0.22, 0.22), 1 - Math.exp(-1), 1e-12);
  let a = 0;
  for (let i = 0; i < 60; i++) a = easeStep(a, 1, 1 / 60, 0.22);
  near(a, easeStep(0, 1, 1, 0.22), 1e-9);
});

test('easeStep never overshoots and survives a huge frame time', () => {
  let p = 0;
  for (let i = 0; i < 400; i++) {
    p = easeStep(p, 3, 1 / 60, 0.22);
    assert.ok(p <= 3);
  }
  near(p, 3, 1e-6);
  near(easeStep(0, 3, 100, 0.22), 3, 1e-9);
  near(easeStep(5, 3, 0.1, 0.22), 3 + 2 * Math.exp(-0.1 / 0.22), 1e-12); // from the other side too
});

test('easeStep at the reference: 99% of a move in about a second', () => {
  const t99 = -0.22 * Math.log(0.01);
  assert.ok(t99 > 0.95 && t99 < 1.1, `${t99}`);
});
