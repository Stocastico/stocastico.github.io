/* The maths behind the project carousel (js/cylinder.js). Pure functions, so the
   invariants that make it look like a curve and not a mess are checked here
   without a browser. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stripSpans, bendParams, bendScale, easeStep, momentumTarget } from '../js/cylinder.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

/* Where a release settles: the nearest card to where its speed would carry it. */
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
test('a strip\'s right edge is exactly the next strip\'s left edge, and they tile the card', () => {
  const bend = bendParams({ halfWidth: 720, flat: 400, edgeScale: 1.35 });
  for (const offset of [-300, -299.5, -123.25, 0.1, 17.3]) {
    const spans = stripSpans({ width: 700, step: 4, offset, bend });
    assert.equal(spans[0].sx, 0);
    for (let i = 1; i < spans.length; i++) {
      assert.equal(spans[i].dx, spans[i - 1].dx2, `gap at strip ${i}, offset ${offset}`);
      near(spans[i].sx, spans[i - 1].sx + spans[i - 1].sw);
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
  const spans = stripSpans({ width: 760, step: 4, offset: -380, bend: MITO });
  for (let i = 1; i < spans.length; i++) assert.equal(spans[i].dx, spans[i - 1].dx2);
  for (const sp of spans) near(sp.dx2 - sp.dx, sp.sw, 1e-9); // widths never compressed
  for (const sp of spans.filter((s) => Math.abs(s.dx) < 400)) near(sp.scale, 1);
});

test('bend strips: a card far beyond the screen edge yields none', () => {
  assert.equal(stripSpans({ width: 760, step: 4, offset: 5000, bend: MITO }).length, 0);
  assert.equal(stripSpans({ width: 760, step: 4, offset: -5800, bend: MITO }).length, 0);
});

/* Every strip is a drawImage, per card and per frame. */
test('what is flat is one strip: the centre card, and everything where nothing bends', () => {
  const centre = stripSpans({ width: 760, step: 2, offset: -380, bend: MITO });
  assert.deepEqual(centre, [{ sx: 0, sw: 760, dx: -380, dx2: 380, scale: 1 }]);
  const phone = bendParams({ halfWidth: 195, flat: 300, edgeScale: 1 });
  assert.equal(stripSpans({ width: 289, step: 2, offset: 120, bend: phone }).length, 1);
  const beside = stripSpans({ width: 760, step: 2, offset: 300, bend: MITO });
  assert.equal(beside[0].dx2, 407, 'the flat part of a card that leaves the centre');
  assert.ok(beside.length > 100, 'the curved part is still cut finely');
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

/* requestAnimationFrame passes the time its frame began, which can be before the
   input that asked for it. */
test('easeStep: a frame that began before the move was asked for does not go backwards', () => {
  assert.equal(easeStep(0, 1, -0.01, 0.22), 0);
});

test('easeStep at the reference: 99% of a move in about a second', () => {
  const t99 = -0.22 * Math.log(0.01);
  assert.ok(t99 > 0.95 && t99 < 1.1, `${t99}`);
});
