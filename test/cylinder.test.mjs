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

/* Motion. A drag released at speed has to carry on at that speed and settle on
   a card, not stop dead and ease: the abrupt stop is what reads as cranky. A
   critically damped spring has a closed form, so it is exact for any frame
   time (a slow frame cannot make it overshoot or blow up). */
import { springStep, momentumTarget } from '../js/cylinder.js';

test('springStep: from rest it approaches the target and never overshoots', () => {
  let s = { pos: 0, vel: 0 };
  for (let i = 0; i < 240; i++) {
    s = springStep(s.pos, s.vel, 1, 1 / 60, 9);
    assert.ok(s.pos <= 1 + 1e-12, `overshot at step ${i}`);
  }
  near(s.pos, 1, 1e-6);
  near(s.vel, 0, 1e-6);
});

test('springStep keeps the velocity it was given: a tiny step moves by vel·dt', () => {
  const s = springStep(2, 3, 5, 1e-6, 9);
  near(s.pos, 2 + 3e-6, 1e-9);
  assert.ok(Math.abs(s.vel - 3) < 1e-3);
});

test('springStep is exact: one long step equals many short ones', () => {
  let a = { pos: 0.3, vel: 1.7 };
  for (let i = 0; i < 60; i++) a = springStep(a.pos, a.vel, 4, 1 / 60, 9);
  const b = springStep(0.3, 1.7, 4, 1, 9);
  near(a.pos, b.pos, 1e-9);
  near(a.vel, b.vel, 1e-9);
});

test('springStep survives a huge frame time', () => {
  const s = springStep(0, 50, 3, 10, 9);
  assert.ok(Number.isFinite(s.pos) && Number.isFinite(s.vel));
  near(s.pos, 3, 1e-6);
});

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
