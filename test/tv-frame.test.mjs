/* The TV intro's frame arithmetic (js/tv-frame.js), at the shapes of window
   that used to break it. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { homography, project, tvFrame } from '../js/tv-frame.js';
import { PHOTO } from '../js/tv-scene.js';

const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);
const corners = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

test('homography: takes each corner of one quad to the other', () => {
  const from = corners(0, 0, 640, 590);
  const to = [[10, 20], [250, 28], [250, 251], [10, 239]];
  const m = homography(from, to);
  from.forEach((p, i) => project(m, p).forEach((v, j) => near(v, to[i][j])));
});

for (const [W, H] of [[768, 1024], [820, 1180], [1024, 1366], [1024, 768], [1440, 900], [2560, 1080], [844, 390]]) {
  test(`${W}×${H}: at the start the photograph covers the window, the set's screen inside it`, () => {
    const f = tvFrame(0, W, H);
    assert.ok(f.x <= 0.5 && f.x + PHOTO.w * f.s >= W - 0.5, 'bare at a side');
    assert.ok(f.y <= 0.5 && f.y + PHOTO.h * f.s >= H - 0.5, 'bare above or below');
    for (const [qx, qy] of PHOTO.screen) {
      const x = f.x + qx * f.s;
      const y = f.y + qy * f.s;
      assert.ok(x > 16 && x < W - 16 && y > 16 && y < H - 16, `corner at ${x},${y}`);
    }
  });

  test(`${W}×${H}: the hero's middle lands on the glass, corner for corner`, () => {
    const f = tvFrame(0, W, H);
    const { w, h } = f.region;
    corners((W - w) / 2, (H - h) / 2, w, h).forEach((p, i) => {
      const [x, y] = project(f.hero, p);
      near(x, f.x + PHOTO.screen[i][0] * f.s, 0.1);
      near(y, f.y + PHOTO.screen[i][1] * f.s, 0.1);
    });
    /* The clip is the glass's region, outside the hero's box where the glass is
       taller: the snow has to reach it. */
    near(f.clip.x, (W - w) / 2, 1);
    near(f.clip.y, (H - h) / 2, 1);
  });

  test(`${W}×${H}: at the end the hero is untouched and the photograph gone`, () => {
    const f = tvFrame(1, W, H);
    for (const p of corners(0, 0, W, H)) project(f.hero, p).forEach((v, i) => near(v, p[i], 0.1));
    assert.ok(f.clip.x <= 0.5 && f.clip.y <= 0.5, 'the hero is still cut');
    assert.equal(f.tvOpacity, 0);
    assert.equal(f.hideNav, false);
  });
}

/* The name leaves air on both sides of the screen it opens on. The hero's
   content is the window less its gutters, 1180px at most; a very wide window's
   empty sides must not shrink it. */
for (const [W, H] of [[1280, 720], [1440, 900], [1920, 1080], [2560, 1080]]) {
  test(`${W}×${H}: on the set the name is well inside the glass`, () => {
    const share = Math.min(1180, W - 2 * 64) / tvFrame(0, W, H).region.w;
    assert.ok(share > 0.65 && share < 0.8, `the name takes ${share.toFixed(2)} of the glass`);
  });
}
