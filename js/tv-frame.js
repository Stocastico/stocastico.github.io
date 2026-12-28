/* The arithmetic of the TV intro (js/tv-intro.js), apart so Node can test it:
   that module imports its stylesheet. */
import { PHOTO } from './tv-scene.js';

const Q = PHOTO.screen;
const mean = (i) => Q.reduce((t, p) => t + p[i], 0) / 4;
const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/* The glass as the upright rectangle it would be, seen head on. */
export const SCREEN = {
  cx: mean(0),
  cy: mean(1),
  w: (len(Q[0], Q[1]) + len(Q[3], Q[2])) / 2,
  h: (len(Q[0], Q[3]) + len(Q[1], Q[2])) / 2,
};
const UPRIGHT = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
  .map(([i, j]) => [SCREEN.cx + (i * SCREEN.w) / 2, SCREEN.cy + (j * SCREEN.h) / 2]);

/* How much of the glass's width the name takes on the first screen; the other
   two are the hero's, in css/styles.css. */
const NAME_SHARE = 0.76;
const CONTAINER = 1180;
const GUTTER = 64;

export const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => x * x * (3 - 2 * x);
const mix = (a, b, k) => a + (b - a) * k;

/* The projective map that takes four points to four others, as the 3×3 matrix
   [a b c, d e f, g h 1] row by row. Gaussian elimination on its eight unknowns. */
export function homography(from, to) {
  const A = from.flatMap(([x, y], i) => {
    const [u, v] = to[i];
    return [[x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]];
  });
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  return [...A.map((row, i) => row[8] / row[i]), 1];
}

export function project(m, [x, y]) {
  const d = m[6] * x + m[7] * y + m[8];
  return [(m[0] * x + m[1] * y + m[2]) / d, (m[3] * x + m[4] * y + m[5]) / d];
}

/* For an element at 0,0 with transform-origin 0 0. */
export const matrix3d = (m) =>
  `matrix3d(${m[0]},${m[3]},0,${m[6]},${m[1]},${m[4]},0,${m[7]},0,0,1,0,${m[2]},${m[5]},0,${m[8]})`;

/* Everything about one frame, as numbers. Pure, so the arithmetic is unit
   tested: p is scroll progress through the intro, 0..1; W×H is the stage. */
export function tvFrame(p, W, H) {
  const s0 = Math.max(W / PHOTO.w, H / PHOTO.h);              /* photograph covers the window */
  const S = Math.max(W / SCREEN.w, H / SCREEN.h) * 1.03;      /* glass covers the window */
  const k = smooth(Math.min(1, p / 0.85));
  const s = s0 * Math.pow(S / s0, k);
  /* The glass's middle goes from where the centred photograph has it to the
     window's middle. (x, y) is the photograph's top left corner. */
  const x = mix(W / 2 + (SCREEN.cx - PHOTO.w / 2) * s0, W / 2, k) - SCREEN.cx * s;
  const y = mix(H / 2 + (SCREEN.cy - PHOTO.h / 2) * s0, H / 2, k) - SCREEN.cy * s;
  /* The glass, straightening as the zoom goes: the hero ends upright. */
  const quad = Q.map((c, i) => [mix(c[0], UPRIGHT[i][0], k), mix(c[1], UPRIGHT[i][1], k)]);
  /* The hero is fitted inside the glass, never past full size. Its sides are
     empty ground, so at the start what is fitted is the name (the window less
     its gutters, at most the container), with air left on both sides. */
  const name = Math.min(CONTAINER, W - 2 * GUTTER);
  const wide = mix(name / NAME_SHARE, W, k);
  const hs = Math.min(1, (SCREEN.w * s) / wide, (SCREEN.h * s) / H);
  /* The part of the hero, in its own pixels and about its middle, that the
     glass shows. */
  const w = (SCREEN.w * s) / hs;
  const h = (SCREEN.h * s) / hs;
  const [l, t] = [(W - w) / 2, (H - h) / 2];
  return {
    s, x, y, quad,
    region: { w, h },
    hero: homography([[l, t], [l + w, t], [l + w, t + h], [l, t + h]], quad.map(([qx, qy]) => [x + qx * s, y + qy * s])),
    /* Insets that cut the hero to that part; negative where the glass is taller
       than the hero, so the snow, which overflows it, fills the glass. */
    clip: { x: l, y: t },
    radius: (PHOTO.radius * s) / hs * (1 - k),
    /* The navbar stays hidden until the TV has gone. */
    hideNav: p < 0.75,
    /* Gone before the photograph is magnified past what it holds. */
    tvOpacity: 1 - clamp01((p - 0.45) / 0.25),
    scan: 1 - clamp01((p - 0.55) / 0.25),
  };
}
