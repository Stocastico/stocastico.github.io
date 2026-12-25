/* The TV intro's frame arithmetic (js/tv-frame.js), at the shapes of window
   that used to break it. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { tvFrame } from '../js/tv-frame.js';
import { ROOM, SCREEN_H, SCREEN_W, SET } from '../js/tv-scene.js';

/* In the TV's own pixels, the zoom's origin being the screen's centre, (410, 260). */
for (const [W, H] of [[768, 1024], [820, 1180], [1024, 1366], [1024, 768], [1440, 900], [2560, 1080], [844, 390]]) {
  test(`${W}×${H}: the set is whole and the room covers the window at the start`, () => {
    const f = tvFrame(0, W, H);
    const x = (v) => W / 2 + f.tx + (v - 410) * f.s;
    const y = (v) => H / 2 + f.ty + (v - 260) * f.s;
    assert.ok(x(SET.left) >= 16 && x(SET.right) <= W - 16, `set from ${x(SET.left).toFixed(0)} to ${x(SET.right).toFixed(0)} in ${W}`);
    assert.ok(x(ROOM.x) <= 0 && x(ROOM.x + ROOM.w) >= W, 'bare wall at a side');
    assert.ok(y(ROOM.y) <= 0 && y(ROOM.y + ROOM.h) >= H, 'bare wall above or below');
  });
}

test('the zoom ends with the screen past every edge of the window', () => {
  for (const [W, H] of [[768, 1024], [1440, 900], [2560, 1080]]) {
    const f = tvFrame(1, W, H);
    assert.ok(SCREEN_W * f.s >= W && SCREEN_H * f.s >= H, `${W}×${H}`);
  }
});

test('the zoom ends centred, with the screen past the window and the TV gone', () => {
  const f = tvFrame(1, 1440, 900);
  assert.equal(f.tx, 0);
  assert.equal(f.hs, 1);
  assert.equal(f.tvOpacity, 0);
  assert.equal(f.hideNav, false);
});
