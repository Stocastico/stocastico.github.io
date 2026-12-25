/* The two photographs of the TV intro and the numbers measured on them
   (js/tv-scene.js). A new photograph with old numbers fails here. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ROOM_PHOTO, TV_PHOTO } from '../js/tv-scene.js';

/* Width and height from a WebP header (lossy, lossless or extended). */
function webpSize(file) {
  const b = readFileSync(new URL(`../public${file}`, import.meta.url));
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  if (kind === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  const n = b.readUInt32LE(21);
  return { w: 1 + (n & 0x3fff), h: 1 + ((n >> 14) & 0x3fff) };
}

for (const [name, photo] of [['room', ROOM_PHOTO], ['set', TV_PHOTO]]) {
  test(`the ${name} photograph is the size its numbers were measured on`, () => {
    assert.deepEqual(webpSize(photo.src), { w: photo.w, h: photo.h });
  });
}

test('every measured point is inside its photograph', () => {
  const inside = (p, x, y) => assert.ok(x >= 0 && x <= p.w && y >= 0 && y <= p.h, `${x},${y}`);
  const { screen, knobs } = TV_PHOTO;
  inside(TV_PHOTO, screen.x, screen.y);
  inside(TV_PHOTO, screen.x + screen.w, screen.y + screen.h);
  for (const k of Object.values(knobs)) { inside(TV_PHOTO, k.x - k.r, k.y - k.r); inside(TV_PHOTO, k.x + k.r, k.y + k.r); }
  const { clock, stand } = ROOM_PHOTO;
  inside(ROOM_PHOTO, clock.x - clock.r, clock.y - clock.r);
  inside(ROOM_PHOTO, stand.x - stand.w / 2, stand.y);
  inside(ROOM_PHOTO, stand.x + stand.w / 2, ROOM_PHOTO.boardY);
});
