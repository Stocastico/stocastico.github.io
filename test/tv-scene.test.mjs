/* The TV intro's photograph and the numbers measured on it (js/tv-scene.js),
   and the credit it is shown with. A new photograph with old numbers fails. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import test from 'node:test';
import sharp from 'sharp';
import { PHOTO } from '../js/tv-scene.js';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url));
const CREDIT = 'https://unsplash.com/photos/living-room-with-vintage-television-and-orange-curtains-UFb9vfOm170';

for (const [name, file] of [['room', PHOTO.room], ['close-up', PHOTO.detail]]) {
  test(`the ${name} file is an AVIF of the size js/tv-scene.js says, and no heavier than 130 KB`, async () => {
    const b = read(`public${file.src}`);
    assert.equal(b.toString('latin1', 4, 12), 'ftypavif');
    const { width, height } = await sharp(b).metadata();
    assert.deepEqual({ w: width, h: height }, { w: file.pw, h: file.ph });
    assert.ok(b.length <= 130 * 1024, `${Math.round(b.length / 1024)} KB`);
  });
}

test('the page preloads the room the intro shows', () => {
  const [link] = read('index.html').toString().match(/<link rel="preload" href="\/img\/[^>]*>/);
  assert.ok(link.includes(`href="${PHOTO.room.src}"`) && link.includes('type="image/avif"'), link);
});

test('the close-up is sharper than the room, has its shape, and surrounds the glass', () => {
  const { detail: d, room, screen } = PHOTO;
  assert.ok(d.pw / d.w > (room.pw / PHOTO.w) * 1.5, 'no sharper than the room');
  assert.ok(Math.abs(d.pw / d.w - d.ph / d.h) < 0.001, 'stretched');
  const wide = (screen[1][0] - screen[0][0]) / 2;
  for (const [x, y] of screen) assert.ok(x - d.x > wide && d.x + d.w - x > wide && y - d.y > wide && d.y + d.h - y > wide, `${x},${y}`);
});

test('nothing heavy is deployed by accident: public/ is copied as it is', () => {
  const dir = new URL('../public/', import.meta.url);
  for (const f of readdirSync(dir, { recursive: true })) {
    const s = statSync(new URL(f.replaceAll(' ', '%20'), dir));
    assert.ok(s.isDirectory() || s.size <= 1024 * 1024, `public/${f}: ${Math.round(s.size / 1024)} KB`);
  }
});

test('the glass is four corners inside the photograph, clockwise from the top left', () => {
  const [tl, tr, br, bl] = PHOTO.screen;
  for (const [x, y] of PHOTO.screen) assert.ok(x > 0 && x < PHOTO.w && y > 0 && y < PHOTO.h, `${x},${y}`);
  assert.ok(tl[0] < tr[0] && bl[0] < br[0] && tl[1] < bl[1] && tr[1] < br[1]);
});

test('the photographer is credited on the home page and left out of the content licence', () => {
  assert.ok(read('index.html').toString().split('class="site-footer"')[1].includes(CREDIT));
  const licence = read('LICENSE-CONTENT.md').toString();
  assert.match(licence.split('### What it does not cover')[1], /tv-room\.avif[\s\S]{0,200}mdreza jalali/);
});

/* The original is a high-ISO frame; unfiltered, its grain is what the zoom
   magnifies. Measured as what a 3×3 median takes away from the plain wall
   right of the set. */
for (const [name, file, at] of [
  ['room', PHOTO.room, { left: 1300, top: 560, width: 80, height: 80 }],
  ['close-up', PHOTO.detail, { left: 1200, top: 300, width: 150, height: 150 }],
]) {
  test(`the ${name} file is denoised`, async () => {
    const cut = () => sharp(read(`public${file.src}`)).extract(at).greyscale();
    const [a, b] = await Promise.all([cut().raw().toBuffer(), cut().median(3).raw().toBuffer()]);
    const grain = Math.sqrt(a.reduce((t, v, i) => t + (v - b[i]) ** 2, 0) / a.length);
    assert.ok(grain < 3, `grain ${grain.toFixed(1)}`);
  });
}
