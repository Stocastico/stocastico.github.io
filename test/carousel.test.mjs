/* The homepage's project carousel (js/cylinder-carousel.js).

   The geometry has its own tests (test/cylinder.test.mjs) and the browser
   behaviour lives in test/e2e/carousel.e2e.mjs. What is checked here is the
   part that can be answered by reading files: which projects reach the
   carousel, that the no-JS fallback ships every one of them, and that the
   module stays off every page that has no carousel. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { carouselItems, thumbUrl } from '../js/render-cards.js';
import { PROJECTS } from '../data/projects.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('carouselItems: every project but those marked carousel: false, personal ones included, in the data order', () => {
  const items = carouselItems(PROJECTS);
  assert.deepEqual(items.map((i) => i.id), PROJECTS.filter((p) => p.carousel !== false).map((p) => p.id));
  /* The carousel loops, so the oldest project sits left of the newest on
     arrival: AVATecH's thumbnail was the first thing seen beside the newest
     work (review of #188). It stays on projects.html and in the no-JS row. */
  assert.ok(!items.some((i) => i.id === 'avatech'), 'AVATecH is back in the homepage carousel');
  assert.ok(items.length >= PROJECTS.length - 2, 'the carousel left out more than two projects: it is "selected", not "sparse"');
  assert.ok(items.some((i) => i.kind === 'personal'), 'a personal project should be in the carousel');
  assert.ok(items.some((i) => i.kind === 'work'));
});

test('carouselItems: root-absolute urls (the page is /, the project pages are not), and a thumbnail that exists', () => {
  for (const it of carouselItems(PROJECTS)) {
    assert.ok(it.url.startsWith('/'), `${it.id}: ${it.url} is not root-absolute`);
    assert.ok(!it.url.startsWith('//'), `${it.id}: ${it.url} looks protocol-relative`);
    assert.ok(fs.existsSync(path.join(ROOT, 'public', it.img)), `${it.id}: ${it.img} is not in public/`);
  }
  const off = carouselItems(PROJECTS).find((i) => i.id === 'donostia-dataviz');
  assert.equal(off.url, '/donostia-dataviz/', 'an off-site entry keeps its own path');
});

test('carouselItems: carries what the caption and the frame draw, as strings', () => {
  for (const it of carouselItems(PROJECTS)) {
    assert.equal(typeof it.title, 'string');
    assert.ok(it.title.length > 0);
    assert.equal(typeof it.year, 'string');
    assert.ok(['work', 'personal'].includes(it.kind));
    assert.equal(it.img, thumbUrl(PROJECTS.find((p) => p.id === it.id)));
  }
});

test('carouselItems: an entry with no picture is left out rather than drawn blank', () => {
  const items = carouselItems([
    { id: 'a', kind: 'work', title: 'A', year: '2024', url: 'projects/a.html', bg: 'img/projects/a.jpg' },
    { id: 'b', kind: 'work', title: 'B', year: '2024', url: 'projects/b.html' },
  ]);
  assert.deepEqual(items.map((i) => i.id), ['a']);
  assert.deepEqual(carouselItems(undefined), []);
  assert.deepEqual(carouselItems([
    { id: 'c', kind: 'work', title: 'C', year: '2024', url: 'projects/c.html', bg: 'img/projects/c.jpg', carousel: false },
  ]), []);
});

/* ── the page ─────────────────────────────────────────────────────── */

const indexBlock = () => {
  const html = read('index.html');
  const a = html.indexOf('<!-- generated:project-cards -->');
  const b = html.indexOf('<!-- /generated:project-cards -->');
  assert.ok(a !== -1 && b > a, 'index.html: project-cards markers missing');
  return html.slice(a, b);
};

test('index.html: the no-JS fallback holds every project, including the personal ones', () => {
  const block = indexBlock();
  for (const p of PROJECTS) {
    assert.ok(block.includes(p.title.replace(/&/g, '&amp;')) || block.includes(p.title), `fallback is missing "${p.id}"`);
    assert.ok(block.includes(`href="${p.url}"`), `fallback does not link "${p.id}" (${p.url})`);
  }
});

test('index.html: the cards sit inside the carousel host, which is what the script finds', () => {
  const html = read('index.html');
  const host = html.indexOf('id="projects-carousel"');
  const marker = html.indexOf('<!-- generated:project-cards -->');
  const close = html.indexOf('<!-- /generated:project-cards -->');
  assert.ok(host !== -1, 'index.html has no #projects-carousel');
  assert.ok(host < marker && marker < close, 'the generated cards are not inside #projects-carousel');
  assert.equal((html.match(/id="projects-carousel"/g) || []).length, 1);
  assert.ok(!html.includes('id="projects-grid"'), 'the homepage still has a #projects-grid; the carousel replaced it');
});

test('index.html: the section copy no longer describes the old three random work cards', () => {
  const html = read('index.html');
  const sec = html.slice(html.indexOf('id="projects"'), html.indexOf('id="places"'));
  assert.doesNotMatch(sec, /picked at random|Three projects|random/i);
  assert.doesNotMatch(sec, /work only|kind: 'work'/i, 'a comment still says the homepage is work only');
  assert.match(sec, /<p class="section-subtitle">[^<]*projects/i, 'the subtitle should say what the carousel holds');
  assert.match(sec, /href="projects\.html"/, 'the full list must stay linked from the section');
});

/* ── the bundle ───────────────────────────────────────────────────── */

test('main.js loads the carousel lazily, gated on its element, and tears it down', () => {
  const src = read('js/main.js');
  assert.doesNotMatch(src, /^import[^\n]*cylinder-carousel/m, 'a static import puts the carousel on every page');
  assert.match(src, /getElementById\('projects-carousel'\)/);
  assert.match(src, /import\('\.\/cylinder-carousel\.js'\)/);
  assert.match(src, /import\('\.\.\/data\/projects\.js'\)/);
  assert.match(src, /new CylinderCarousel\(/);
  assert.match(src, /\.destroy\(\)/, 'the carousel is never destroyed on pagehide');
});

test('main.js no longer shuffles three work projects onto the homepage', () => {
  const src = read('js/main.js');
  assert.doesNotMatch(src, /homepageProjects/);
  assert.doesNotMatch(src, /PROJECTS_MAX_HOMEPAGE/);
  assert.doesNotMatch(src, /Math\.random\(\)/, 'the homepage is deterministic now: newest first');
});

test('the carousel module honours reduced motion and cleans up after itself', () => {
  const src = read('js/cylinder-carousel.js');
  assert.match(src, /prefers-reduced-motion: reduce/);
  assert.match(src, /destroy\(\)/);
  assert.match(src, /removeEventListener/);
  assert.match(src, /clearInterval/);
});

test('index.html: the fallback cards are visible without a scroll observer (no reveal attributes)', () => {
  assert.doesNotMatch(indexBlock(), /data-animate/);
});
