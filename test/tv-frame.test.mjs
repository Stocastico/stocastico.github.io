/* The TV intro's frame arithmetic (js/tv-frame.js), at the shapes of window
   that used to break it. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { tvFrame } from '../js/tv-frame.js';

/* In the TV's own pixels, from the screen's centre: the set runs from -410 to
   +590, the room photograph from -1645 to +1432 and -786 to +1139. */
for (const [W, H] of [[768, 1024], [820, 1180], [1024, 1366], [1024, 768], [1440, 900], [2560, 1080], [844, 390]]) {
  test(`${W}×${H}: the set is whole and the room covers the window at the start`, () => {
    const f = tvFrame(0, W, H);
    const left = W / 2 + f.tx - 410 * f.s;
    const right = W / 2 + f.tx + 590 * f.s;
    assert.ok(left >= 16 && right <= W - 16, `set from ${left.toFixed(0)} to ${right.toFixed(0)} in ${W}`);
    assert.ok(W / 2 + f.tx - 1645 * f.s <= 0 && W / 2 + f.tx + 1432 * f.s >= W, 'bare wall at a side');
    assert.ok(H / 2 + f.ty - 786 * f.s <= 0 && H / 2 + f.ty + 1139 * f.s >= H, 'bare wall above or below');
  });
}

test('the zoom ends centred, with the screen past the window and the TV gone', () => {
  const f = tvFrame(1, 1440, 900);
  assert.equal(f.tx, 0);
  assert.equal(f.hs, 1);
  assert.equal(f.tvOpacity, 0);
  assert.equal(f.hideNav, false);
});
