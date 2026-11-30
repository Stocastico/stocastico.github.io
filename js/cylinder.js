/* Cylinder geometry for the project carousel (see js/cylinder-carousel.js).

   The viewer stands on the axis of a cylinder and the cards are pasted on the
   inside of it. A point at arc length s from straight ahead is at angle
   θ = s / R; a flat screen at focal distance f shows it at x = f·tan θ, and
   its height is stretched by 1 / cos θ (it is the same distance away as the
   centre but the screen is not perpendicular to it). That is the whole effect:
   the edges of a card bend away from the centre, the way the review's
   reference does, and nothing is rotated, because a rotated rectangle is a
   trapezoid and this is a curve.

   Pure and DOM-free so test/cylinder.test.mjs can hold the invariants. */

/* Never project past this angle: tan blows up at 90° and a strip that wide on
   screen is noise. ~63° keeps the outermost visible strip about two and a half
   times taller than the centre. */
export const MAX_ANGLE = 1.1;

const clampAngle = (theta) => Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, theta));

/* Screen x (from the centre) of the point at arc length s.
   'tan' is the true rectilinear view (x = f·tan θ): side cards fatten.
   'equidistant' (x = f·θ) keeps widths and gaps close to flat while the
   height still grows, which is what the reference looks like. */
export function cylinderX(s, radius, focal, mode = 'tan') {
  const theta = clampAngle(s / radius);
  return mode === 'equidistant' ? focal * theta : focal * Math.tan(theta);
}

/* The inverse: the arc length that lands at screen x. Lets the backdrop band
   be drawn column by column from the screen side. */
export function cylinderS(x, radius, focal, mode = 'tan') {
  const theta = mode === 'equidistant' ? x / focal : Math.atan(x / focal);
  return clampAngle(theta) * radius;
}

/* Height multiplier of the point at arc length s. */
export function cylinderScale(s, radius) {
  return 1 / Math.cos(clampAngle(s / radius));
}

/* Slice a flat card into vertical strips and say where each one lands.
   `offset` is the arc length from straight ahead to the card's left edge.
   Each span: source x / width in the card, destination x (from the centre) /
   right edge / width on screen, and the height multiplier at its middle. Strips that lie
   wholly beyond the visible arc are left out. */
export function stripSpans({ width, step, offset, radius, focal, mode = 'tan' }) {
  const limit = radius * MAX_ANGLE;
  const out = [];
  let prev = null; // the previous strip's right edge, handed on unchanged
  for (let sx = 0; sx < width; sx += step) {
    const sw = Math.min(step, width - sx);
    const s1 = offset + sx;
    const s2 = s1 + sw;
    if (s1 >= limit || s2 <= -limit) {
      prev = null;
      continue;
    }
    // One number is both this strip's right edge and the next one's left edge,
    // so a renderer that rounds them to device pixels rounds them alike.
    const x1 = prev ?? cylinderX(s1, radius, focal, mode);
    const x2 = cylinderX(s2, radius, focal, mode);
    out.push({ sx, sw, dx: x1, dx2: x2, dw: x2 - x1, scale: cylinderScale((s1 + s2) / 2, radius) });
    prev = x2;
  }
  return out;
}

/* Where the carousel comes to rest. `position` is in item units (2.0 = item 2
   dead centre); `velocity` is items per frame-ish, and a flick moves the
   target by up to 0.6 of an item so a quick throw lands on the next card
   rather than falling back. A looping carousel (`wrap`) has no ends to clamp
   to: the result is a whole number that the caller reduces modulo `count`. */
export function snapTarget(position, velocity, count, wrap = false) {
  const flick = Math.max(-1, Math.min(1, velocity)) * 0.6;
  const target = Math.round(position + flick);
  return wrap ? target : Math.max(0, Math.min(count - 1, target));
}

/* One step of a critically damped spring pulling `pos` toward `target`, with
   the velocity it already has (items per second). The closed form is exact for
   any dt, so a slow frame cannot make it overshoot or blow up, and splitting a
   second into 60 steps or taking it in one lands in the same place.
   x(t) = target + (A + B·t)·e^(−ωt), A = pos − target, B = vel + ω·A. */
export function springStep(pos, vel, target, dt, omega) {
  const a = pos - target;
  const b = vel + omega * a;
  const e = Math.exp(-omega * dt);
  return { pos: target + (a + b * dt) * e, vel: (b - omega * (a + b * dt)) * e };
}

/* Where a release comes to rest: the nearest card to where the speed it was let
   go at would carry it (`tau` seconds' worth), never more than `maxJump` cards
   from here however hard it was thrown. */
export function momentumTarget(pos, vel, tau = 0.35, maxJump = 3) {
  const carry = Math.max(-maxJump, Math.min(maxJump, vel * tau));
  return Math.round(pos + carry);
}
