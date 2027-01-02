/* The maths of the project carousel (js/cylinder-carousel.js): a flat middle and
   edges that curve towards the viewer. Pure and DOM-free, so
   test/cylinder.test.mjs can hold the invariants. */

/* Slice a flat card into vertical strips and say where each one lands.
   `offset` is the distance from the centre of the screen to the card's left
   edge. Each span: source x / width in the card, left and right edge on screen
   (from the centre), and the height multiplier at its middle. What is flat is
   one strip; strips wholly beyond the edge of the screen are left out. */
export function stripSpans({ width, step, offset, bend }) {
  const limit = bend.halfWidth + 8;
  const flat = bend.amp ? bend.flat : Infinity;
  const out = [];
  for (let sx = 0, sw; sx < width; sx += sw) {
    const dx = offset + sx;
    sw = Math.min(width - sx, dx >= -flat && dx < flat ? Math.max(step, flat - dx) : step);
    // One number is both this strip's right edge and the next one's left edge,
    // so a renderer that rounds them to device pixels rounds them alike.
    const dx2 = offset + (sx + sw);
    if (dx >= limit || dx2 <= -limit) continue;
    out.push({ sx, sw, dx, dx2, scale: bendScale((dx + dx2) / 2, bend) });
  }
  return out;
}

/* Where a release comes to rest: the nearest card to where the speed it was let
   go at would carry it (`tau` seconds' worth), never more than `maxJump` cards
   from here however hard it was thrown. */
export function momentumTarget(pos, vel, tau = 0.35, maxJump = 3) {
  const carry = Math.max(-maxJump, Math.min(maxJump, vel * tau));
  return Math.round(pos + carry);
}

/* The profile of the reference carousel ("bend"): flat across the centre card
   and its gap, then a hyperbola, so the edges of the screen curve hard while the
   middle stays a straight, undistorted picture. Measured on the real thing (see
   the tests), it depends on the screen x only, and x itself is never stretched.

     scale(x) = 1 + amp · (√(1 + (u / soft)²) − 1),   u = max(0, |x| − flat)

   u ≈ 0 is tangent (no kink where the flat part ends); far out it is a straight
   climb. `edgeScale` is the height multiplier at the screen edge (1.35 on the
   reference): 1 is flat everywhere. `soft` is fixed to 0.367 of the curved
   width, the ratio measured there, so one number drives the whole shape. */
export function bendParams({ halfWidth, flat, edgeScale }) {
  const umax = halfWidth - flat;
  if (umax <= 1 || edgeScale <= 1) return { halfWidth, flat, soft: 1, amp: 0 };
  const soft = 0.367 * umax;
  const k = Math.sqrt(1 + (umax / soft) ** 2) - 1;
  return { halfWidth, flat, soft, amp: (edgeScale - 1) / k };
}

export function bendScale(x, { flat, soft, amp }) {
  const u = Math.max(0, Math.abs(x) - flat);
  return 1 + amp * (Math.sqrt(1 + (u / soft) ** 2) - 1);
}

/* The reference's motion: from the first frame the card moves at top speed and
   the remaining distance decays exponentially (tau ≈ 0.22 s measured: 99% of a
   787px move in about a second). No spring, no overshoot. Exact for any dt. */
export function easeStep(pos, target, dt, tau) {
  return target + (pos - target) * Math.exp(-Math.max(0, dt) / tau);
}
