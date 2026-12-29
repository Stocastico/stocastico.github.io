/* Failure modes and work outside the viewport: the audited production build. */
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { VIEWPORTS, launchBrowser, newPage, startServer } from './harness.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launchBrowser(); });
after(async () => { await browser?.close(); await server?.close(); });

const open = async (setup = () => {}) => {
  const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
  await setup(page);
  await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
  return page;
};

test('a failed shared JS fetch leaves all server-rendered content visible', async () => {
  const page = await open((p) => p.route('**/assets/main-*.js', (r) => r.abort()));
  try {
    assert.equal(await page.$$eval('[data-animate]', (els) =>
      els.filter((e) => +getComputedStyle(e).opacity < 0.99).length), 0);
    assert.equal(await page.$eval('#projects-carousel', (e) => getComputedStyle(e).overflowX), 'auto');
  } finally { await page.close(); }
});

test('a failed room photograph restores the full hero, not the cropped inset', async () => {
  const page = await open((p) => p.route('**/img/tv-room.webp', (r) => r.abort()));
  try {
    await page.waitForFunction(() => !document.querySelector('.tv-pin') &&
      document.documentElement.classList.contains('tv-fallback'), null, { timeout: 6000 });
    const hero = await page.$eval('#hero', (e) => ({ w: e.getBoundingClientRect().width, vw: innerWidth, transform: e.style.transform }));
    assert.equal(hero.w, hero.vw);
    assert.equal(hero.transform, '');
    assert.equal(await page.locator('.tv-detail').count(), 0);
  } finally { await page.close(); }
});

test('skip intro is a native keyboard control and moves focus to the hero', async () => {
  const page = await open();
  try {
    const hint = page.getByRole('button', { name: /skip intro/i });
    await hint.waitFor();
    await hint.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement?.id === 'hero' &&
      getComputedStyle(document.querySelector('.tv-art')).opacity === '0' &&
      document.querySelector('#hero').style.transform === 'none');
    assert.equal(await page.$eval('#hero', (e) => e.style.transform), 'none');
  } finally { await page.close(); }
});

test('project enhancement and thumbnails wait until the visitor approaches the section', async () => {
  const requests = [];
  const page = await open((p) => { p.on('request', (r) => requests.push(r.url())); });
  try {
    assert.equal(requests.filter((u) => /\/assets\/cylinder-carousel-/.test(u)).length, 0);
    assert.equal(requests.filter((u) => /\/img\/thumbs\//.test(u)).length, 0);
    await page.evaluate(() => document.querySelector('#projects').scrollIntoView({ behavior: 'instant' }));
    await page.waitForSelector('#projects-carousel.cyl canvas');
    assert.ok(requests.some((u) => /\/assets\/cylinder-carousel-/.test(u)));
    assert.ok(requests.some((u) => /\/img\/thumbs\//.test(u)));
  } finally { await page.close(); }
});

test('TV frame stops changing after zoom, and repaints on return', async () => {
  const page = await open();
  try {
    await page.waitForSelector('.tv-stage');
    await page.waitForSelector('#hero.is-resolved');
    await page.evaluate(() => scrollTo({ top: +document.documentElement.dataset.homeTop + 50, behavior: 'instant' }));
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      window.tvMutations = 0;
      new MutationObserver((records) => { window.tvMutations += records.length; })
        .observe(document.querySelector('.tv-stage'), { attributes: true, attributeFilter: ['style'] });
    });
    await page.evaluate(() => scrollTo({ top: scrollY + 1200, behavior: 'instant' }));
    await page.waitForTimeout(300);
    // HeroGrid can update its own canvas, but the stage geometry must not be written.
    assert.equal(await page.evaluate(() => window.tvMutations), 0);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForFunction(() => document.querySelector('.tv-stage').style.getPropertyValue('--tv-o') === '1');
  } finally { await page.close(); }
});

test('the recent years shortcut works from the keyboard without unpinning the career', async () => {
  const page = await open();
  try {
    await page.evaluate(() => document.querySelector('#career').scrollIntoView({ behavior: 'instant' }));
    const jump = page.getByRole('button', { name: /jump to recent years/i });
    await jump.waitFor();
    await jump.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => Number(document.querySelector('.edit-playhead')?.dataset.year) >= 2023);
    assert.equal(await jump.evaluate((e) => e === document.activeElement), true);
    assert.equal(await page.$eval('.edit-stage', (e) => getComputedStyle(e).position), 'sticky');
  } finally { await page.close(); }
});

test('HeroGrid stops drawing bursts off screen, and resumes on return', async () => {
  const page = await open((p) => p.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.clearRect;
    window.heroDraws = 0;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.id === 'field-canvas') window.heroDraws++;
      return original.apply(this, args);
    };
  }));
  try {
    await page.waitForSelector('#hero.is-resolved');
    await page.evaluate(() => document.querySelector('#contact').scrollIntoView({ behavior: 'instant' }));
    await page.waitForTimeout(500);
    const before = await page.evaluate(() => window.heroDraws);
    await page.waitForTimeout(10500);
    assert.equal(await page.evaluate(() => window.heroDraws), before);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForFunction((n) => window.heroDraws > n, before);
  } finally { await page.close(); }
});
