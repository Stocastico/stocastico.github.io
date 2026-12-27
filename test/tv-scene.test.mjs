/* The TV intro's photograph and the numbers measured on it (js/tv-scene.js),
   and the credit it is shown with. A new photograph with old numbers fails. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PHOTO } from '../js/tv-scene.js';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url));
const CREDIT = 'https://unsplash.com/photos/living-room-with-vintage-television-and-orange-curtains-UFb9vfOm170';

/* Width and height from a lossy WebP header. */
test('the photograph is the size its numbers were measured on', () => {
  const b = read(`public${PHOTO.src}`);
  assert.equal(b.toString('latin1', 12, 16), 'VP8 ');
  assert.deepEqual({ w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff }, { w: PHOTO.w, h: PHOTO.h });
});

test('the glass is four corners inside the photograph, clockwise from the top left', () => {
  const [tl, tr, br, bl] = PHOTO.screen;
  for (const [x, y] of PHOTO.screen) assert.ok(x > 0 && x < PHOTO.w && y > 0 && y < PHOTO.h, `${x},${y}`);
  assert.ok(tl[0] < tr[0] && bl[0] < br[0] && tl[1] < bl[1] && tr[1] < br[1]);
});

test('the photographer is credited on the home page and left out of the content licence', () => {
  assert.ok(read('index.html').toString().split('class="site-footer"')[1].includes(CREDIT));
  const licence = read('LICENSE-CONTENT.md').toString();
  assert.match(licence.split('### What it does not cover')[1], /tv-room\.webp[\s\S]{0,200}mdreza jalali/);
});
