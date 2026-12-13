/* ───────────────────────────────────────────────────────────────────────────
   ssr-adopt.e2e.mjs — server-rendered sections are adopted, not re-rendered.

   generate-cards bakes the CV, the project grid, the publication list, the
   UNESCO accordion and the blogroll into their pages, and a drift test holds
   that markup to the builders. The client used to fetch the data anyway and
   replace each section with an identical copy. On a slow connection that is a
   visible blink: the served content fades in, then is swapped for fresh nodes
   at opacity 0 that fade in again (measured with the data chunk 600ms late:
   fully visible at 570ms, gone at 690ms, back at 1186ms). It also moved
   Largest Contentful Paint to the copy, and downloaded data nothing needed.

   What is checked: the first child of each section is the very node the HTML
   served, and the page did not fetch the section's data chunk.
   ─────────────────────────────────────────────────────────────────────────── */
import assert from 'node:assert/strict';
import test, { after, before, describe } from 'node:test';

import { VIEWPORTS, launchBrowser, newPage, startServer } from './harness.mjs';

let server, browser;
before(async () => {
  server = await startServer();
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  await server?.close();
});

const CASES = [
  { page: '/cv.html', sel: ['#cv-timeline', '#cv-skills'], chunk: /\/assets\/cv-[\w-]+\.js$/ },
  { page: '/projects.html', sel: ['#projects-grid'], chunk: /\/assets\/projects-[\w-]+\.js$/ },
  { page: '/publications.html', sel: ['#publications-list'], chunk: /\/assets\/publications-[\w-]+\.js$/ },
  { page: '/travel.html', sel: ['#unesco-accordion'], chunk: /\/assets\/unesco-[\w-]+\.js$/ },
  { page: '/links.html', sel: ['#links-grid'], chunk: /\/assets\/links-[\w-]+\.js$/ },
];

describe('server-rendered sections are adopted, not replaced', () => {
  for (const { page: url, sel, chunk } of CASES) {
    test(`${url}: ${sel.join(', ')} keep their served nodes and the data is not fetched`, async () => {
      const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
      const fetched = [];
      page.on('request', (r) => fetched.push(r.url()));
      try {
        /* Tag the served nodes before any module script runs. */
        await page.addInitScript((sels) => {
          document.addEventListener('readystatechange', () => {
            if (document.readyState !== 'interactive') return;
            for (const s of sels) {
              const first = document.querySelector(s)?.firstElementChild;
              if (first) first.dataset.served = '1';
            }
          }, { once: true });
        }, sel);
        await page.goto(server.base + url, { waitUntil: 'networkidle' });
        await page.waitForTimeout(300);
        for (const s of sel) {
          const kept = await page.$eval(s, (el) => el.firstElementChild?.dataset.served === '1');
          assert.ok(kept, `${s} was re-rendered: its served nodes were replaced after load`);
        }
        assert.deepEqual(fetched.filter((u) => chunk.test(u)), [], 'the data chunk was fetched for a section already in the HTML');
      } finally { await page.close(); }
    });
  }

  test('/links.html: the adopted grid still filters', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/links.html', { waitUntil: 'networkidle' });
      const total = await page.$$eval('#links-grid .link-card-item', (els) => els.length);
      const chip = page.locator('#links-grid .link-chip:not([data-filter="all"])').first();
      await chip.click();
      const r = await page.evaluate(() => ({
        shown: [...document.querySelectorAll('#links-grid .link-card-item')].filter((e) => !e.hidden).length,
        pressed: document.querySelector('#links-grid .link-chip.is-active')?.getAttribute('aria-pressed'),
        count: document.querySelector('#links-grid .links-count')?.textContent || '',
      }));
      assert.ok(r.shown > 0 && r.shown < total, `filter showed ${r.shown} of ${total}`);
      assert.equal(r.pressed, 'true');
      assert.match(r.count, new RegExp(String(r.shown)));
    } finally { await page.close(); }
  });
});
