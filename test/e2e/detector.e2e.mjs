/* "Run detector" (D5): reached only from the ⌘K palette; boxes over what is on
   screen; gone on scroll, Esc or relaunch; a project page works too. */
import assert from 'node:assert/strict';
import test, { after, before, describe } from 'node:test';

import { PROJECTS } from '../../data/projects.js';
import { VIEWPORTS, collectPageErrors, launchBrowser, newPage, startServer } from './harness.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launchBrowser(); });
after(async () => { await browser?.close(); await server?.close(); });

const run = async (page) => {
  await page.keyboard.press('Control+k');
  await page.fill('#cmd-input', 'detector');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.det-tag', { timeout: 4000 });
};
const boxes = (page) => page.$$eval('.det-box', (b) => b.map((e) => e.dataset.c));

describe('detector', () => {
  test('boxes appear over the page, the layer is aria-hidden, the label counts them', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' });
    const errors = collectPageErrors(page);
    try {
      await page.goto(server.base + '/index.html');
      await page.waitForSelector('#hero.is-resolved');
      await run(page);
      assert.equal(await page.$eval('.det-layer', (e) => e.getAttribute('aria-hidden')), 'true');
      const n = (await boxes(page)).length;
      assert.ok(n > 0, 'no boxes on the homepage');
      assert.match(await page.$eval('.det-tag', (e) => e.textContent), new RegExp(`detector decorativo · ${n} `));
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  });

  test('at four places on the homepage it labels itself and never throws', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' });
    const errors = collectPageErrors(page);
    try {
      await page.goto(server.base + '/index.html');
      await page.waitForSelector('#hero.is-resolved');
      for (const y of [0, 0.25, 0.6, 0.9]) {
        await page.evaluate((f) => window.scrollTo({ top: f * (document.documentElement.scrollHeight - innerHeight), behavior: 'instant' }), y);
        await page.waitForTimeout(400);
        await run(page);
        assert.ok(await page.$('.det-tag'), `no label at ${y}`);
      }
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  });

  test('scroll removes it at once; Esc too; a relaunch replaces it', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' });
    try {
      await page.goto(server.base + '/cv.html');
      await run(page);
      await page.evaluate(() => window.scrollBy(0, 300));
      await page.waitForFunction(() => !document.querySelector('.det-layer'));
      await run(page);
      await page.keyboard.press('Escape');
      assert.equal(await page.$('.det-layer'), null);
      await run(page);
      await run(page);
      assert.equal((await page.$$('.det-layer')).length, 1);
    } finally { await page.close(); }
  });

  test('a project page has an entry for it too', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' });
    try {
      const p = PROJECTS.find((x) => x.url.startsWith('projects/'));
      await page.goto(`${server.base}/${p.url}`);
      await run(page);
      assert.ok((await boxes(page)).includes('heading'));
    } finally { await page.close(); }
  });

  test('the TV room is annotated while it shows: tv, clock, lamp', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html');
      await page.waitForSelector('.tv-art');
      await page.waitForTimeout(800);
      await run(page);
      const c = await boxes(page);
      for (const k of ['tv', 'clock', 'lamp']) assert.ok(c.includes(k), `${k} missing: ${c}`);
    } finally { await page.close(); }
  });

  test('it expires by itself after about five seconds', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' });
    try {
      await page.goto(server.base + '/links.html');
      await run(page);
      await page.waitForFunction(() => !document.querySelector('.det-layer'), null, { timeout: 8000 });
    } finally { await page.close(); }
  });
});
