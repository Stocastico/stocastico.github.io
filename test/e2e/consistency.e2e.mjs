/* The things a visitor notices as "not finished": text cut off, the same kind
   of page titled in a different size, a column that starts somewhere else. */
import assert from 'node:assert/strict';
import test, { after, before, describe } from 'node:test';
import { VIEWPORTS, allPages, launchBrowser, newPage, startServer } from './harness.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launchBrowser(); });
after(async () => { await browser?.close(); await server?.close(); });

/* Text whose own box hides part of it. Screen-reader-only text is a 1px box
   and is not what this is about. */
const cut = (page) => page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => {
  const c = getComputedStyle(e);
  if (c.visibility === 'hidden' || e.clientWidth < 8 || !e.textContent.trim()) return false;
  if (![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) return false;
  return (/hidden|clip/.test(c.overflowX) && e.scrollWidth > e.clientWidth + 2)
    || (/hidden|clip/.test(c.overflowY) && e.scrollHeight > e.clientHeight + 4);
}).map((e) => `${e.className}: "${e.textContent.trim().slice(0, 40)}"`));

describe('no text is cut off', () => {
  for (const [name, viewport] of Object.entries({ ...VIEWPORTS, wide: { width: 1920, height: 1080 } })) {
    test(`${name} (${viewport.width}px), every page`, async () => {
      const page = await newPage(browser, server, { viewport });
      try {
        const bad = [];
        for (const p of allPages()) {
          await page.goto(server.base + p, { waitUntil: 'load' });
          if (p === '/index.html') {
            await page.evaluate(() => document.querySelector('#projects').scrollIntoView({ behavior: 'instant' }));
            await page.waitForSelector('.cyl-sum:not(:empty)', { state: 'attached' });
          }
          await page.waitForTimeout(100);
          bad.push(...(await cut(page)).map((b) => `${p} ${b}`));
        }
        assert.deepEqual(bad, []);
      } finally { await page.close(); }
    });
  }

  test('the check sees a cut', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.mobile });
    try {
      await page.goto(server.base + '/now.html', { waitUntil: 'load' });
      await page.evaluate(() => { const p = document.querySelector('main p'); p.style.cssText = 'white-space:nowrap;overflow:hidden'; p.textContent = 'x '.repeat(400); });
      assert.equal((await cut(page)).length, 1);
    } finally { await page.close(); }
  });
});

describe('one title size per kind of page, one left edge per page', () => {
  /* The MNIST page's title is a strip on purpose (the canvas has to be on the
     first screen), and the travel title sits in the chart's cartouche. */
  const LISTS = ['/cv.html', '/projects.html', '/publications.html', '/links.html', '/now.html'];
  for (const viewport of [VIEWPORTS.desktop, VIEWPORTS.mobile]) {
    test(`${viewport.width}px`, async () => {
      const page = await newPage(browser, server, { viewport });
      const size = async (p) => {
        await page.goto(server.base + p, { waitUntil: 'load' });
        return page.$eval('h1', (h) => ({ px: Math.round(parseFloat(getComputedStyle(h).fontSize)), x: Math.round(h.getBoundingClientRect().left) }));
      };
      try {
        const lists = [];
        for (const p of LISTS) lists.push(await size(p));
        assert.equal(new Set(lists.map((l) => `${l.px}@${l.x}`)).size, 1, JSON.stringify(lists));
        const projects = allPages().filter((p) => p.startsWith('/projects/') && !p.includes('mnist'));
        const sizes = new Set();
        for (const p of projects) {
          const t = await size(p);
          sizes.add(t.px);
          const text = await page.$eval('#project-content .post-lead', (e) => Math.round(e.getBoundingClientRect().left));
          assert.ok(Math.abs(t.x - text) <= 1, `${p}: title at ${t.x}, text at ${text}`);
        }
        assert.equal(sizes.size, 1, `project titles in ${[...sizes]}px`);
        if (viewport.width < 600) {
          await size('/projects/mnist-lenet.html');
          const xs = await page.$$eval('h1, .post-lead, #mnist-lab', (els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
          assert.equal(new Set(xs).size, 1, `MNIST page starts at ${xs}`);
        }
      } finally { await page.close(); }
    });
  }
});

test('390px: the count stands clear of the cards, the end title is on one line', async () => {
  const page = await newPage(browser, server, { viewport: VIEWPORTS.mobile });
  try {
    await page.goto(server.base + '/projects.html', { waitUntil: 'load' });
    const gap = await page.evaluate(() => document.querySelector('.projects-grid').getBoundingClientRect().top
      - document.querySelector('.projects-count').getBoundingClientRect().bottom);
    assert.ok(gap >= 12, `${gap}px between the count and the first card`);
    await page.goto(server.base + '/index.html', { waitUntil: 'load' });
    const lines = await page.$$eval('.signoff-slate > *', (els) => els.map((e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size;
    }));
    assert.deepEqual(lines, lines.map(() => 1));
  } finally { await page.close(); }
});

/* WCAG 1.4.4. `html` clips, so what runs off the right edge cannot be reached. */
test('with the browser text at 200% nothing runs off a phone', async () => {
  const page = await newPage(browser, server, { viewport: VIEWPORTS.mobile });
  try {
    for (const path of ['/projects/traction.html', '/projects/audience-engagement.html', '/cv.html', '/publications.html', '/now.html']) {
      await page.goto(server.base + path);
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      const off = await page.evaluate(() => [...document.querySelectorAll('main *, footer *')]
        .filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && e.checkVisibility()
          && !e.closest('svg, .visually-hidden, pre') && e.getBoundingClientRect().right > innerWidth + 1)
        .map((e) => `${e.className} "${e.textContent.trim().slice(0, 30)}"`));
      assert.deepEqual(off, [], path);
    }
  } finally { await page.close(); }
});
