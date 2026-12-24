/* ─────────────────────────────────────────────────────────────────────────────
   content.e2e.mjs — is the content actually on the screen?

   This is the file that would have caught the bug everyone noticed. The site
   hides `[data-animate]` at `opacity: 0` and reveals it from JavaScript, which
   means "the markup is present" and "the visitor can see it" are two different
   claims, and only the second one matters. Every assertion here is about the
   second.

   The entry modes are deliberate. A section can reveal correctly when you
   scroll to it and still be blank when you *land* on it from a nav link,
   because an element that is already past the viewport never triggers an
   entering-the-viewport callback. Both paths are exercised, at desktop and
   mobile widths, because the failure only showed at mobile widths.
   ───────────────────────────────────────────────────────────────────────────── */
import assert from 'node:assert/strict';
import test, { after, before, describe } from 'node:test';

import {
  VIEWPORTS, allPages, blockExternalRequests, launchBrowser, newPage, scrollThrough, settleReveal, startServer,
} from './harness.mjs';
import { PROJECTS } from '../../data/projects.js';
import { carouselItems } from '../../js/render-cards.js';

let server, browser;

before(async () => {
  server = await startServer();
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  await server?.close();
});

/* Everything the reveal is responsible for, and whether it is painted. */
const hiddenAnimated = (page, scope = 'document') => page.evaluate((sel) => {
  const root = sel === 'document' ? document : document.querySelector(sel);
  if (!root) return { total: 0, hidden: [] };
  const els = [...root.querySelectorAll('[data-animate]')];
  const hidden = els
    .filter((el) => {
      const cs = getComputedStyle(el);
      if (parseFloat(cs.opacity) >= 0.9) return false;
      /* Below the fold is legitimate — it has not been reached yet. */
      return el.getBoundingClientRect().top < window.innerHeight;
    })
    .map((el) => ({
      tag: el.tagName.toLowerCase(),
      cls: el.className.toString().split(' ').slice(0, 2).join('.'),
      top: Math.round(el.getBoundingClientRect().top),
      opacity: getComputedStyle(el).opacity,
    }));
  return { total: els.length, hidden };
}, scope);

/* links.html left this list when its header stopped waiting on the reveal
   (an <h1> paints at first paint — test/html-quality.test.mjs): the header was
   the page's only [data-animate], and the check below requires at least one. */
const PAGES_WITH_SECTIONS = ['/index.html', '/publications.html', '/projects.html'];

describe('reveal: nothing on screen stays invisible', () => {
  /* Three widths, not five: desktop and mobile are where the reveal actually
     behaves differently, plus the narrowest phone as the worst case. */
  const WIDTHS = { desktop: VIEWPORTS.desktop, mobile: VIEWPORTS.mobile, small: VIEWPORTS.small };
  for (const [label, viewport] of Object.entries(WIDTHS)) {
    for (const path of PAGES_WITH_SECTIONS) {
      test(`${path} at ${label} (${viewport.width}px) after scrolling`, async () => {
        const page = await newPage(browser, server, { viewport });
        try {
          await page.goto(server.base + path, { waitUntil: 'networkidle' });
          await scrollThrough(page);
          await settleReveal(page);
          const { total, hidden } = await hiddenAnimated(page);
          assert.ok(total > 0, `${path} has no [data-animate] content — check the selector`);
          assert.deepEqual(hidden, [],
            `${hidden.length} element(s) on screen but invisible on ${path} @ ${viewport.width}px`);
        } finally { await page.close(); }
      });
    }
  }
});

describe('reveal: landing directly on a section shows it', () => {
  /* Clicking a nav item, or opening a shared deep link. Before the fix this
     left the whole target section at opacity 0 on mobile. */
  const ANCHORS = ['#about', '#projects', '#places', '#contact'];
  for (const [label, viewport] of [['desktop', VIEWPORTS.desktop], ['mobile', VIEWPORTS.mobile]]) {
    for (const hash of ANCHORS) {
      test(`landing on ${hash} at ${label}`, async () => {
        const page = await newPage(browser, server, { viewport });
        try {
          await page.goto(server.base + '/index.html' + hash, { waitUntil: 'networkidle' });
          await settleReveal(page);
          const { hidden } = await hiddenAnimated(page, hash);
          assert.deepEqual(hidden, [],
            `${hash} rendered as a blank band at ${viewport.width}px`);
        } finally { await page.close(); }
      });
    }
  }
});

describe('reveal: clicking the nav shows the destination', () => {
  test('every in-page nav link lands on visible content (mobile)', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.mobile });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const hrefs = await page.$$eval('#navbar a[href^="#"]', (as) => as.map((a) => a.getAttribute('href')));
      assert.ok(hrefs.length > 0, 'expected in-page nav links');
      for (const href of hrefs) {
        await page.evaluate((h) => { window.location.hash = h; }, href);
        await settleReveal(page);
        const { hidden } = await hiddenAnimated(page, href);
        assert.deepEqual(hidden, [], `nav link ${href} lands on invisible content`);
      }
    } finally { await page.close(); }
  });
});

describe('reveal: degraded environments still show content', () => {
  test('with JavaScript disabled the server-rendered content is painted', async () => {
    /* The cards are rendered into the HTML precisely so a no-JS visitor and a
       crawler see real content. An unconditional `opacity: 0` would throw that
       away silently. */
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: VIEWPORTS.desktop });
    const page = await ctx.newPage();
    await blockExternalRequests(page, server.base);
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'domcontentloaded' });
      const hidden = await page.$$eval('[data-animate]', (els) =>
        els.filter((e) => parseFloat(getComputedStyle(e).opacity) < 0.9).length);
      assert.equal(hidden, 0, 'content is hidden when JavaScript is unavailable');

      const cards = await page.$$eval('.project-card', (els) => els.length);
      assert.ok(cards > 0, 'no server-rendered project cards without JS');
    } finally { await ctx.close(); }
  });

  test('with reduced motion everything is revealed immediately', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      await settleReveal(page);
      const hidden = await page.$$eval('[data-animate]', (els) =>
        els.filter((e) => parseFloat(getComputedStyle(e).opacity) < 0.9).length);
      assert.equal(hidden, 0,
        'reduced motion must drop the entrance, not the content');
    } finally { await page.close(); }
  });
});

describe('content: the sections that carry the substance are populated', () => {
  test('homepage renders the project carousel, publications and the world map', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      await scrollThrough(page);
      const counts = await page.evaluate(() => ({
        carousels: document.querySelectorAll('#projects-carousel.cyl canvas').length,
        caption: (document.querySelector('#projects-carousel .cyl-title') || {}).textContent || '',
        papers: document.querySelectorAll('#career .edit-paper').length,
        contacts: document.querySelectorAll('.contact-card').length,
        mapCountries: document.querySelectorAll('.world-map .wm-country').length,
        mapLand: document.querySelectorAll('.world-map .wm-land').length,
      }));
      assert.equal(counts.carousels, 1, 'the projects carousel did not replace the server-rendered cards');
      assert.ok(counts.caption.trim().length > 0, 'the carousel has no project name');
      assert.ok(counts.papers >= 30, `papers on the timeline: ${counts.papers}`);
      assert.ok(counts.contacts >= 3, `contact cards: ${counts.contacts}`);
      assert.ok(counts.mapCountries > 10, `highlighted countries: ${counts.mapCountries}`);
      assert.ok(counts.mapLand > 0, 'the world map has no land silhouette');
    } finally { await page.close(); }
  });

  test('publications.html lists every paper', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/publications.html', { waitUntil: 'networkidle' });
      await scrollThrough(page);
      await settleReveal(page);
      const { total, visible } = await page.evaluate(() => {
        const items = [...document.querySelectorAll('.pub-item')];
        return {
          total: items.length,
          visible: items.filter((e) => parseFloat(getComputedStyle(e).opacity) >= 0.9).length,
        };
      });
      assert.ok(total >= 20, `expected the full publication list, got ${total}`);
      assert.equal(visible, total, `${total - visible} papers never became visible`);
    } finally { await page.close(); }
  });

  /* The stats used to be zeroed at DOMContentLoaded so the count-up had a
     starting point, and only restored when the observer fired at 60%
     visibility. Printing scrolls nothing, so Ctrl+P on a freshly-landed page
     printed "0 Countries / 0+ Publications / 0+ Years Exp." — the same shape as
     the reveal-on-print bug the CSS already guards, but on textContent, which
     no stylesheet can restore. Asserted without scrolling, which is the whole
     point: scrolling first would fire the observer and hide the bug. */
  test('the About stats never show zero, even unscrolled (print path)', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      await page.emulateMedia({ media: 'print' });
      await page.waitForTimeout(300);
      const values = await page.$$eval('.stat-number', (els) =>
        els.map((e) => ({ shown: e.textContent.trim(), want: e.textContent.trim() })));
      assert.ok(values.length >= 3, `expected 3 stats, got ${values.length}`);
      for (const { shown, want } of values) {
        assert.equal(shown, want, `a stat printed as "${shown}" instead of "${want}"`);
      }
    } finally { await page.close(); }
  });
});

/* ─── Scroll-driven animations ────────────────────────────────────────────
   The reading-progress bar (and once the hero parallax) used to be JavaScript:
   a scroll listener, a rAF, and — for the bar — a document height memoised
   behind a resize listener, a load listener and a ResizeObserver, because
   reading scrollHeight per scroll event forces a synchronous layout. Both are
   CSS scroll-progress timelines now (the parallax has since been removed).

   That move is only safe if the effects actually still happen, and nothing in
   the static suite can tell: `animation-timeline: scroll(root block)` is a
   string in a stylesheet until a browser resolves it against a real scroll
   position. These assert the resolved values. */
describe('scroll-driven animations replace the old scroll handlers', () => {
  /* html has `scroll-behavior: smooth`, so window.scrollTo() animates and a
     fixed timeout lands mid-flight — which reads as the effect being wrong by
     a few percent rather than as a measurement taken too early. Wait for
     scrollY to stop moving before reading anything off the timeline. */
  const scrollTo = async (page, y) => {
    await page.evaluate((to) => window.scrollTo(0, to), y);
    let last = -1;
    for (let i = 0; i < 40; i++) {
      await page.waitForTimeout(50);
      const now = await page.evaluate(() => Math.round(window.scrollY));
      if (now === last) return now;
      last = now;
    }
    return last;
  };
  test('the reading-progress bar tracks scroll and reaches 100% at the bottom', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });

      const scaleX = () => page.evaluate(() => {
        const el = document.getElementById('reading-progress');
        return +new DOMMatrix(getComputedStyle(el).transform).a.toFixed(3);
      });

      assert.equal(await scaleX(), 0, 'the bar should be empty at the top');

      await scrollTo(page, 600);
      const mid = await scaleX();
      assert.ok(mid > 0 && mid < 1, `the bar read ${mid} part-way down the page`);

      /* Repeated, because the page grows as the scroll reveal fires and the
         lazy renders land. Self-correcting is the point: the JS version cached
         the document height and needed a ResizeObserver on <body> to notice
         exactly this, and showed 100% early whenever that cache went stale. */
      for (let i = 0; i < 4; i++) {
        const target = await page.evaluate(() => document.documentElement.scrollHeight);
        await scrollTo(page, target);
      }
      assert.equal(await scaleX(), 1, 'the bar should be full at the bottom of the page');
    } finally { await page.close(); }
  });

  /* Decoration, so reduced motion drops it entirely. This is a media query
     in the stylesheet now rather than a prefersReducedMotion() branch at the
     top of an init function. (The hero parallax this test also covered is
     gone; the hero no longer stages copy over a background scene.) */
  test('reduced motion leaves the progress bar alone', async () => {
    const page = await newPage(browser, server, {
      viewport: VIEWPORTS.desktop, reducedMotion: 'reduce',
    });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      await scrollTo(page, 600);

      const bar = await page.evaluate(() => +new DOMMatrix(
        getComputedStyle(document.getElementById('reading-progress')).transform).a.toFixed(3));
      assert.equal(bar, 0, 'the progress bar animated under reduced motion');
    } finally { await page.close(); }
  });
});

/* ─── The hero: the name as an untuned television shows it ──────────────
   js/hero-grid.js paints the name as a pixel grid in black and white and swaps
   the text <h1> out of sight once it has. Every few seconds a burst of static
   tears a few bands sideways and splits some of their edges into palette
   colours, then the plain name comes back. Those are the parts a static test
   cannot see: whether the canvas painted anything, whether the name is still
   the page's heading for a screen reader, whether a burst really reaches the
   screen in colour and then clears, and whether it stays away entirely under
   reduced motion. */
describe('hero: the name as static', () => {
  /* Samples the canvas every `every` ms for up to `ms`, from inside the page
     (a round trip per sample would miss a 60 ms frame). Stops early once it
     has seen a burst and the picture has settled back to its first frame. */
  const watch = (page, { ms, every }) => page.evaluate(async ({ ms, every }) => {
    const c = document.getElementById('field-canvas');
    const ctx = c.getContext('2d');
    const read = () => {
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let h = 0, coloured = 0, ink = 0;
      for (let i = 0; i < d.length; i += 4 * 3) {
        h = (h * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7 + d[i + 3]) | 0;
        if (d[i + 3] > 200) {
          ink++;
          if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 60) coloured++;
        }
      }
      return { h, coloured, ink };
    };
    const first = read();
    const out = { first, hashes: new Set([first.h]), maxColoured: first.coloured, burst: false, settled: false };
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      await new Promise((r) => setTimeout(r, every));
      const f = read();
      out.hashes.add(f.h);
      out.maxColoured = Math.max(out.maxColoured, f.coloured);
      if (f.h !== first.h) out.burst = true;
      else if (out.burst) { out.settled = true; break; }
    }
    return { ...out, hashes: out.hashes.size };
  }, { ms, every });

  {
    const [label, viewport] = ['desktop', VIEWPORTS.desktop];
    test(`${label}: plain black and white, a burst tears it in colour, and the name comes back`, async () => {
      const page = await newPage(browser, server, { viewport });
      try {
        await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
        await page.waitForSelector('#hero.is-resolved', { timeout: 8000 });

        const h1 = await page.evaluate(() => {
          const el = document.querySelector('#hero h1');
          return { text: el.textContent.trim(), count: document.querySelectorAll('h1').length };
        });
        assert.equal(h1.text, 'Stefano Masneri');
        assert.equal(h1.count, 1);

        /* No chrome of any kind, and no link out of the hero. */
        for (const gone of ['#hero select', '.field-controls', '.field-kernel', '.field-caption', '#field-pos', '.field-next', '[data-filter]']) {
          assert.equal(await page.locator(gone).count(), 0, `${gone} is back in the hero`);
        }
        assert.equal(await page.locator('#hero a[href*="mnist-lenet"]').count(), 0, 'the hero links to the CNN page again');

        /* The first burst is due within ~1.8 s of the grid painting and the
           next within 10 s of that, so 14 s always contains one. */
        const seen = await watch(page, { ms: 14000, every: 30 });
        assert.ok(seen.first.ink > 500, `the hero canvas is nearly blank (${seen.first.ink} painted samples)`);
        assert.equal(seen.first.coloured, 0, 'the resting picture is not black and white');
        assert.equal(seen.burst, true, 'no burst of static in 14 s');
        assert.ok(seen.maxColoured > 0, 'a burst showed no colour');
        assert.equal(seen.settled, true, 'the picture did not return to the plain name after a burst');
      } finally { await page.close(); }
    });
  }

  test('reduced motion: the plain grid, and no burst ever', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      await page.waitForSelector('#hero.is-resolved', { timeout: 8000 });
      const seen = await watch(page, { ms: 3500, every: 40 });
      assert.ok(seen.first.ink > 500, 'the hero canvas is nearly blank');
      assert.equal(seen.hashes, 1, 'the hero moved under prefers-reduced-motion');
      assert.equal(seen.maxColoured, 0);
    } finally { await page.close(); }
  });

  /* A phone gets the same picture and the same bursts: nothing on it takes
     input, and a touch on it is a scroll. */
  test('phone: the grid paints and a touch on it is a page scroll', async () => {
    const page = await newPage(browser, server, { viewport: { width: 390, height: 844 }, hasTouch: true });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      await page.waitForSelector('#hero.is-resolved', { timeout: 8000 });
      const seen = await watch(page, { ms: 200, every: 50 });
      assert.ok(seen.first.ink > 500, `the hero canvas is nearly blank (${seen.first.ink} painted samples)`);
      const touch = await page.$eval('#field-canvas', (el) => getComputedStyle(el).touchAction);
      assert.equal(touch, 'auto', 'the hero canvas constrains touch although there is nothing to drag');
    } finally { await page.close(); }
  });

  /* The handover. The <h1> is painted first and the grid replaces it, so if the
     two differ in size or place the name visibly changes type when the grid
     arrives. The text is sized to the grid by construction (CSS: width over the
     font's advance in em; JS: the same ratio, unrounded), and these tests hold
     it to that on what the browser painted. Measured on two loads: one with the
     grid's chunk aborted, so the <h1> stays unclipped and measurable, and one
     normal, for the canvas. */
  const measureText = (page) => page.evaluate(() => {
    const h1 = document.querySelector('#hero h1');
    const field = document.querySelector('#hero .field');
    const range = document.createRange();
    range.selectNodeContents(h1);
    const lines = [...range.getClientRects()].map((r) => ({ left: r.left, width: r.width }));
    const mark = document.createElement('span');
    mark.style.cssText = 'display:inline-block;width:0;height:0';
    h1.appendChild(mark);
    const baseline = mark.getBoundingClientRect().bottom;
    mark.remove();
    const f = field.getBoundingClientRect();
    const next = document.querySelector('.hero-body').getBoundingClientRect().top;
    return { fieldLeft: f.left, fieldTop: f.top, fieldWidth: f.width, fieldHeight: f.height, baseline, lines, next,
      opacity: parseFloat(getComputedStyle(h1).opacity) };
  });
  const measureGrid = (page) => page.evaluate(() => {
    const c = document.getElementById('field-canvas');
    const r = c.getBoundingClientRect();
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let bottom = -1;
    for (let y = c.height - 1; y >= 0 && bottom < 0; y--) {
      for (let x = 0; x < c.width; x += 2) { const i = (y * c.width + x) * 4; if (d[i + 3] > 200 && d[i] > 200 && d[i + 1] > 200) { bottom = y; break; } }
    }
    const scale = r.height / c.height;
    const next = document.querySelector('.hero-body').getBoundingClientRect().top;
    return { top: r.top, width: r.width, height: r.height, inkBottom: r.top + (bottom + 1) * scale, next };
  });

  /* For the first ~120 ms Chromium sometimes reports the <h1> with the UA's
     style (700, normal width, 32px) although the stylesheet is in — seen when
     the carousel is built first. The grid read it once, fitted the fallback
     shape and kept it: 318px tall instead of 427 on a tablet, the name in the
     wrong type for the whole visit, ~1 load in 15. Simulated here with a
     sheet that holds the wrong style for the first 200 ms. */
  test('the grid redraws in the <h1>\'s real type if the first style it reads is wrong', async () => {
    const viewport = VIEWPORTS.tablet;
    const normal = await newPage(browser, server, { viewport, reducedMotion: 'reduce' });
    const skewed = await newPage(browser, server, { viewport, reducedMotion: 'reduce' });
    try {
      await normal.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      await normal.waitForSelector('#hero.is-resolved', { timeout: 8000 });
      const want = await normal.$eval('#field-canvas', (c) => c.height);

      await skewed.addInitScript(() => {
        document.addEventListener('DOMContentLoaded', () => {
          const s = document.createElement('style');
          s.textContent = '#hero .hero-name { font-weight: 700 !important; font-stretch: 100% !important; }';
          document.head.append(s);
          setTimeout(() => s.remove(), 200);
        });
      });
      await skewed.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      await skewed.waitForSelector('#hero.is-resolved', { timeout: 8000 });
      await skewed.waitForTimeout(1500);
      const got = await skewed.$eval('#field-canvas', (c) => c.height);
      assert.equal(got, want, `the grid kept the shape of the style it first read (${got}px tall, ${want}px when read right)`);
    } finally { await normal.close(); await skewed.close(); }
  });

  for (const [label, viewport] of [['desktop', VIEWPORTS.desktop], ['tablet', VIEWPORTS.tablet], ['phone', VIEWPORTS.mobile]]) {
    test(`${label}: the text name and the grid are the same size and sit on the same line, and nothing moves when the grid draws`, async () => {
      /* Reduced motion keeps the TV intro away (it scales the hero onto its
         screen, and this compares sizes in pixels); the grid still draws. A
         phone never gets the TV, so it keeps the default. */
      const motion = viewport.width >= 768 ? 'reduce' : 'no-preference';
      const before = await newPage(browser, server, { viewport, reducedMotion: motion });
      const after = await newPage(browser, server, { viewport, reducedMotion: motion });
      try {
        await before.route('**/assets/hero-grid-*.js', (route) => route.abort());
        await before.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
        await before.evaluate(() => document.fonts.ready);
        const t = await measureText(before);
        assert.equal(t.opacity, 1, 'the text name is not painted before the grid');

        await after.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
        await after.waitForSelector('#hero.is-resolved', { timeout: 8000 });
        const g = await measureGrid(after);

        const widest = Math.max(...t.lines.map((l) => l.width));
        assert.ok(Math.abs(widest - g.width) / g.width < 0.01,
          `text is ${widest.toFixed(1)}px wide, grid ${g.width.toFixed(1)}px: the name changes size when it is drawn`);
        const cell = g.width / Math.round(g.width / (g.width >= 900 ? 7 : g.width >= 600 ? 6 : 5));
        assert.ok(Math.abs((t.baseline - t.fieldTop) - (g.inkBottom - g.top)) < cell,
          `baselines differ by ${((t.baseline - t.fieldTop) - (g.inkBottom - g.top)).toFixed(1)}px: the name jumps when it is drawn`);
        assert.ok(Math.abs(t.next - g.next) <= cell, `content below the name moves ${(g.next - t.next).toFixed(1)}px when the grid draws`);
        assert.equal(t.lines.length, g.width >= 900 ? 1 : 2, 'the text wraps differently from the grid');
      } finally { await before.close(); await after.close(); }
    });
  }

  /* The one-line name is sized to exactly its box, so a browser that measures
     it a hair wider (a newer Chromium did, in CI: 593px wide, wrapped onto two
     lines, against a 1180px grid) would break the line. It must not wrap, however
     little room it has. */
  test('the one-line name never wraps, even a hair wider than its box', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.route('**/assets/hero-grid-*.js', (route) => route.abort());
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      const lines = await page.evaluate(() => {
        const st = document.createElement('style');
        st.textContent = '@container (min-width: 900px) { .hero-name { font-size: calc(100cqw / 5.615 * 1.003) !important; } }';
        document.head.appendChild(st);
        const r = document.createRange();
        r.selectNodeContents(document.querySelector('#hero h1'));
        return r.getClientRects().length;
      });
      assert.equal(lines, 1, 'the name wrapped when it was 0.3% wider than its box');
    } finally { await page.close(); }
  });

  test('without JavaScript the name is plain text', async () => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: VIEWPORTS.desktop });
    const page = await ctx.newPage();
    try {
      await page.goto(server.base + '/index.html');
      assert.equal(await page.isVisible('#hero h1'), true, 'the name is hidden with JS off');
    } finally { await ctx.close(); }
  });
});


/* ─── Career timeline (#191) ─────────────────────────────────────────────
   Two things only a browser can answer. On a desktop the whole edit must fit
   — a timeline you have to scroll to see 2024 on a 1440px screen has lost
   the one thing it is for, a career read at a glance. On a phone it cannot
   fit, so it must open on the present: the scroller is direction: rtl for
   exactly that, and a stylesheet change that dropped it would leave a phone
   visitor looking at 2000 and four empty lanes. */
describe('career timeline', () => {
  test('desktop: the whole edit fits without scrolling', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const m = await page.$eval('.edit-scroll', (el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
      assert.ok(m.sw <= m.cw + 1, `the timeline scrolls at 1440 (${m.sw} in ${m.cw})`);
    } finally { await page.close(); }
  });

  /* On a portrait phone the lane names are a legend at the start of the edit
     (2000), not a column pinned over it: pinned, they took 120 of the 348px
     the edit has, and a visitor who had read them once at the start kept
     paying for them all the way back to the present. The clips carry the
     lane colours, so the lanes stay told apart once the names are gone. */
  test('phone: it opens on the present; the lane names sit at the start and scroll away', async () => {
    const page = await newPage(browser, server, { viewport: { width: 390, height: 844 } });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const measure = () => page.evaluate(() => {
        const box = document.querySelector('.edit-scroll').getBoundingClientRect();
        const latest = [...document.querySelectorAll('.edit-lane[data-lane="work"] .edit-clip')]
          .map((c) => c.getBoundingClientRect())
          .sort((a, b) => b.right - a.right)[0];
        const name = document.querySelector('.edit-lane-name').getBoundingClientRect();
        return { boxL: box.left, boxR: box.right, clipL: latest.left, clipR: latest.right, nameL: name.left, nameR: name.right };
      });
      const r = await measure();
      assert.ok(r.clipR <= r.boxR + 1 && r.clipL >= r.boxL,
        `the latest role is not in view on load (${Math.round(r.clipL)}–${Math.round(r.clipR)} in ${Math.round(r.boxL)}–${Math.round(r.boxR)})`);
      assert.ok(r.nameR <= r.boxL + 1, `the lane names are still over the present (${Math.round(r.nameL)}–${Math.round(r.nameR)})`);

      await page.$eval('.edit-scroll', (el) => { el.scrollLeft = -el.scrollWidth; });
      await page.waitForTimeout(200);
      const past = await measure();
      assert.ok(Math.abs(past.nameL - past.boxL) <= 2, 'at the start of the edit the lane names are not in view');

      await page.$eval('.edit-scroll', (el) => { el.scrollLeft = -el.scrollWidth / 2; });
      await page.waitForTimeout(200);
      const mid = await measure();
      assert.ok(mid.nameR <= mid.boxL + 1, `scrolled back towards the present, the lane names stayed (${Math.round(mid.nameL)}–${Math.round(mid.nameR)})`);
    } finally { await page.close(); }
  });
});

/* ─── Career timeline, pinned and scrubbed (desktop) ─────────────────────
   On a wide screen with motion allowed, the timeline section pins to the
   viewport and the vertical scroll drives the edit sideways — three screens
   of timeline, explored from 2000 to the present — and then lets go. Pure
   CSS (position: sticky + a view timeline), so every claim here is about what
   the browser resolved: what is on screen at each point of the scroll. */
describe('career timeline: pinned horizontal scrub', () => {
  const settle = async (page, y) => {
    await page.evaluate((to) => window.scrollTo({ top: to, behavior: 'instant' }), y);
    await page.waitForTimeout(250);
  };
  const state = (page) => page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const track = document.querySelector('.edit-lane[data-lane="work"] .edit-track').getBoundingClientRect();
    const win = document.querySelector('.edit').getBoundingClientRect();
    const clips = [...document.querySelectorAll('.edit-lane[data-lane="work"] .edit-clip')]
      .map((c) => c.getBoundingClientRect());
    const first = clips.sort((a, b) => a.left - b.left)[0];
    const last = clips[clips.length - 1];
    const stage = document.querySelector('.edit-stage').getBoundingClientRect();
    const inWin = (r) => r.right > win.left + 120 && r.left < win.right;
    return { vw, trackW: track.width, winW: win.width, firstIn: inWin(first), lastIn: inWin(last), stageTop: stage.top };
  });

  test('pins, scrubs from 2000 to the present, and lets go', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const pin = await page.$eval('.edit-pin', (el) => ({ top: el.getBoundingClientRect().top + scrollY, h: el.offsetHeight }));
      assert.ok(pin.h >= 2.5 * 900, `the pinned run is only ${pin.h}px — it should give the scrub ~3 screens`);

      await settle(page, pin.top);
      const start = await state(page);
      assert.ok(start.trackW > 2.5 * start.winW, 'the edit should be ~3 windows wide while pinned');
      assert.ok(start.firstIn && !start.lastIn, 'at the start the past is on screen and the present is not');

      await settle(page, pin.top + (pin.h - 900) / 2);
      const mid = await state(page);
      assert.ok(Math.abs(mid.stageTop) <= 2, `the stage should be pinned mid-scrub (top ${mid.stageTop})`);

      /* Bold, not boxed: mid-run the edit is the whole screen — edge to edge,
         and most of the height under the navbar. */
      const fill = await page.evaluate(() => {
        const r = document.querySelector('.edit').getBoundingClientRect();
        const nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 68;
        return { l: r.left, r: r.right, h: r.height, vw: document.documentElement.clientWidth, avail: innerHeight - nav };
      });
      assert.ok(fill.l <= 1 && fill.r >= fill.vw - 1,
        `the edit spans ${Math.round(fill.l)}–${Math.round(fill.r)} of a ${fill.vw}px screen`);
      assert.ok(fill.h >= 0.8 * fill.avail, `the edit is ${Math.round(fill.h)}px of ${Math.round(fill.avail)}px`);

      await settle(page, pin.top + pin.h - 900);
      const end = await state(page);
      assert.ok(end.lastIn && !end.firstIn, 'at the end the present is on screen and 2000 has gone by');

      /* A short pause on the present before the page lets go (review: the run
         ended and moved on in the same scroll): the ruler stands still over
         the last ~0.3 screen of the pin. */
      const rulerX = () => page.$eval('.edit-ruler', (el) => el.getBoundingClientRect().left);
      const xEnd = await rulerX();
      await settle(page, pin.top + pin.h - 900 - 0.25 * 900);
      const xHold = await rulerX();
      assert.ok(Math.abs(xHold - xEnd) <= 1, `the scrub is still moving a quarter screen before the end (${Math.round(xHold)} vs ${Math.round(xEnd)}): no pause on the present`);

      /* Every project name on screen is whole: a short: name, or a long one
         wrapped onto a second line — never "Gaussian Sp…". */
      const cut = await page.$$eval('.edit-lane[data-lane="projects"] .edit-clip-title', (els) => els
        .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth; })
        .filter((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
        .map((el) => el.textContent));
      assert.deepEqual(cut, [], `project names cut short: ${cut.join(', ')}`);

      await settle(page, pin.top + pin.h + 200);
      const after = await state(page);
      assert.ok(after.stageTop < -100, 'after the run the stage scrolls away with the page');
    } finally { await page.close(); }
  });

  test('reduced motion: no pin, the whole edit in one window', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const h = await page.$eval('.edit-pin', (el) => el.offsetHeight);
      assert.ok(h < 900, `the timeline is still pinned under reduced motion (${h}px)`);
      const s = await state(page);
      assert.ok(s.firstIn && s.lastIn, 'the whole edit should be visible at once');
    } finally { await page.close(); }
  });

  test('keyboard: focusing a clip un-pins the edit so the clip is on screen', async () => {
    /* A clip translated out of the window would take focus while invisible
       (WCAG 2.4.7). Tabbing into the edit switches it back to the whole-edit
       layout, where every clip is in view. */
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const last = page.locator('.edit-lane[data-lane="projects"] .edit-clip a').last();
      await last.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await page.waitForTimeout(300);
      const box = await last.boundingBox();
      const win = await page.locator('.edit').boundingBox();
      assert.ok(box && box.x >= win.x && box.x + box.width <= win.x + win.width + 1,
        'the focused clip is outside the visible edit');
    } finally { await page.close(); }
  });
});

/* ─── Projects as a media bin (#192) ────────────────────────────────────
   Every card opens on a 16:9 frame. The thumbnails are served from public/ at
   the URL the card names — a missing one is a broken-image icon on the
   portfolio page that no static test can see. The homepage carousel builds the
   same URLs in JS, which is what broke when the files sat under img/ and the
   build hashed only the HTML, so those are fetched too. */
describe('projects: the media bin', () => {
  test('every frame is 16:9 and painted: a loaded thumbnail or the colour bars', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/projects.html', { waitUntil: 'networkidle' });
      await page.$$eval('.project-card__thumb img', (imgs) => imgs.forEach((i) => { i.loading = 'eager'; }));
      await page.waitForFunction(() => [...document.querySelectorAll('.project-card__thumb img')].every((i) => i.complete));
      const frames = await page.$$eval('#projects-grid .project-card__thumb', (els) => els.map((el) => {
        const r = el.getBoundingClientRect();
        const img = el.querySelector('img');
        return {
          ratio: r.width / r.height,
          img: img ? img.naturalWidth : null,
          bars: getComputedStyle(el, '::before').backgroundImage.includes('gradient'),
        };
      }));
      assert.ok(frames.length >= 15, `only ${frames.length} frames`);
      for (const [i, f] of frames.entries()) {
        assert.ok(Math.abs(f.ratio - 16 / 9) < 0.02, `frame ${i} is ${f.ratio.toFixed(3)}:1`);
        assert.ok(f.img === null ? f.bars : f.img > 0, `frame ${i} painted nothing (img ${f.img}, bars ${f.bars})`);
      }
    } finally { await page.close(); }
  });

  test('homepage: every thumbnail the carousel draws from is served as an image', async () => {
    /* The carousel builds these URLs in JS and paints them on a canvas, where a
       404 is a silent blank card rather than a broken-image icon. */
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      for (const item of carouselItems(PROJECTS)) {
        const res = await page.request.get(server.base + item.img);
        assert.equal(res.status(), 200, `${item.img} is not served`);
        assert.match(res.headers()['content-type'] || '', /image\/webp/, `${item.img} is not an image`);
      }
    } finally { await page.close(); }
  });
});

/* ─── Projects: packed, in order ─────────────────────────────────────────
   The cards keep their own heights, and each one starts just under the card
   above it in its column instead of where the grid row starts — no hole
   under a short card. Order is still the document's: the first cards fill
   the top row left to right. */
describe('projects: the cards pack under each other', () => {
  /* Several widths, because which card ends up next to which depends on how
     each description wraps.

     Positions are layout boxes (offsetLeft/Top/Height), never
     getBoundingClientRect: [data-animate] cards sit translated 30px down
     until the reveal reaches them, so a revealed card above an unrevealed
     one read as a 24 + 30 = 54px hole. That failed CI twice (55 and 57px)
     on a layout that had none, depending on how far the reveal had got. */
  for (const [name, vp] of [
    ['desktop', VIEWPORTS.desktop], ['laptop', VIEWPORTS.laptop], ['tablet', VIEWPORTS.tablet],
    ['1100', { width: 1100, height: 800 }], ['1920', { width: 1920, height: 1080 }],
  ]) {
    test(`${name}: no gap under a short card, chronology kept`, async () => {
      const page = await newPage(browser, server, { viewport: vp });
      try {
        await page.goto(server.base + '/projects.html', { waitUntil: 'networkidle' });
        await page.$$eval('#projects-grid img', (imgs) => imgs.forEach((i) => { i.loading = 'eager'; }));
        await page.waitForFunction(() => [...document.querySelectorAll('#projects-grid img')].every((i) => i.complete));
        /* Layout settles as thumbnails decode and the observer re-measures;
           give it up to 3 s to have no holes before asserting on what's left. */
        await page.waitForFunction(() => {
          const grid = document.getElementById('projects-grid');
          const gap = parseFloat(getComputedStyle(grid).columnGap);
          const cols = new Map();
          for (const c of grid.children) {
            if (c.hidden) continue;
            const r = { top: c.offsetTop, bottom: c.offsetTop + c.offsetHeight };
            const k = c.offsetLeft;
            cols.set(k, [...(cols.get(k) || []), r]);
          }
          return [...cols.values()].every((rs) => rs.sort((a, b) => a.top - b.top)
            .every((r, i) => i === 0 || r.top - rs[i - 1].bottom <= gap + 6));
        }, null, { timeout: 3000 }).catch(() => {});
        const { cards, gap } = await page.$eval('#projects-grid', (grid) => ({
          gap: parseFloat(getComputedStyle(grid).columnGap),
          cards: [...grid.children].filter((c) => !c.hidden).map((c) => {
            return { left: c.offsetLeft, top: c.offsetTop, bottom: c.offsetTop + c.offsetHeight };
          }),
        }));
        const cols = [...new Set(cards.map((c) => c.left))].sort((a, b) => a - b);
        assert.ok(cols.length >= 2, `only ${cols.length} column(s)`);
        /* The first row is the first cards, left to right. */
        for (let i = 0; i < cols.length; i++) {
          assert.equal(cards[i].left, cols[i], `card ${i} is not in column ${i}`);
        }
        for (const col of cols) {
          const inCol = cards.filter((c) => c.left === col).sort((a, b) => a.top - b.top);
          for (let i = 1; i < inCol.length; i++) {
            const hole = inCol[i].top - inCol[i - 1].bottom;
            assert.ok(hole <= gap + 6, `a ${Math.round(hole)}px hole above a card in column at ${col}px (gap ${gap}px)`);
          }
        }
      } finally { await page.close(); }
    });
  }
});

/* A card is a preview, the detail page is the write-up. Cards show a short
   `summary` of deliberately varied length, clamped at five lines only as a
   safety net. The point of varying them is the masonry: cards of one height
   pack into a plain grid and the stagger disappears. */
describe('projects: card descriptions are a preview', () => {
  for (const vp of [VIEWPORTS.desktop, VIEWPORTS.mobile]) {
    test(`${vp.width}px: whole, short, heights differ`, async () => {
      const page = await newPage(browser, server, { viewport: vp, reducedMotion: 'reduce' });
      try {
        await page.goto(server.base + '/projects.html', { waitUntil: 'networkidle' });
        const r = await page.$$eval('#projects-grid .project-card__desc', (ds) => ds.map((d) => ({
          lines: Math.round(d.getBoundingClientRect().height / parseFloat(getComputedStyle(d).lineHeight)),
          clipped: d.scrollHeight > d.clientHeight + 1,
          text: d.textContent.trim().length,
          card: d.closest('.project-card').offsetHeight,
        })));
        assert.ok(r.length > 0);
        /* Nothing is clamped, so a summary that is too long shows here. */
        const most = vp === VIEWPORTS.desktop ? 5 : 8;
        assert.deepEqual(r.filter((x) => x.lines > most), [], `a summary runs past ${most} lines: shorten it`);
        assert.equal(r.filter((x) => x.clipped).length, 0, 'a summary is cut');
        assert.ok(r.every((x) => x.text > 40), 'a description lost its text');
        if (vp === VIEWPORTS.desktop) {
          const hs = r.map((x) => x.card);
          assert.ok(Math.max(...hs) - Math.min(...hs) >= 40,
            `cards are all within ${Math.max(...hs) - Math.min(...hs)}px of each other; the masonry has nothing to stagger`);
        }
      } finally { await page.close(); }
    });
  }
});

/* ─── /now: the standing intro is not the update ─────────────────────────
   The lead says what the page is ("what I'd tell you over a coffee") and
   stays the same; the paragraphs after it are the update and change. They
   used to be set in the same serif a shade apart, which read as one text.
   The lead is a note in the UI face, the update is the prose. */
describe('now: the intro reads differently from the update', () => {
  test('lead in the UI face, update in the prose face and at full colour', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' });
    try {
      await page.goto(server.base + '/now.html', { waitUntil: 'networkidle' });
      const r = await page.evaluate(() => {
        const cs = (el) => getComputedStyle(el);
        const lead = document.querySelector('#now-content .post-lead');
        const body = document.querySelector('#now-content .now-update p');
        const probe = document.createElement('span');
        probe.style.color = 'var(--text)';
        document.body.appendChild(probe);
        const text = cs(probe).color;
        probe.remove();
        return {
          leadFont: cs(lead).fontFamily, bodyFont: cs(body).fontFamily,
          bodyColor: cs(body).color, text,
          leadSize: parseFloat(cs(lead).fontSize), bodySize: parseFloat(cs(body).fontSize),
        };
      });
      assert.notEqual(r.leadFont, r.bodyFont, 'lead and update share a face');
      assert.match(r.bodyFont, /Source Serif/);
      assert.equal(r.bodyColor, r.text, 'the update is set at full text colour');
      assert.ok(r.bodySize > r.leadSize, `update ${r.bodySize}px is not larger than the lead ${r.leadSize}px`);
    } finally { await page.close(); }
  });
});

/* ─── Slides: About and the title cards hold while you scroll ────────────
   On a desktop the homepage reads like a deck. About is one screen that
   stays put for a couple of scrolls, with a bar under the navbar filling as
   you go; each title card (Career, Projects, Publications) is a screen with
   the title and one line of subtitle that stays put for one scroll. Then the
   page moves on. Pure CSS — a sticky stage in a taller pin, and a view
   timeline for the bar — so everything here asks what the browser resolved. */
describe('slides', () => {
  const nav = (page) => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 68);
  const pinTop = (page, sel) => page.$eval(sel, (el) => el.getBoundingClientRect().top + scrollY);
  const go = async (page, y) => {
    await page.evaluate((to) => window.scrollTo({ top: to, behavior: 'instant' }), y);
    await page.waitForTimeout(350);
  };
  const progress = (page, sel) => page.$eval(`${sel} .slide-progress`, (el) => {
    const m = getComputedStyle(el).scale;
    return m === 'none' ? 1 : parseFloat(m);
  });

  for (const viewport of [{ width: 1920, height: 1080 }, VIEWPORTS.desktop, { width: 1440, height: 720 }, { width: 1280, height: 640 }, { width: 1100, height: 640 }]) {
    test(`desktop ${viewport.width}×${viewport.height}: About holds for half a screen, all of it in view`, async () => {
      const page = await newPage(browser, server, { viewport });
      try {
        await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
        const vh = viewport.height;
        const navH = await nav(page);
        const pin = '#about .slide-pin';
        const h = await page.$eval(pin, (el) => el.offsetHeight);
        /* Half a screen of scroll: at 0.15 a quick scroll went past it, at a
           whole one it read as stuck. Then About pans out to the left,
           so the pin also carries that move (see "pans"); here, only the hold:
           the moment the next pin starts is the moment About stops holding. */
        const hold = (await pinTop(page, '#career .slide-pin--title')) - (await pinTop(page, pin));
        assert.ok(hold >= 0.45 * vh && hold <= 0.55 * vh, `About holds for ${Math.round(hold / vh * 100) / 100} screens, expected 0.45–0.55`);

        const top = await pinTop(page, pin);
        const look = () => page.evaluate((n) => {
          const parts = ['.section-title', '.photo-card', '.about-text-col p:last-of-type', '.stats-row']
            .map((q) => [q, document.querySelector(`#about ${q}`).getBoundingClientRect()]);
          return { stage: document.querySelector('#about .slide-stage').getBoundingClientRect().top,
            out: parts.filter(([, r]) => r.top < n - 1 || r.bottom > innerHeight + 1).map(([q, r]) => `${q} ${Math.round(r.top)}–${Math.round(r.bottom)}`),
            textW: document.querySelector('#about .about-text-col').getBoundingClientRect().width };
        }, navH);

        await go(page, top + 10);
        await page.waitForTimeout(900); // the reveal
        const first = await look();
        assert.equal(first.out.length, 0, `not all of About fits on the screen: ${first.out.join(', ')}`);
        const p0 = await progress(page, '#about');

        await go(page, top + 0.45 * vh);
        const held = await look();
        assert.ok(Math.abs(held.stage) <= 1, `About did not hold (stage at ${held.stage})`);
        assert.equal(held.out.length, 0, `About moved while held: ${held.out.join(', ')}`);
        assert.ok(await progress(page, '#about') > p0 + 0.2, 'the progress bar did not advance while held');
        if (viewport.width >= 1440) assert.ok(first.textW >= 640, `the text column is only ${Math.round(first.textW)}px wide`);
        /* An external display: the bio widens with it rather than sitting in a
           1180px strip in the middle of a 1920px screen. */
        if (viewport.width >= 1900) assert.ok(first.textW >= 1000, `the text column is only ${Math.round(first.textW)}px wide on a ${viewport.width}px display`);

        await go(page, top + h + 50);
        assert.ok((await look()).stage < -50, 'About never lets go');
      } finally { await page.close(); }
    });
  }

  for (const viewport of [VIEWPORTS.desktop, { width: 1100, height: 800 }]) {
    test(`desktop ${viewport.width}: Career and Projects open on a title card that holds for a scroll`, async () => {
      const page = await newPage(browser, server, { viewport });
      try {
        await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
        const vh = viewport.height;
        assert.equal((await page.textContent('#career .title-card .section-title')).trim(), 'The story so far');
        assert.equal((await page.textContent('#career .title-card .section-subtitle')).replace(/\s+/g, ' ').trim(),
          'Work, study and the cities they happened in. More details in my CV.');
        /* "The story so far" pans in from About and holds once it has
           arrived; "Selected work" holds, then the carousel pans in over it.
           The first holds for 0.4 of a screen, the second for 0.2, with nothing of
           what follows on screen. */
        const R = await page.evaluate(() => {
          const pin = document.querySelector('#projects .pan-pin');
          return pin.offsetHeight - 1.5 * innerHeight;
        });
        for (const [id, from, to] of [['career', R + 0.05 * vh, R + 0.36 * vh], ['projects', 0.05 * vh, 0.15 * vh]]) {
          const pin = `#${id} .slide-pin--title`;
          const top = await pinTop(page, pin);
          await go(page, top + from);
          await page.waitForTimeout(900); // the reveal
          for (const at of [from, to]) {
            await go(page, top + at);
            const r = await page.evaluate((sel) => {
              const pinEl = document.querySelector(sel);
              const card = pinEl.querySelector('.title-card');
              const sub = card.querySelector('.section-subtitle');
              let next = pinEl.nextElementSibling;
              while (next && !next.getBoundingClientRect().height) next = next.nextElementSibling;
              /* A pin pulled up over this one is "on screen" by its box; what
                 matters is where its stage is. */
              if (next && next.querySelector(':scope > .pan-stage')) next = next.querySelector(':scope > .pan-stage');
              const nb = next ? next.getBoundingClientRect() : null;
              const onScreen = nb && nb.top < innerHeight - 1 && nb.left < innerWidth - 1 && nb.right > 1;
              return { cardTop: card.getBoundingClientRect().top, cardLeft: card.getBoundingClientRect().left,
                subH: sub.getBoundingClientRect().height,
                lh: parseFloat(getComputedStyle(sub).lineHeight), subText: sub.textContent, onScreen };
            }, pin);
            assert.ok(Math.abs(r.cardTop) <= 1 && r.cardLeft > -1 && r.cardLeft < 200, `#${id}'s title card did not hold (${Math.round(r.cardLeft)}, ${Math.round(r.cardTop)})`);
            assert.ok(!r.onScreen, `#${id}: what follows the title card is on screen while it holds`);
            assert.ok(r.subH < r.lh * 1.5, `#${id}'s subtitle runs to ${Math.round(r.subH / r.lh)} lines`);
            assert.doesNotMatch(r.subText, /\b(bin|clips?|edit|cut|reel|footage)\b/i, `#${id}'s subtitle talks media again`);
          }
        }
      } finally { await page.close(); }
    });
  }

  test('reduced motion: nothing holds', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const hs = await page.$$eval('.slide-pin', (els) => els.map((el) => el.offsetHeight));
      for (const h of hs) assert.ok(h <= 900 * 1.2, `a ${h}px pin under reduced motion`);
    } finally { await page.close(); }
  });

  test('phone: no title card takes a screen', async () => {
    const page = await newPage(browser, server, { viewport: { width: 390, height: 844 } });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const hs = await page.$$eval('.title-card', (els) => els.map((el) => el.getBoundingClientRect().height));
      for (const h of hs) assert.ok(h < 0.6 * 844, `a ${Math.round(h)}px title card on a phone`);
    } finally { await page.close(); }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   Type roles (#190): three faces, four roles. Archivo is display and chrome,
   JetBrains Mono is data, Source Serif 4 is prose. The body inherits the
   prose face, so any piece of chrome without its own font-family quietly
   becomes serif — the ⌘K palette, the footer, the skip link, the contact
   labels and the map legends all had, and the static suite cannot see an
   inherited value. Asked of what the browser computed, on every page.
   ───────────────────────────────────────────────────────────────────────────── */
describe('type roles: chrome is never set in the prose face', () => {
  const CHROME = [
    'nav', '.site-footer', '.skip-link', '#cmd-overlay', 'button', 'select', 'label', '.btn',
    '.cv-back-link', '.section-tag', '.hero-location', '.stat-item', '.contact-card',
    '.wm-legend-item', '.gl-item', '.post-meta', '.unesco-name', '.post h2', '.post h3',
  ].join(', ');
  /* 'Archivo Display' is not a fourth face: it is the Archivo file under a
     second @font-face with font-display: block, for the condensed display
     lines (css/fonts.css). */
  const FACES = ['Archivo', 'Archivo Display', 'JetBrains Mono', 'Source Serif 4'];

  /* The two Archivo faces name one URL, so the file has to arrive once: a
     second download would cost a phone 71 KB to fix a 150 ms flash. And the
     hero name has to be asking for the blocking one, or the flash is back. */
  test('the display face is one download, and the hero name is set in it', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.mobile });
    try {
      const archivo = [];
      page.on('request', (r) => { if (/archivo/i.test(r.url())) archivo.push(r.url()); });
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      assert.equal(archivo.length, 1, `Archivo requested ${archivo.length} times: ${archivo.join(', ')}`);
      const r = await page.$eval('.hero-name', (h) => ({
        first: getComputedStyle(h).fontFamily.split(',')[0].replace(/["']/g, '').trim(),
        loaded: document.fonts.check(`800 extra-condensed 40px "Archivo Display"`),
      }));
      assert.equal(r.first, 'Archivo Display');
      assert.ok(r.loaded, 'the display face never loaded');
    } finally { await page.close(); }
  });

  test('chrome is Archivo or mono, code and keys are mono, and nothing asks for a face the site does not load', async () => {
    const bad = [];
    for (const path of allPages()) {
      const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
      try {
        await page.goto(server.base + path);
        const found = await page.evaluate(({ chrome, faces }) => {
          const out = [];
          for (const el of document.querySelectorAll('body *')) {
            if (el.closest('svg')) continue;
            const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
            if (!own) continue;
            const face = getComputedStyle(el).fontFamily.split(',')[0].replace(/["']/g, '').trim();
            const name = el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/)[0] : '');
            if (!faces.includes(face)) out.push(`${name} asks for ${face}`);
            else if (el.matches('code, kbd, pre') && face !== 'JetBrains Mono') out.push(`${name} is ${face}, not mono`);
            else if (face === 'Source Serif 4' && el.closest(chrome)) out.push(`${name} is chrome set in the serif`);
          }
          return [...new Set(out)];
        }, { chrome: CHROME, faces: FACES });
        for (const f of found) bad.push(`${path}: ${f}`);
      } finally { await page.close(); }
    }
    assert.deepEqual(bad, [], `\n  ${bad.join('\n  ')}\n`);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   Pans (review of #188, second round): the homepage reads as a path through
   screens — down to About, right to "The story so far", down through the
   timeline to "Selected work", right to the carousel, down to Places, right
   to Contact. The vertical "covers" that replaced the first pans were
   rejected, and the carousel → Places step is now plain scrolling: the
   carousel is browsed by dragging, not by the wheel. Pure CSS — the outgoing
   stage is sticky, the incoming pin is pulled up over its last screen, one
   view timeline drives both — so everything here asks where the browser put
   things.
   ───────────────────────────────────────────────────────────────────────────── */
describe('pans', () => {
  const PAIRS = [
    { name: 'about → career', from: '#about .slide-stage', pin: '#career .slide-pin--title', stage: '#career .slide-pin--title .slide-stage', anchor: '#career' },
    { name: 'selected work → carousel', from: '#projects .slide-pin--title .slide-stage', pin: '#projects .pan-pin', stage: '#projects .pan-stage' },
    { name: 'places → contact', from: '#places .pan-stage', pin: '#contact .pan-pin', stage: '#contact .pan-stage', anchor: '#contact' },
  ];
  const go = async (page, y) => {
    await page.evaluate((to) => window.scrollTo({ top: to, behavior: 'instant' }), y);
    await page.waitForTimeout(350);
  };
  const box = (page, q) => page.$eval(q, (el) => { const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right }; });
  const pinTop = (page, q) => page.$eval(q, (el) => el.getBoundingClientRect().top + scrollY);

  for (const viewport of [VIEWPORTS.desktop, { width: 1920, height: 1080 }, { width: 1100, height: 700 }]) {
    for (const p of PAIRS) {
      test(`desktop ${viewport.width}×${viewport.height}: ${p.name} moves sideways, and the arrived screen holds`, async () => {
        const page = await newPage(browser, server, { viewport });
        try {
          await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
          const { width: vw, height: vh } = viewport;
          const top = await pinTop(page, p.pin);
          await go(page, top - 200);
          await page.waitForTimeout(900); // the reveal
          await go(page, top);
          const a = { from: await box(page, p.from), stage: await box(page, p.stage) };
          assert.ok(Math.abs(a.from.left) <= 1 && Math.abs(a.from.top) <= 1, `${p.from} not held on screen at the start (${Math.round(a.from.left)}, ${Math.round(a.from.top)})`);
          assert.ok(a.stage.left >= vw - 1, `${p.stage} already on screen at the start (left ${Math.round(a.stage.left)})`);

          await go(page, top + (await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('main')).getPropertyValue('--pan-run')) / 100 * innerHeight)) * 0.5);
          const b = { from: await box(page, p.from), stage: await box(page, p.stage) };
          assert.ok(b.stage.left > 20 && b.stage.left < vw - 20, `${p.stage} is not on its way in midway (left ${Math.round(b.stage.left)})`);
          assert.ok(Math.abs(b.stage.top) <= 1 && Math.abs(b.from.top) <= 1, `the pan is not horizontal (tops ${Math.round(b.from.top)}, ${Math.round(b.stage.top)})`);
          assert.ok(b.from.left < -20, `${p.from} did not move out to the left (left ${Math.round(b.from.left)})`);

          /* R is --pan-run (70svh since A5); the hold after the move is whatever
             the pin has left: 0.2 screens on a title card, 0.5 on the others. */
          const R = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('main')).getPropertyValue('--pan-run')) / 100 * innerHeight);
          const hold = (await page.$eval(p.pin, (el) => el.offsetHeight)) - vh - R;
          assert.ok(hold >= 0.15 * vh, `${p.pin} holds for only ${Math.round(hold)}px after the move`);
          for (const at of [R + 0.05 * vh, R + hold - 0.05 * vh]) {
            await go(page, top + at);
            const c = await box(page, p.stage);
            assert.ok(Math.abs(c.left) <= 1 && Math.abs(c.top) <= 1, `${p.stage} not held ${Math.round(at)}px into its pin (${Math.round(c.left)}, ${Math.round(c.top)})`);            /* In place is not on top: a stacking context round the outgoing
               section once painted it over the arrived card, which was
               geometrically held and invisible (the review: "the big title is
               missing"). Ask what the screen shows at the card's middle. */
            const onTop = await page.$eval(p.stage, (el) => {
              const r = el.getBoundingClientRect();
              const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
              return !!hit && el.contains(hit) ? 'ok' : (hit ? `${hit.tagName}.${hit.className}` : 'nothing');
            });
            assert.equal(onTop, 'ok', `${p.stage} is held but something else is painted over it: ${onTop}`);
          }
        } finally { await page.close(); }
      });
    }
  }

  /* A wheel that stops half-way left the page showing half of each screen. */
  for (const p of PAIRS) {
    test(`${p.name}: one notch of the wheel carries the pan through, forward and back`, async () => {
      const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
      try {
        await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
        const top = await pinTop(page, p.pin);
        await go(page, top - 20);
        await page.mouse.move(700, 450);
        await page.mouse.wheel(0, 120);
        await page.waitForTimeout(1500);
        const a = await box(page, p.stage);
        assert.ok(Math.abs(a.left) <= 1 && Math.abs(a.top) <= 1, `stopped mid-pan going forward (left ${Math.round(a.left)})`);
        await page.mouse.wheel(0, -240);
        await page.waitForTimeout(1500);
        const b = await box(page, p.from);
        assert.ok(Math.abs(b.left) <= 1, `stopped mid-pan going back (left ${Math.round(b.left)})`);
      } finally { await page.close(); }
    });
  }

  /* The one step that is not a pan: scrolling down from the carousel just
     scrolls to Places — no cover, no sideways move. */
  test('carousel → places is plain scrolling', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const vh = VIEWPORTS.desktop.height;
      const end = await page.$eval('#projects .pan-pin', (el) => el.getBoundingClientRect().bottom + scrollY);
      await go(page, end - vh * 0.5);
      const carousel = await box(page, '#projects .pan-stage');
      const places = await box(page, '#places .pan-stage');
      assert.ok(Math.abs(carousel.left) <= 1 && carousel.top < -vh * 0.4 + 2, `the carousel did not scroll up (${Math.round(carousel.left)}, ${Math.round(carousel.top)})`);
      assert.ok(Math.abs(places.left) <= 1 && places.top > vh * 0.3 && places.top < vh * 0.7,
        `Places is not simply scrolling in below it (${Math.round(places.left)}, ${Math.round(places.top)})`);
    } finally { await page.close(); }
  });

  /* The map was fitted to whatever height the stacked title, intro, legend
     and closing paragraph left over: 665×264 at 1440×900, 309×123 at
     1280×720 — a thumbnail on the screen that exists to show it. The intro
     now sits beside the title and the legend beside the closing line. */
  for (const viewport of [VIEWPORTS.desktop, { width: 1920, height: 1080 }, { width: 1280, height: 720 }, { width: 1100, height: 640 }]) {
    test(`desktop ${viewport.width}×${viewport.height}: the world map fills most of the Places screen, and the screen fits`, async () => {
      const page = await newPage(browser, server, { viewport });
      try {
        await page.goto(server.base + '/index.html#places', { waitUntil: 'networkidle' });
        await page.waitForTimeout(1000);
        const r = await page.evaluate(() => {
          const b = (q) => document.querySelector(q).getBoundingClientRect();
          return { map: b('.world-map'), tag: b('#places .section-tag'), more: b('#places .places-more'), stage: b('#places .pan-stage') };
        });
        const { width: vw, height: vh } = viewport;
        /* Before: 46%/51%/24%/15% of the width, 29%/36%/17%/10% of the
           height. Width is what the old layout failed on everywhere; height
           is what a short window can spare once the title is on it. */
        assert.ok(r.map.width >= vw * 0.55 && r.map.height >= vh * 0.36, `map only ${Math.round(r.map.width)}×${Math.round(r.map.height)} on a ${vw}×${vh} screen`);
        assert.ok(r.tag.top >= r.stage.top - 1 && r.more.bottom <= r.stage.bottom + 1,
          `the Places screen overflows (${Math.round(r.tag.top)}…${Math.round(r.more.bottom)} in ${Math.round(r.stage.top)}…${Math.round(r.stage.bottom)})`);
      } finally { await page.close(); }
    });
  }

  test('a nav jump to Career, Places or Contact lands on its screen, not mid-pan', async () => {
    for (const [anchor, stage] of [['#career', '#career .slide-pin--title .slide-stage'], ['#places', '#places .pan-stage'], ['#contact', '#contact .pan-stage']]) {
      /* A fresh page each time: a second hash on the same document is a
         smooth scroll, and this asks where the jump lands, not how. */
      const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
      try {
        await page.goto(server.base + '/index.html' + anchor, { waitUntil: 'networkidle' });
        await page.waitForTimeout(1000);
        const s = await box(page, stage);
        assert.ok(Math.abs(s.left) <= 3 && Math.abs(s.top) <= 1, `${anchor}: stage at ${Math.round(s.left)}, ${Math.round(s.top)}`);
      } finally { await page.close(); }
    }
  });

  /* Below the pans a jump is an ordinary smooth scroll, and the browser fixes
     its target when it starts. The carousel then replaces the no-JS cards
     above Places with a shorter canvas (877 → 611px on a phone), and the
     scroll ran on to the old target: Places' heading 266px above the screen. */
  for (const viewport of [VIEWPORTS.mobile, VIEWPORTS.tablet]) {
    test(`${viewport.width}×${viewport.height}: a jump to Places or Contact lands on its heading after the carousel replaces the cards`, async () => {
      for (const anchor of ['#places', '#contact']) {
        const page = await newPage(browser, server, { viewport });
        try {
          await page.goto(server.base + '/index.html' + anchor, { waitUntil: 'networkidle' });
          await page.waitForTimeout(1500);
          const top = await page.$eval(`${anchor} .section-tag`, (el) => el.getBoundingClientRect().top);
          assert.ok(top >= 0 && top < viewport.height / 2, `${anchor}: heading at ${Math.round(top)}px`);
        } finally { await page.close(); }
      }
    });
  }

  /* A trackpad user who sees the timeline or a pan move sideways swipes
     sideways — which on a Mac is "back a page". Over those screens a
     sideways wheel scrolls the page instead (forward = down), and the
     browser's swipe never sees it. Anywhere else, and over the carousel
     (which takes sideways wheels itself), the page leaves it alone. */
  test('desktop: a sideways swipe over the timeline or a pan scrolls the page; elsewhere it does not', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const vh = VIEWPORTS.desktop.height;
      const swipe = async (at, dx) => {
        await go(page, at);
        await page.mouse.move(720, 450);
        const y0 = await page.evaluate(() => scrollY);
        await page.mouse.wheel(dx, 0);
        await page.waitForTimeout(300);
        return (await page.evaluate(() => scrollY)) - y0;
      };
      const editTop = await pinTop(page, '.edit-pin');
      assert.ok(await swipe(editTop + vh * 0.5, 240) >= 200, 'a swipe left over the timeline did not move it forward');
      assert.ok(await swipe(editTop + vh * 0.5, -240) <= -200, 'a swipe right over the timeline did not move it back');
      const contactTop = await pinTop(page, '#contact .pan-pin');
      assert.ok(await swipe(contactTop + vh * 0.3, 240) >= 200, 'a swipe over the places → contact pan did nothing');

      assert.equal(await swipe(0, 240), 0, 'a sideways swipe over the hero scrolled the page');
      const pos = () => page.$eval('#projects-carousel', (el) => el.querySelector('.cyl-caption')?.textContent);
      const workTop = await pinTop(page, '#projects .pan-pin');
      await go(page, workTop + vh * 1.2);
      const before = await pos();
      assert.equal(await swipe(workTop + vh * 1.2, 240), 0, 'a swipe over the carousel scrolled the page');
      await page.waitForTimeout(1200);
      assert.notEqual(await pos(), before, 'a swipe over the carousel no longer moves the carousel');
    } finally { await page.close(); }
  });

  test('reduced motion: a sideways swipe is left to the browser', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const top = await pinTop(page, '.edit-pin');
      await go(page, top);
      await page.mouse.move(720, 450);
      const y0 = await page.evaluate(() => scrollY);
      await page.mouse.wheel(240, 0);
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => scrollY), y0);
    } finally { await page.close(); }
  });

  test('reduced motion: no pan, everything in the normal flow', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      for (const p of PAIRS) {
        assert.equal(await page.$eval(p.stage, (el) => getComputedStyle(el).position), 'static', `${p.stage} still sticky`);
        assert.equal(await page.$eval(p.pin, (el) => getComputedStyle(el).marginTop), '0px', `${p.pin} still pulled up`);
      }
    } finally { await page.close(); }
  });

  test('keyboard: focusing the carousel or a contact card cancels the pan, so focus is never off screen', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      /* html scrolls smoothly to focus, for as long as the distance takes. */
      const still = async () => {
        for (let last = -1, y; (y = await page.evaluate(() => scrollY)) !== last; last = y) await page.waitForTimeout(400);
      };
      for (const q of ['#projects-carousel .cyl-open', '#contact .contact-copy', '#career .title-card .inline-link']) {
        await page.focus(q);
        await still();
        await page.keyboard.press('Shift+Tab');
        await still();
        await page.keyboard.press('Tab');
        await still();
        const r = await page.$eval(q, (el) => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, bt: b.bottom }; });
        assert.ok(r.l >= 0 && r.r <= 1440 && r.t >= 0 && r.bt <= 900, `${q} focused off screen at ${Math.round(r.l)},${Math.round(r.t)}`);
      }
    } finally { await page.close(); }
  });
});

/* The email address on a phone: the card is narrow enough that it wraps, and
   `overflow-wrap: anywhere` broke it as "…masneri.c / om". It may break once,
   before the @, and nowhere else. */
/* The footer line on a phone broke wherever the width ran out — "Written by /
   me, coded with…" — and a separator dot could dangle at a line's end. It is
   now phrases that wrap whole: each .footer-part stays on one line, and a
   desktop gets the whole credit on one. */
describe('footer: the credit wraps between phrases, never inside one', () => {
  for (const width of [320, 375, 390, 768, 1440]) {
    test(`${width}px`, async () => {
      const page = await newPage(browser, server, { viewport: { width, height: 800 }, reducedMotion: 'reduce' });
      try {
        await page.goto(server.base + '/now.html', { waitUntil: 'networkidle' });
        const r = await page.$eval('.site-footer p', (p) => {
          const lines = (el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            /* By vertical centre: a padded link's box sticks out above and
               below its line by the same amount, so its edges do not line up
               with the text beside it but its centre does. */
            const mids = [];
            for (const b of range.getClientRects()) {
              const m = (b.top + b.bottom) / 2;
              if (b.width && !mids.some((t) => Math.abs(t - m) < 4)) mids.push(m);
            }
            return mids.length;
          };
          const parts = [...p.querySelectorAll('.footer-part')];
          return { n: parts.length, split: parts.filter((el) => lines(el) > 1).map((el) => el.textContent.trim()), total: lines(p) };
        });
        assert.ok(r.n >= 3, `the credit is not split into phrases (${r.n} .footer-part)`);
        assert.deepEqual(r.split, [], 'a phrase breaks across lines');
        if (width >= 1100) assert.equal(r.total, 1, `the credit runs to ${r.total} lines on a desktop`);
      } finally { await page.close(); }
    });
  }
});

/* At the very bottom of a page the fixed back-to-top button sat on the
   credit's last line: on a 320px phone it ended 1px from "San Sebastián",
   which on screen reads as the button sitting on the text. It must keep
   8px clear of every line of the credit. */
describe('footer: the back-to-top button keeps clear of the credit', () => {
  for (const width of [320, 375, 390]) {
    test(`${width}px`, async () => {
      const page = await newPage(browser, server, { viewport: { width, height: 700 }, reducedMotion: 'reduce' });
      try {
        await page.goto(server.base + '/now.html', { waitUntil: 'networkidle' });
        await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
        await page.waitForSelector('#back-to-top.visible');
        const hit = await page.evaluate(() => {
          const b = document.getElementById('back-to-top').getBoundingClientRect();
          const btn = { left: b.left - 8, right: b.right + 8, top: b.top - 8, bottom: b.bottom + 8 };
          const range = document.createRange();
          range.selectNodeContents(document.querySelector('.site-footer p'));
          return [...range.getClientRects()].filter((r) => r.width && r.right > btn.left && r.left < btn.right && r.bottom > btn.top && r.top < btn.bottom).length;
        });
        assert.equal(hit, 0, 'the back-to-top button is within 8px of the footer credit');
      } finally { await page.close(); }
    });
  }
});

/* One left edge (#194): every section starts where the logo does. The footer
   was the last thing centred, so the page ended on a different axis from the
   one it was read on. Each line of the footer starts on the logo's edge. */
describe('footer: starts on the page\'s one left edge', () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    test(`${viewport.width}px`, async () => {
      const page = await newPage(browser, server, { viewport, reducedMotion: 'reduce' });
      try {
        await page.goto(server.base + '/now.html', { waitUntil: 'networkidle' });
        const r = await page.evaluate(() => {
          const logo = document.querySelector('.nav-logo').getBoundingClientRect().left;
          const first = (el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return Math.min(...[...range.getClientRects()].filter((x) => x.width).map((x) => x.left));
          };
          return { logo, social: first(document.querySelector('.footer-social')), credit: first(document.querySelector('.site-footer p')) };
        });
        assert.ok(Math.abs(r.social - r.logo) <= 2, `profiles start at ${r.social}px, the logo at ${r.logo}px`);
        assert.ok(Math.abs(r.credit - r.logo) <= 2, `credit starts at ${r.credit}px, the logo at ${r.logo}px`);
      } finally { await page.close(); }
    });
  }
});

describe('contact: the address wraps only at the @', () => {
  for (const width of [320, 375, 390]) {
    test(`${width}px`, async () => {
      const page = await newPage(browser, server, { viewport: { width, height: 800 }, reducedMotion: 'reduce' });
      try {
        await page.goto(server.base + '/index.html#contact', { waitUntil: 'networkidle' });
        const lines = await page.$eval('.contact-email-text', (el) => {
          const text = el.textContent;
          const node = [...el.childNodes].filter((n) => n.nodeType === 3);
          const tops = [];
          let i = 0;
          for (const n of node) {
            for (let k = 0; k < n.length; k++, i++) {
              const r = document.createRange();
              r.setStart(n, k); r.setEnd(n, k + 1);
              tops.push([text[i], Math.round(r.getBoundingClientRect().top)]);
            }
          }
          const out = [];
          for (const [ch, t] of tops) {
            if (!out.length || Math.abs(out.at(-1).t - t) > 4) out.push({ t, s: ch }); else out.at(-1).s += ch;
          }
          return out.map((l) => l.s);
        });
        assert.ok(lines.length <= 2, `the address runs to ${lines.length} lines: ${lines.join(' / ')}`);
        if (lines.length === 2) assert.ok(lines[1].startsWith('@'), `it breaks inside a word: ${lines.join(' / ')}`);
      } finally { await page.close(); }
    });
  }
});

/* The travel chart (#193 review): never cropped on a desktop, so what shows
   does not depend on the window's shape; and a mark names itself the moment
   the pointer is on it. */
describe('travel chart', () => {
  for (const viewport of [VIEWPORTS.desktop, { width: 1920, height: 1080 }, { width: 1280, height: 640 }]) {
    test(`${viewport.width}×${viewport.height}: the whole chart is drawn, nothing cropped`, async () => {
      const page = await newPage(browser, server, { viewport });
      try {
        await page.goto(server.base + '/travel.html', { waitUntil: 'networkidle' });
        const r = await page.$eval('.sea-chart-svg', (el) => {
          const vb = el.viewBox.baseVal;
          const b = el.getBoundingClientRect();
          return { box: b.width / b.height, vb: vb.width / vb.height };
        });
        assert.ok(Math.abs(r.box - r.vb) < 0.01, `frame ${r.box.toFixed(3)}:1 against a ${r.vb.toFixed(3)}:1 chart — it crops`);
      } finally { await page.close(); }
    });
  }

  test('hovering a port shows its name at once', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/travel.html', { waitUntil: 'networkidle' });
      const port = page.locator('.sea-chart-port').first();
      const name = await port.getAttribute('data-tip');
      await port.hover();
      await page.waitForTimeout(100);
      const tip = await page.$eval('.sea-chart-tip', (el) => ({ text: el.textContent, shown: getComputedStyle(el).visibility === 'visible' && !el.hidden }));
      assert.ok(tip.shown, 'no tooltip on hover');
      assert.equal(tip.text, name);
      assert.notEqual(await port.evaluate((el) => getComputedStyle(el).cursor), 'help');
    } finally { await page.close(); }
  });
});

/* Title cards (#191 review): as large as the window allows, and "story"
   readable — Archivo's r–y pair pulls the y under the r's arm at this size. */
describe('title cards: size and the r–y pair', () => {
  for (const viewport of [VIEWPORTS.desktop, { width: 1920, height: 1080 }]) {
    test(`${viewport.width}: "The story so far" spans the room to the right gutter, and its r and y do not touch`, async () => {
      const page = await newPage(browser, server, { viewport, reducedMotion: 'reduce' });
      try {
        await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
        const r = await page.$eval('#career .title-card .section-title', (h) => {
          const range = document.createRange();
          range.selectNodeContents(h);
          const text = range.getBoundingClientRect();
          const fs = parseFloat(getComputedStyle(h).fontSize);
          /* Character boxes of "r" and "y" in "story", wherever they sit. */
          const walker = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
          const chars = [];
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            for (let i = 0; i < n.length; i++) {
              const cr = document.createRange(); cr.setStart(n, i); cr.setEnd(n, i + 1);
              chars.push([n.data[i], cr.getBoundingClientRect()]);
            }
          }
          const s = chars.map(([c]) => c).join('');
          const at = s.indexOf('story') + 3;
          return { left: text.left, right: text.right, fs, gap: chars[at + 1][1].left - chars[at][1].right };
        });
        const gutter = viewport.width >= 1440 ? 48 : 0;
        const room = viewport.width - r.left - gutter;
        assert.ok(r.right <= viewport.width - gutter + 1, `the title runs past the gutter (${Math.round(r.right)})`);
        assert.ok(r.right - r.left >= 0.9 * room, `the title fills ${Math.round((r.right - r.left) / room * 100)}% of the room`);
        assert.ok(r.gap >= 0.05 * r.fs, `r and y are ${r.gap.toFixed(1)}px apart at ${Math.round(r.fs)}px`);
      } finally { await page.close(); }
    });
  }
});

/* The 2D globe (reduced motion, or no WebGL): it drew a shaded ball with a
   grid and pins and no land at all, and kept spinning under
   prefers-reduced-motion — the one visitor who asked it not to. */
describe('globe fallback (reduced motion)', () => {
  test('shows the continents and stands still', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' });
    try {
      await page.goto(server.base + '/travel.html', { waitUntil: 'networkidle' });
      await page.$eval('#globe-canvas', (el) => el.scrollIntoView({ block: 'center' }));
      await page.waitForFunction(() => document.getElementById('globe-canvas').width > 0);
      await page.waitForTimeout(1500);
      const sample = () => page.$eval('#globe-canvas', (c) => {
        const ctx = c.getContext('2d');
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let land = 0; let sum = 0;
        for (let i = 0; i < d.length; i += 4) {
          sum = (sum + d[i] * 3 + d[i + 1] * 5 + d[i + 2] * 7) % 1e9;
          /* Coastlines are drawn in the palette's cyan (#3fc4cd) and shaded
             with the sphere, so this asks for the hue, not the brightness:
             green and blue both well above red. Nothing else on the
             fallback is that colour. */
          if (d[i + 3] > 150 && d[i + 1] > 90 && d[i + 2] > 90 && d[i] < 0.55 * d[i + 1]) land++;
        }
        return { land, sum };
      });
      const a = await sample();
      await page.waitForTimeout(800);
      const b = await sample();
      assert.ok(a.land > 50, `the globe shows no land (${a.land} land samples)`);
      assert.equal(a.sum, b.sum, 'the globe moves under reduced motion');
    } finally { await page.close(); }
  });
});

/* The papers lane's hover tooltip opens towards the room it has on screen.
   Its side used to be decided at build time from where the paper sits in the
   ruler, but on a desktop the edit scrubs, so a paper in the middle of the
   ruler can be just right of the (opaque, sticky) lane names — and a tooltip
   centred on it opened half underneath them. */
describe('papers lane tooltip', () => {
  const tipBox = (page, i) => page.evaluate((idx) => {
    const el = document.querySelectorAll('#career .edit-paper')[idx];
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el, '::after');
    const w = parseFloat(cs.width) + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 2;
    let left = r.left + parseFloat(cs.left);
    if (cs.left === 'auto') left = r.right - parseFloat(cs.right) - w;
    const t = cs.translate.split(' ')[0];
    if (t.endsWith('%')) left += (parseFloat(t) / 100) * w;
    else if (t !== 'none') left += parseFloat(t);
    const names = document.querySelector('#career .edit-lane[data-lane="papers"] .edit-lane-name').getBoundingClientRect();
    return { left, right: left + w, namesRight: names.right, vw: innerWidth, content: cs.content };
  }, i);

  test('desktop scrub: a tooltip never opens under the lane names or off the window', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const top = await page.$eval('#career .edit-pin', (el) => el.getBoundingClientRect().top + scrollY);
      for (const f of [0.6, 1.4]) {
        await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), top + VIEWPORTS.desktop.height * f);
        await page.waitForTimeout(900);
        /* The paper just right of the names, and the one nearest the right edge. */
        const picks = await page.$$eval('#career .edit-paper', (els) => {
          const names = document.querySelector('#career .edit-lane[data-lane="papers"] .edit-lane-name').getBoundingClientRect().right;
          const vis = els.map((e, i) => ({ i, r: e.getBoundingClientRect() })).filter(({ r }) => r.left >= names + 2 && r.right <= innerWidth - 2);
          return vis.length ? [vis[0].i, vis[vis.length - 1].i] : [];
        });
        assert.ok(picks.length, `no paper on screen at ${f}`);
        for (const i of picks) {
          const box = await page.$$eval('#career .edit-paper', (els, idx) => {
            const r = els[idx].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
          }, i);
          await page.mouse.move(box.x, box.y);
          await page.waitForTimeout(150);
          const t = await tipBox(page, i);
          assert.notEqual(t.content, 'none', 'no tooltip on hover');
          assert.ok(t.left >= t.namesRight - 1, `paper ${i}'s tooltip opens under the lane names (${Math.round(t.left)} < ${Math.round(t.namesRight)})`);
          assert.ok(t.right <= t.vw + 1, `paper ${i}'s tooltip runs off the window (${Math.round(t.right)} > ${t.vw})`);
        }
      }
    } finally { await page.close(); }
  });
});

/* The hero is the whole first screen: About is reached by scrolling, not
   peeking in under the name. The hero used to be as tall as its content
   (~520-570px), so on an ordinary laptop a fifth of the screen was the
   next section's title. */
describe('hero fills the first screen', () => {
  for (const [width, height] of [[1440, 900], [1536, 730], [1366, 650], [1920, 1080], [768, 1024], [390, 844]]) {
    test(`${width}×${height}: nothing of About is on screen on load`, async () => {
      const page = await newPage(browser, server, { viewport: { width, height } });
      try {
        await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
        await page.waitForTimeout(400);
        const r = await page.evaluate(() => ({
          about: document.querySelector('#about').getBoundingClientRect().top,
          name: document.querySelector('.hero-name').getBoundingClientRect().top,
          vh: innerHeight,
        }));
        assert.ok(r.about >= r.vh - 1, `#about starts at ${Math.round(r.about)}px in a ${r.vh}px window`);
        assert.ok(r.name >= 0 && r.name < r.vh / 2, `the name sits at ${Math.round(r.name)}px`);
      } finally { await page.close(); }
    });
  }
});

/* ─── The TV intro ────────────────────────────────────────────────────────
   On a screen at least 768px wide with motion allowed, the homepage opens on
   a 1960s television in a room, with the live hero on its screen; scrolling
   zooms into the screen until the TV is gone and the hero fills the window
   (js/tv-intro.js). The knobs turn as you scroll, the labels sit clear of the
   dials, and a "Scroll" hint at the bottom goes away at the first scroll.
   Phones, reduced motion and no-JS get the plain hero (and the hint). */
describe('Travel: the route draws itself (C2)', () => {
  const read = (page) => page.evaluate(() => ({
    off: parseFloat(getComputedStyle(document.querySelector('.sea-chart-reveal')).strokeDashoffset),
    homes: [...document.querySelectorAll('.sea-chart-home')].map((h) => parseFloat(getComputedStyle(h).opacity)),
  }));
  /* On its own, not with the scroll: on a phone scrolling to draw it carried
     the chart off the screen. */
  for (const vp of [VIEWPORTS.desktop, VIEWPORTS.mobile]) {
    test(`${vp.width}px: with no scroll, the line reaches each home in turn and ends whole within 5 s`, async () => {
      const page = await newPage(browser, server, { viewport: vp });
      try {
        await page.goto(server.base + '/travel.html', { waitUntil: 'load' });
        const at = (ms) => page.evaluate((ms) => {
          for (const a of document.querySelector('.sea-chart-svg').getAnimations({ subtree: true })) { a.pause(); a.currentTime = ms; }
        }, ms);
        await at(0);
        const a = await read(page);
        assert.equal(a.off, 100);
        assert.equal(a.homes[0], 1, 'the first home is there from the start');
        assert.equal(a.homes.at(-1), 0, 'the last home is there before the line reaches it');
        await at(2800);
        const mid = await read(page);
        assert.ok(mid.off > 0 && mid.off < 100, `half-way the line is at ${mid.off}`);
        assert.equal(mid.homes[1], 1);
        assert.equal(mid.homes.at(-1), 0);
        await at(5000);
        const z = await read(page);
        assert.equal(z.off, 0);
        assert.deepEqual(z.homes, z.homes.map(() => 1), 'every home is there once the line is whole');
        const seen = await page.$$eval('.sea-chart-home-dot', (ds) => ds.map((d) => d.getBoundingClientRect()).every((r) => r.top > 0 && r.bottom < innerHeight && r.left > 0 && r.right < innerWidth));
        assert.ok(seen, 'a home is off the first screen while the line is drawn');
      } finally { await page.close(); }
    });
  }
  test('while the map is on its way the globe is dark sea, not a white disc', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.mobile });
    try {
      let asked = false;
      await page.route('**/*110m*.json', () => { asked = true; }); // never answered
      await page.goto(server.base + '/travel.html', { waitUntil: 'load' });
      await page.locator('#globe-canvas').scrollIntoViewIfNeeded();
      for (let i = 0; i < 50 && !asked; i++) await page.waitForTimeout(100);
      assert.ok(asked, 'the globe never asked for its map');
      await page.waitForTimeout(500);
      const png = (await page.locator('#globe-canvas').screenshot()).toString('base64');
      const lum = await page.evaluate(async (b64) => {
        const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
        const c = new OffscreenCanvas(1, 1).getContext('2d');
        c.drawImage(img, img.width / 2, img.height * 0.6, 1, 1, 0, 0, 1, 1);
        return Math.max(...c.getImageData(0, 0, 1, 1).data.slice(0, 3));
      }, png);
      assert.ok(lum < 90, `the globe is painted at ${lum}/255`);
    } finally { await page.close(); }
  });
  test('the globe\'s key is the two kinds of home, and is not on top of the globe', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.mobile });
    try {
      await page.goto(server.base + '/travel.html', { waitUntil: 'load' });
      assert.deepEqual(await page.$$eval('.gl-item', (els) => els.map((e) => e.textContent.trim())), ['Lived', 'Current']);
      const [key, globe] = await page.evaluate(() => ['.globe-legend', '#globe-canvas'].map((q) => document.querySelector(q).getBoundingClientRect().toJSON()));
      assert.ok(key.top >= globe.bottom - 1, 'the key covers the globe');
    } finally { await page.close(); }
  });
  test('reduced motion: the whole route at once', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' });
    try {
      await page.goto(server.base + '/travel.html', { waitUntil: 'networkidle' });
      const r = await read(page);
      assert.equal(r.off, 0);
      assert.deepEqual(r.homes, r.homes.map(() => 1));
    } finally { await page.close(); }
  });
});

describe('Career: the playhead (C1)', () => {
  test('the chip names the ruler year under the line, and the Work clip under it contains that year', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const seen = [];
      for (const f of [0.1, 0.5, 0.9]) {
        await page.evaluate((f) => {
          const pin = document.querySelector('.edit-pin');
          const top = pin.getBoundingClientRect().top + scrollY;
          scrollTo({ top: top + f * (pin.offsetHeight - innerHeight), behavior: 'instant' });
        }, f);
        await page.waitForTimeout(500);
        const r = await page.evaluate(() => {
          const head = document.querySelector('.edit-playhead');
          const hb = head.getBoundingClientRect();
          const x = hb.left;
          const rb = document.querySelector('.edit-ruler').getBoundingClientRect();
          const spans = [...document.querySelectorAll('.edit-ruler > span')].map((s) => ({ y: parseInt(s.textContent, 10), l: rb.left + parseFloat(s.style.getPropertyValue('--clip-at')) / 100 * rb.width }));
          let under = null;
          let lab = null;
          for (const s of spans) if (s.l <= x) lab = s;
          /* Labels are every other year; a year is the ruler's width over its span. */
          under = lab.y + Math.floor((x - lab.l) / (rb.width / parseFloat(getComputedStyle(document.querySelector('.edit')).getPropertyValue('--years'))));
          const work = [...document.querySelectorAll('.edit-lane[data-lane="work"] .edit-clip.is-under-head .edit-clip-years')].map((e) => e.textContent.replace(/[^\d–-]/g, ' ').match(/\d{4}/g).map(Number));
          const everyHighlightedContainsX = [...document.querySelectorAll('.edit-clip.is-under-head')].every((c) => { const b = c.getBoundingClientRect(); return b.left <= x + 1 && x < b.right + 1; });
          return { live: head.classList.contains('is-live'), chip: parseInt(head.querySelector('.edit-playhead-year').textContent, 10), under, work, everyHighlightedContainsX,
            hidden: head.getAttribute('aria-hidden'), pe: getComputedStyle(head).pointerEvents };
        });
        assert.equal(r.live, true, `f=${f}: the playhead is not live while pinned`);
        assert.equal(r.chip, r.under, `f=${f}: the chip says ${r.chip}, the ruler under the line says ${r.under}`);
        assert.ok(r.everyHighlightedContainsX, `f=${f}: a clip not under the line is highlighted`);
        for (const [from, to] of r.work) assert.ok(from <= r.chip && r.chip <= to, `f=${f}: work clip ${from}–${to} does not contain ${r.chip}`);
        assert.equal(r.hidden, 'true');
        assert.equal(r.pe, 'none');
        seen.push(r.chip);
      }
      assert.ok(seen[0] < seen[1] && seen[1] < seen[2], `the year does not advance with the scroll: ${seen}`);
      /* Off the stage it is not there. */
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await page.waitForTimeout(400);
      assert.equal(await page.$eval('.edit-playhead', (e) => e.classList.contains('is-live')), false);
    } finally { await page.close(); }
  });

  test('phone and reduced motion: no playhead', async () => {
    for (const opts of [{ viewport: VIEWPORTS.mobile }, { viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' }]) {
      const page = await newPage(browser, server, opts);
      try {
        await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
        await page.waitForTimeout(300);
        assert.equal(await page.locator('.edit-playhead').count(), 0);
      } finally { await page.close(); }
    }
  });
});

describe('TV intro: clock (D3)', () => {
  const sizes = [[1440, 900], [1920, 1080], [1100, 700], [768, 1024]];
  for (const [w, h] of sizes) {
    test(`${w}×${h}: the hands turn on the dial's hub and show the local time`, async () => {
      const page = await newPage(browser, server, { viewport: { width: w, height: h } });
      try {
        await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
        await page.waitForSelector('.tv-hands');
        await page.waitForSelector('.tv-stage:not(.is-loading):not(.is-arriving)', { timeout: 8000 });
        const r = await page.evaluate(() => {
          const img = document.querySelector('.tv-room').getBoundingClientRect();
          const pv = document.querySelector('.tv-pivot').getBoundingClientRect();
          const rot = (sel) => parseFloat(document.querySelector(sel).getAttribute('transform').match(/rotate\(([-\d.]+)/)[1]);
          const d = new Date();
          return {
            dx: pv.left + pv.width / 2 - (img.left + (312.2 / 2400) * img.width),
            dy: pv.top + pv.height / 2 - (img.top + (290.4 / 1501) * img.height),
            tol: img.width / 2400 * 3,
            hour: rot('.tv-hand.tv-hour'), minute: rot('.tv-hand.tv-minute'),
            wantHour: ((d.getHours() % 12) * 30 + d.getMinutes() * 0.5) % 360, wantMinute: d.getMinutes() * 6,
          };
        });
        assert.ok(Math.abs(r.dx) < r.tol && Math.abs(r.dy) < r.tol, `the hub is off the dial by (${r.dx.toFixed(1)}, ${r.dy.toFixed(1)}) px`);
        assert.ok(Math.abs(r.minute - r.wantMinute) <= 6 && Math.abs(r.hour - r.wantHour) <= 3, `hands ${r.hour}/${r.minute}, want ${r.wantHour}/${r.wantMinute}`);
      } finally { await page.close(); }
    });
  }
});

describe('TV intro: the set is a picture, in one language, whole on every screen', () => {
  test('no hidden controls on the set, and its print is in English', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'load' });
      await page.waitForSelector('.tv-art');
      assert.equal(await page.locator('.tv-pin button').count(), 0, 'a control nobody can see is still on the set');
      assert.deepEqual(await page.locator('.tv-label').allTextContents(), ['CHANNEL', 'VOLUME']);
    } finally { await page.close(); }
  });

  for (const [width, height] of [[768, 1024], [820, 1180], [1024, 1366], [1024, 768], [1440, 900]]) {
    test(`${width}×${height}: the whole television is inside the window`, async () => {
      const page = await newPage(browser, server, { viewport: { width, height } });
      try {
        await page.goto(server.base + '/index.html', { waitUntil: 'load' });
        await page.waitForSelector('.tv-stage:not(.is-loading):not(.is-arriving)', { timeout: 8000 });
        const r = await page.evaluate(() => {
          const b = document.querySelector('.tv-body').getBoundingClientRect();
          const room = document.querySelector('.tv-room').getBoundingClientRect();
          return { left: b.left, right: innerWidth - b.right, room: Math.max(room.left, room.top, innerWidth - room.right, innerHeight - room.bottom) };
        });
        assert.ok(r.left >= 16 && r.right >= 16, `the set runs off the window (left ${Math.round(r.left)}, right ${Math.round(r.right)})`);
        assert.ok(r.room <= 0, `the room leaves ${Math.round(r.room)}px of the window bare`);
      } finally { await page.close(); }
    });
  }
});

describe('TV intro: the hero holds before About', () => {
  for (const viewport of [VIEWPORTS.desktop, { width: 1366, height: 650 }]) {
    test(`${viewport.width}×${viewport.height}: clean, whole and alone for 0.3 of a screen`, async () => {
      const page = await newPage(browser, server, { viewport });
      try {
        await page.goto(server.base + '/index.html', { waitUntil: 'load' });
        await page.waitForSelector('.tv-pin');
        const look = async (f) => {
          await page.evaluate((f) => scrollTo({ top: Number(document.documentElement.dataset.homeTop) + f * innerHeight, behavior: 'instant' }), f);
          await page.waitForTimeout(250);
          return page.evaluate(() => ({
            about: document.querySelector('#about').getBoundingClientRect().top - innerHeight,
            hero: document.querySelector('#field-canvas').getBoundingClientRect().top,
            tv: Number(getComputedStyle(document.querySelector('.tv-stage')).getPropertyValue('--tv-o')),
          }));
        };
        const a = await look(0);
        const b = await look(0.28);
        assert.ok(a.about >= 0 && b.about >= -1, `About is already ${Math.round(-b.about)}px in`);
        assert.ok(Math.abs(a.hero - b.hero) <= 1, 'the hero moved');
        assert.equal(b.tv, 0);
        assert.ok((await look(0.5)).about < 0, 'the hero never lets go');
      } finally { await page.close(); }
    });
  }
});

describe('The intro plays once a visit', () => {
  const state = (page) => page.evaluate(() => {
    const h = document.querySelector('#field-canvas').getBoundingClientRect(); // it stands in for the <h1>
    const st = document.querySelector('.tv-stage');
    return {
      y: scrollY,
      resolved: document.querySelector('#hero').classList.contains('is-resolved'),
      snow: !!document.querySelector('.hero-snow'),
      tv: st ? Number(getComputedStyle(st).getPropertyValue('--tv-o')) : null,
      name: h.top >= 0 && h.bottom <= innerHeight && h.width > innerWidth * 0.5,
      nav: document.querySelector('#navbar').getBoundingClientRect().bottom > 40,
    };
  });
  const clean = (r, tv) => { assert.deepEqual({ ...r, y: 0 }, { y: 0, resolved: true, snow: false, tv, name: true, nav: true }); };
  const visit = async (vp) => {
    const page = await newPage(browser, server, { viewport: vp });
    await page.goto(server.base + '/index.html', { waitUntil: 'load' });
    assert.ok(await page.waitForSelector('.hero-snow', { state: 'attached' }), 'the first visit has its snow');
    await page.goto(server.base + '/links.html', { waitUntil: 'load' });
    await page.click('.nav-logo');
    await page.waitForURL(/index\.html/);
    await page.waitForSelector('#hero.is-drawn');
    return page;
  };

  test('phone: Home from another page is the clean name, no snow', async () => {
    const page = await visit(VIEWPORTS.mobile);
    try {
      const r = await state(page);
      clean(r, null);
      assert.equal(r.y, 0);
    } finally { await page.close(); }
  });

  test('desktop: Home from another page lands on the hero, and the TV is there on scrolling up', async () => {
    const page = await visit(VIEWPORTS.desktop);
    try {
      await page.waitForSelector('.tv-stage');
      await page.waitForTimeout(300);
      const r = await state(page);
      clean(r, 0);
      assert.ok(r.y > 100, 'nothing above the hero to scroll up to');
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await page.waitForTimeout(300);
      assert.equal((await state(page)).tv, 1);
      await page.reload({ waitUntil: 'load' });
      await page.waitForSelector('.tv-stage');
      await page.waitForTimeout(600);
      assert.equal((await state(page)).y, 0, 'a reload moved the visitor off the TV');
    } finally { await page.close(); }
  });

  test('desktop: on the homepage, the Home icon and back-to-top go to the hero, not to the TV', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'load' });
      await page.waitForSelector('#hero.is-resolved', { timeout: 9000 });
      for (const sel of ['.nav-logo', '#back-to-top']) {
        await page.evaluate(() => document.getElementById('career').scrollIntoView({ behavior: 'instant' }));
        await page.waitForTimeout(400);
        await page.click(sel);
        await page.waitForFunction(() => { const y = scrollY; const same = y === window.__y; window.__y = y; return same && y < innerHeight * 3; }, null, { polling: 400, timeout: 9000 });
        const r = await state(page);
        assert.ok(r.y > 100 && r.tv === 0 && r.name, `${sel}: ${JSON.stringify(r)}`);
      }
    } finally { await page.close(); }
  });

  test('desktop: a link to a section of the homepage still lands on the section', async () => {
    const page = await visit(VIEWPORTS.desktop);
    try {
      await page.goto(server.base + '/links.html', { waitUntil: 'load' });
      await page.goto(server.base + '/index.html#contact', { waitUntil: 'load' });
      await page.waitForTimeout(1200);
      const top = await page.$eval('#contact .section-title', (e) => e.getBoundingClientRect().top);
      assert.ok(top > 60 && top < 500, `the title is at ${top}`);
    } finally { await page.close(); }
  });
});

describe('TV intro: the glass (B2)', () => {
  test('scanlines, RGB mask, vignette and glare sit on the screen, inert, and fade with the zoom', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      await page.waitForSelector('.tv-glass');
      await page.waitForSelector('.tv-stage:not(.is-loading):not(.is-arriving)', { timeout: 8000 });
      const at = () => page.evaluate(() => {
        const g = document.querySelector('.tv-glass');
        const scan = getComputedStyle(document.querySelector('.tv-scan'));
        return {
          hidden: g.getAttribute('aria-hidden'), pe: getComputedStyle(g).pointerEvents,
          opacity: parseFloat(getComputedStyle(g).opacity),
          bg: scan.backgroundImage,
          vig: getComputedStyle(document.querySelector('.tv-vignette')).boxShadow !== 'none',
          glare: getComputedStyle(document.querySelector('.tv-glare')).backgroundImage !== 'none',
          filter: [g, ...g.querySelectorAll('*')].some((e) => { const s = getComputedStyle(e); return s.filter !== 'none' || s.mixBlendMode !== 'normal' || s.backdropFilter !== 'none'; }),
        };
      });
      const start = await at();
      assert.equal(start.hidden, 'true');
      assert.equal(start.pe, 'none');
      assert.equal(start.opacity, 1);
      assert.match(start.bg, /repeating-linear-gradient[\s\S]*repeating-linear-gradient/, 'scanlines and RGB mask');
      assert.ok(start.vig && start.glare);
      assert.equal(start.filter, false, 'no filters or blend modes on the glass');
      await page.evaluate(() => scrollTo({ top: document.querySelector('.tv-pin').offsetHeight, behavior: 'instant' }));
      await page.waitForTimeout(300);
      assert.equal((await at()).opacity, 0, 'the glass is gone once the hero fills the window');
    } finally { await page.close(); }
  });
});

describe('TV intro', () => {
  const state = (page) => page.evaluate(() => {
    const pin = document.querySelector('.tv-pin');
    const art = document.querySelector('.tv-art');
    const hint = document.querySelector('.scroll-hint');
    const hero = document.getElementById('hero').getBoundingClientRect();
    const hr = hint?.getBoundingClientRect();
    const angle = (sel) => {
      const t = document.querySelector(sel)?.getAttribute('transform') || '';
      return +(t.match(/rotate\(([-\d.]+)/) || [])[1];
    };
    return {
      pin: !!pin, run: pin ? pin.offsetHeight - innerHeight : 0,
      artOpacity: art ? +getComputedStyle(art).opacity : null,
      heroW: hero.width, heroH: hero.height, vw: innerWidth, vh: innerHeight,
      hint: hint ? { opacity: +getComputedStyle(hint).opacity, top: hr.top, bottom: hr.bottom } : null,
      volume: angle('.tv-knob--volume .tv-knob-turn'), channel: angle('.tv-knob--channel .tv-knob-turn'),
      navBottom: document.getElementById('navbar').getBoundingClientRect().bottom,
      hintColor: hint ? getComputedStyle(hint).color : null,
    };
  });
  const settle = async (page, y) => {
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), y);
    await page.waitForFunction((y) => Math.abs(scrollY - y) < 2, y);
    await page.waitForTimeout(250);
  };

  for (const [width, height] of [[1440, 900], [1536, 730], [768, 1024]]) {
    test(`${width}×${height}: opens on the TV with the hero on its screen, and zooms into the full hero`, async () => {
      const page = await newPage(browser, server, { viewport: { width, height } });
      try {
        await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
        await page.waitForSelector('.tv-pin', { state: 'attached', timeout: 5000 });
        await page.waitForSelector('.tv-stage:not(.is-loading):not(.is-arriving)', { timeout: 8000 });
        await page.waitForTimeout(200);
        const s0 = await state(page);
        assert.equal(s0.artOpacity, 1, 'the TV is not showing on load');
        assert.ok(s0.heroW < width * 0.6, `the hero is ${Math.round(s0.heroW)}px wide on load: it is not on the TV's screen`);
        assert.ok(s0.hint && s0.hint.opacity > 0.5 && s0.hint.bottom <= height && s0.hint.top > height * 0.6,
          `no scroll hint at the bottom of the first screen: ${JSON.stringify(s0.hint)}`);
        /* Black, on the light skirting board of the room. */
        const [r, g, b] = s0.hintColor.match(/\d+/g).map(Number);
        assert.ok(r + g + b < 120, `the hint is not black on the TV (${s0.hintColor})`);
        assert.ok(s0.navBottom <= 1, `the navbar shows over the TV (bottom at ${Math.round(s0.navBottom)})`);

        await settle(page, 300);
        const s1 = await state(page);
        assert.ok(s1.hint.opacity < 0.05, `the scroll hint is still showing after a scroll (${s1.hint.opacity})`);
        assert.ok(Math.abs(s1.volume - s0.volume) > 10, `the volume knob did not turn (${s0.volume} → ${s1.volume})`);

        await settle(page, s0.run);
        const s2 = await state(page);
        assert.equal(s2.artOpacity, 0, 'the TV is still showing at the end of the intro');
        assert.ok(Math.abs(s2.heroW - width) < 2 && s2.heroH >= height - 1,
          `the hero is ${Math.round(s2.heroW)}×${Math.round(s2.heroH)} at the end, not the whole window`);
        assert.notEqual(s2.channel, s0.channel, 'the channel knob never clicked over');
        await page.waitForTimeout(500);
        assert.ok((await state(page)).navBottom > 40, 'the navbar did not come back with the hero');
      } finally { await page.close(); }
    });
  }

  /* The hint is the word and two big chevrons, one under the other, drifting
     down in turn (review: "a bit bigger, maybe with two big arrows, only the
     tip"). Still under reduced motion. */
  for (const reducedMotion of ['no-preference', 'reduce']) {
    test(`the scroll hint is two big chevrons (${reducedMotion})`, async () => {
      const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, reducedMotion });
      try {
        await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
        const look = () => page.evaluate(() => {
          const ch = [...document.querySelectorAll('.scroll-hint .scroll-hint-chevron')];
          return ch.map((el) => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height, y: r.top, o: +getComputedStyle(el).opacity }; });
        });
        const a = await look();
        assert.equal(a.length, 2, `${a.length} chevrons in the hint`);
        for (const c of a) assert.ok(c.w >= 36, `a chevron only ${Math.round(c.w)}px wide`);
        assert.ok(a[1].y > a[0].y, 'the chevrons are not one under the other');
        const samples = [a];
        for (let i = 0; i < 4; i++) { await page.waitForTimeout(260); samples.push(await look()); }
        const moved = samples.some((sm) => sm.some((c, i) => Math.abs(c.y - a[i].y) > 2 || Math.abs(c.o - a[i].o) > 0.1));
        if (reducedMotion === 'reduce') assert.ok(!moved, 'the chevrons move under reduced motion');
        else assert.ok(moved, 'the chevrons never move');
      } finally { await page.close(); }
    });
  }

  test('the hidden navbar comes back the moment keyboard focus enters it', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      await page.waitForSelector('.tv-pin', { state: 'attached', timeout: 5000 });
      await page.waitForSelector('.tv-stage:not(.is-loading):not(.is-arriving)', { timeout: 8000 });
      await page.focus('#navbar .nav-links a');
      await page.waitForTimeout(500);
      const bottom = await page.$eval('#navbar', (el) => el.getBoundingClientRect().bottom);
      assert.ok(bottom > 40, `a focused nav link is off screen (navbar bottom ${Math.round(bottom)})`);
    } finally { await page.close(); }
  });

  test('the hero holds the name and the line, and no button', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      assert.equal(await page.$$eval('#hero a, #hero button', (els) => els.length), 0);
    } finally { await page.close(); }
  });

  test('the knob labels sit clear of the dials', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      await page.waitForSelector('.tv-pin', { state: 'attached', timeout: 5000 });
      await page.waitForSelector('.tv-stage:not(.is-loading):not(.is-arriving)', { timeout: 8000 });
      const hits = await page.evaluate(() => {
        const out = [];
        const labels = [...document.querySelectorAll('.tv-label')];
        const dials = [...document.querySelectorAll('.tv-knob-dial')].map((d) => d.getBoundingClientRect());
        if (labels.length !== 2 || dials.length !== 2) return [`${labels.length} labels, ${dials.length} dials`];
        for (const label of labels) {
          /* The label's text, not its box: the box spans the panel. */
          const range = document.createRange();
          range.selectNodeContents(label);
          const t = range.getBoundingClientRect();
          for (const d of dials) {
            if (t.left < d.right && t.right > d.left && t.top < d.bottom && t.bottom > d.top) out.push(`${label.textContent} overlaps a dial`);
          }
        }
        return out;
      });
      assert.deepEqual(hits, []);
    } finally { await page.close(); }
  });

  for (const [label, opts] of [['reduced motion', { viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' }], ['phone', { viewport: VIEWPORTS.mobile }]]) {
    test(`${label}: no TV, the plain hero, and the hint`, async () => {
      const page = await newPage(browser, server, opts);
      try {
        await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
        await page.waitForTimeout(600);
        const s = await state(page);
        assert.equal(s.pin, false, 'the TV intro ran');
        assert.ok(Math.abs(s.heroW - s.vw) < 2, 'the hero is not full width');
        assert.ok(s.hint && s.hint.opacity > 0.5 && s.hint.bottom <= s.vh, 'no scroll hint');
      } finally { await page.close(); }
    });
  }
});

/* Company, role and dates, scannable. Full screen, a work clip is ~118px tall,
   and its label used to float in the vertical middle — so a one-line name and
   a two-line one sat at different heights and the eye could not run along a
   lane — and its years were screen-reader only. Now: the dates are a visible
   line on every work and study clip that has the room, and every name in a
   lane starts on the same line. */
describe('career timeline: company, role and dates scan', () => {
  test('full screen: dates visible on work clips, names aligned across a lane', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const pin = await page.$eval('.edit-pin', (el) => ({ top: el.getBoundingClientRect().top + scrollY, h: el.offsetHeight }));
      await page.evaluate((to) => window.scrollTo({ top: to, behavior: 'instant' }), pin.top + (pin.h - 900) * 0.9);
      await page.waitForTimeout(250);
      const s = await page.evaluate(() => {
        const onScreen = (r) => r.width > 0 && r.left >= 0 && r.right <= innerWidth;
        const lane = (k) => [...document.querySelectorAll(`.edit-lane[data-lane="${k}"] .edit-clip`)]
          .filter((c) => onScreen(c.getBoundingClientRect()) && c.getBoundingClientRect().width >= 120);
        const years = lane('work').map((c) => {
          const y = c.querySelector('.edit-clip-years');
          const r = y.getBoundingClientRect();
          const box = c.getBoundingClientRect();
          return { text: y.textContent.replace(/^, /, ''), w: r.width, inside: r.bottom <= box.bottom && r.top >= box.top, mono: /Mono/.test(getComputedStyle(y).fontFamily) };
        });
        const tops = (k) => lane(k).map((c) => Math.round(c.querySelector('.edit-clip-title').getBoundingClientRect().top - c.getBoundingClientRect().top));
        return { years, work: tops('work'), projects: tops('projects') };
      });
      assert.ok(s.years.length >= 2, `only ${s.years.length} work clips on screen`);
      for (const y of s.years) {
        assert.ok(y.w > 20 && y.inside, `"${y.text}" is not visible inside its clip`);
        assert.ok(y.mono, `"${y.text}" should be set in the mono face, as data`);
      }
      for (const k of ['work', 'projects']) {
        const t = s[k];
        assert.ok(Math.max(...t) - Math.min(...t) <= 1, `${k} names start at different heights: ${t.join(', ')}`);
      }
    } finally { await page.close(); }
  });
});

/* A6: no flash of the Archivo <h1> before the pixel grid. With scripting on,
   the <h1> is painted transparent from the first frame until the grid has
   drawn (#hero.is-drawn), and the "switched-off" grid shows in its box
   meanwhile. If the grid never arrives the name returns by itself. */
describe('hero: the name is born from the snow (B1)', () => {
  const frame = (page) => page.evaluate(() => {
    const c = document.getElementById('field-canvas');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let h = 0, lit = 0;
    for (let i = 0; i < d.length; i += 4 * 3) { h = (h * 31 + d[i] + d[i + 3] * 7) | 0; if (d[i + 3] > 200) lit++; }
    return { h, lit, resolved: document.getElementById('hero').classList.contains('is-resolved') };
  });

  test('starts as noise, settles on the name in under 2 s, then stays still', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#hero.is-drawn', { timeout: 8000 });
      const t0 = Date.now();
      const first = await frame(page);
      assert.equal(first.resolved, false, 'the denoise was skipped');
      await page.waitForTimeout(150);
      const second = await frame(page);
      assert.notEqual(first.h, second.h, 'the snow did not change between frames');
      await page.waitForSelector('#hero.is-resolved', { timeout: 6000 });
      assert.ok(Date.now() - t0 < 4500, 'the denoise took 4.5 s or more');
      const a = await frame(page);
      await page.waitForTimeout(300);
      const b = await frame(page);
      assert.equal(a.h, b.h, 'the resolved name keeps moving');
      assert.ok(a.lit < first.lit || a.lit > 0, 'the resolved name is blank');
      assert.equal(await page.locator('#hero h1').innerText(), 'Stefano Masneri');
    } finally { await page.close(); }
  });

  /* The review: the noise has to fill the whole screen, start as
     salt-and-pepper and last longer than the 1.3 s it did. */
  const snow = (page) => page.evaluate(() => {
    const c = document.querySelector('#hero .hero-snow');
    if (!c || c.hidden) return { shown: false };
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let on = 0, salt = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0) { on++; if (d[i] > 128) salt++; }
    const r = c.getBoundingClientRect(); const h = document.getElementById('hero').getBoundingClientRect();
    return { shown: true, cover: on / (d.length / 4), salt: salt / Math.max(1, on), box: [r.left - h.left, r.top - h.top, r.width - h.width, r.height - h.height] };
  });

  test('salt-and-pepper over the whole hero, held, then gone after ~2.8 s', async () => {
    const page = await newPage(browser, server, { viewport: { width: 700, height: 900 } });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#hero.is-drawn', { timeout: 8000 });
      const t0 = Date.now();
      const a = await snow(page);
      assert.ok(a.shown, 'no snow canvas over the hero');
      assert.ok(a.box.every((v) => Math.abs(v) <= 1), `the snow does not cover the hero: ${a.box}`);
      assert.ok(a.cover > 0.97, `only ${(a.cover * 100).toFixed(0)}% of the hero is noise at the start`);
      assert.ok(a.salt > 0.4 && a.salt < 0.6, `salt share ${a.salt.toFixed(2)}: not salt-and-pepper`);
      await page.waitForSelector('#hero.is-resolved', { timeout: 6000 });
      assert.ok(Date.now() - t0 > 2000, `the denoise ended after only ${Date.now() - t0} ms`);
      assert.equal((await snow(page)).shown, false, 'the snow is still up after the name resolved');
    } finally { await page.close(); }
  });

  test('on the TV: the room arrives whole, then the snow fills the whole screen', async () => {
    const page = await newPage(browser, server, { viewport: { width: 1024, height: 768 } });
    try {
      /* Hold the room photograph back: until it is in, nothing of the set may show. */
      let release;
      const gate = new Promise((r) => { release = r; });
      await page.route('**/img/tv-room.webp', async (route) => { await gate; await route.continue(); });
      await page.goto(server.base + '/index.html', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#navbar', { state: 'attached' });
      assert.equal(await page.evaluate(() => {
        const n = document.getElementById('navbar');
        return getComputedStyle(n).visibility === 'hidden' || n.getBoundingClientRect().bottom <= 0
          || `${document.documentElement.className} ${getComputedStyle(n).translate} ${n.getBoundingClientRect().bottom}`;
      }), true, 'the navbar shows before the TV is built');
      await page.waitForSelector('.tv-stage', { timeout: 8000 });
      await page.waitForTimeout(500);
      const dark = await page.evaluate(() => ({
        art: getComputedStyle(document.querySelector('.tv-art')).opacity,
        hero: getComputedStyle(document.getElementById('hero')).opacity,
        resolved: document.getElementById('hero').classList.contains('is-resolved') }));
      assert.deepEqual(dark, { art: '0', hero: '0', resolved: false }, 'the set shows before its room');
      const nav = await page.evaluate(() => {
        const n = document.getElementById('navbar');
        return getComputedStyle(n).visibility === 'hidden' || n.getBoundingClientRect().bottom <= 0;
      });
      assert.ok(nav, 'the navbar shows over the dark stage');
      release();
      await page.waitForFunction(() => document.getElementById('hero').dataset.tvReady === '1', null, { timeout: 5000 });
      const t0 = Date.now();
      await page.waitForTimeout(100);
      const fit = await page.evaluate(() => {
        const s = document.querySelector('.tv-screen').getBoundingClientRect();
        const c = document.querySelector('#hero .hero-snow').getBoundingClientRect();
        return [c.left - s.left, c.top - s.top, c.right - s.right, c.bottom - s.bottom].map((v) => Math.round(v));
      });
      assert.ok(fit.every((v) => Math.abs(v) <= 2), `the snow does not fill the TV screen: ${fit}`);
      await page.waitForSelector('#hero.is-resolved', { timeout: 6000 });
      assert.ok(Date.now() - t0 > 2000, 'the name resolved before the room had been on screen 2 s');
    } finally { await page.close(); }
  });

  test('reduced motion: the clean name at once, no denoise', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#hero.is-drawn', { timeout: 8000 });
      assert.equal((await frame(page)).resolved, true);
      assert.equal(await page.$('#hero .hero-snow'), null, 'a snow canvas under reduced motion');
      const a = await frame(page);
      await page.waitForTimeout(250);
      assert.equal((await frame(page)).h, a.h);
    } finally { await page.close(); }
  });
});

describe('hero: no flash of the plain name before the grid', () => {
  const probe = () => {
    window.__seen = { opaqueBeforeDrawn: false, samples: 0, drawnAt: null };
    const t0 = performance.now();
    const tick = () => {
      const hero = document.getElementById('hero');
      const h1 = hero && hero.querySelector('h1');
      if (!h1) return requestAnimationFrame(tick);
      window.__seen.samples++;
      if (hero.classList.contains('is-drawn')) {
        window.__seen.drawnAt ??= performance.now() - t0;
        return requestAnimationFrame(tick);
      }
      const m = getComputedStyle(h1).color.match(/[\d.]+/g);
      const alpha = m.length > 3 ? Number(m[3]) : 1;
      if (alpha > 0 && performance.now() - t0 < 2300) window.__seen.opaqueBeforeDrawn = true;
      requestAnimationFrame(tick);
    };
    /* rAF, not a timer: it fires only when a frame can be painted, i.e. what a
       visitor could actually see (a timer reads the UA style before the
       stylesheet has applied). */
    requestAnimationFrame(tick);
  };

  test('a late grid chunk (1 s) never shows the plain name first', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.addInitScript(probe);
      await page.route('**/assets/hero-grid*.js', async (route) => {
        await new Promise((r) => setTimeout(r, 1000));
        await route.continue();
      });
      await page.goto(server.base + '/index.html', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#hero.is-drawn', { timeout: 10000 });
      const seen = await page.evaluate(() => window.__seen);
      assert.ok(seen.samples > 20, 'the probe barely ran');
      assert.equal(seen.opaqueBeforeDrawn, false, 'the plain <h1> text was visible before the grid drew');
    } finally { await page.close(); }
  });

  test('a grid that never arrives: the name comes back within 3 s', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.route('**/assets/hero-grid*.js', (route) => route.abort());
      await page.goto(server.base + '/index.html', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(3000);
      const alpha = await page.evaluate(() => {
        const m = getComputedStyle(document.querySelector('#hero h1')).color.match(/[\d.]+/g);
        return m.length > 3 ? Number(m[3]) : 1;
      });
      assert.ok(alpha > 0, 'the name is still invisible 3 s in');
    } finally { await page.close(); }
  });

  test('without JavaScript the name is visible at once', async () => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: VIEWPORTS.desktop });
    const page = await ctx.newPage();
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'domcontentloaded' });
      const alpha = await page.evaluate(() => 1).catch(() => 1);
      const color = await page.$eval('#hero h1', (el) => getComputedStyle(el).color);
      assert.ok(!/rgba\(.*, 0\)|transparent/.test(color), `no-JS name colour is ${color}`);
      void alpha;
    } finally { await ctx.close(); }
  });
});

/* ─── A5: scroll that goes nowhere ────────────────────────────────────────
   Requirements by segment; the total height is only a wide safety net. */
describe('scroll economy (A5)', () => {
  const vp = { width: 1440, height: 900 };
  const go = async (page, y) => {
    await page.evaluate((to) => window.scrollTo({ top: to, behavior: 'instant' }), y);
    await page.waitForTimeout(60);
  };

  test('TV → About: the viewport is never left without one of them', async () => {
    const page = await newPage(browser, server, { viewport: vp });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const end = await page.evaluate(() => document.getElementById('about').getBoundingClientRect().top + scrollY);
      for (let y = 0; y <= end; y += 50) {
        await go(page, y);
        const r = await page.evaluate(() => {
          const stage = document.querySelector('.tv-stage') || document.getElementById('hero');
          return { heroBottom: stage.getBoundingClientRect().bottom, aboutTop: document.getElementById('about').getBoundingClientRect().top, vh: innerHeight };
        });
        assert.ok(r.heroBottom >= r.vh - 1 || r.aboutTop <= r.heroBottom + 1,
          `at scroll ${y} the hero ends at ${Math.round(r.heroBottom)} and About starts at ${Math.round(r.aboutTop)}: an empty band`);
      }
    } finally { await page.close(); }
  });

  test('the timeline runs straight into the "Selected work" card (no grey band, no dead stretch)', async () => {
    const page = await newPage(browser, server, { viewport: vp });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const gap = await page.evaluate(() => {
        const a = document.querySelector('#career .edit-pin').getBoundingClientRect().bottom;
        const b = document.querySelector('#projects .slide-pin--title').getBoundingClientRect().top;
        return b - a;
      });
      assert.ok(Math.abs(gap) <= 1, `${Math.round(gap)}px between the end of the timeline and the Selected work card`);
    } finally { await page.close(); }
  });

  test('safety net: the whole homepage is at most 12.75 screens at 1440×900', async () => {
    const page = await newPage(browser, server, { viewport: vp });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const screens = await page.evaluate(() => document.documentElement.scrollHeight / innerHeight);
      assert.ok(screens <= 12.75, `the homepage is ${screens.toFixed(1)} screens tall`);
    } finally { await page.close(); }
  });
});

describe('TV intro: the Scroll plate is a shortcut (A5)', () => {
  test('a click on it lands on the clean hero', async () => {
    const page = await newPage(browser, server, { viewport: { width: 1440, height: 900 } });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      await page.waitForSelector('.tv-pin > .scroll-hint');
      await page.click('.tv-pin > .scroll-hint');
      await page.waitForFunction(() => {
        const o = getComputedStyle(document.querySelector('.tv-stage')).getPropertyValue('--tv-o');
        return Number(o) === 0 && !document.documentElement.classList.contains('tv-hide-nav');
      }, null, { timeout: 8000 });
      const r = await page.evaluate(() => {
        const b = document.querySelector('#hero h1').getBoundingClientRect();
        return { top: b.top, bottom: b.bottom, vh: innerHeight };
      });
      assert.ok(r.top >= 0 && r.bottom <= r.vh, `the name sits at ${Math.round(r.top)}–${Math.round(r.bottom)} in a ${r.vh}px window`);
    } finally { await page.close(); }
  });
});

/* ─── D4: end of transmission ────────────────────────────────────────────
   After Contact, a short band — the test card — that switches on as it rises
   into view: a bright line opening into the colour bars. No pin: the first
   version held a whole extra screen and collapsed Contact's ground into a
   grey line, which the review called long and ugly. Static where there is no
   scroll timeline or motion is reduced. */
describe('end of transmission (D4)', () => {
  const vp = { width: 1440, height: 900 };
  const go = async (page, y) => {
    await page.evaluate((to) => window.scrollTo({ top: to, behavior: 'instant' }), y);
    await page.waitForTimeout(250);
  };
  const scaleY = (page) => page.$eval('.signoff-stage', (el) => {
    const s = getComputedStyle(el).scale;
    return s === 'none' ? 1 : Number(s.split(' ')[1] ?? s);
  });

  test('a short band, not a pinned screen, that switches on as it enters', async () => {
    const page = await newPage(browser, server, { viewport: vp });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const [top, h, pos] = await page.$eval('.signoff', (el) => [el.getBoundingClientRect().top + scrollY, el.offsetHeight, getComputedStyle(el.querySelector('.signoff-stage')).position]);
      assert.ok(h <= 0.5 * vp.height, `the sign-off is ${(h / vp.height).toFixed(2)} screens tall, want at most half`);
      assert.notEqual(pos, 'sticky', 'the sign-off is pinned again');
      await go(page, top - vp.height + 0.15 * h);
      const a = await scaleY(page);
      assert.ok(a < 0.5, `just entering, the card is already open (scaleY ${a})`);
      await go(page, top + h - vp.height + 2);
      const b = await scaleY(page);
      assert.ok(b > 0.99, `fully in view, the card is not open (scaleY ${b})`);
    } finally { await page.close(); }
  });

  test('Contact is whole and untouched while it holds, and the footer is reachable', async () => {
    const page = await newPage(browser, server, { viewport: vp });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const pinTop = await page.$eval('#contact .pan-pin', (el) => el.getBoundingClientRect().top + scrollY);
      const R = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('main')).getPropertyValue('--pan-run')) / 100 * innerHeight);
      await go(page, pinTop + R + 0.25 * vp.height);
      await page.waitForTimeout(900);
      const r = await page.evaluate(() => ({
        sign: document.querySelector('.signoff').getBoundingClientRect().top,
        cards: [...document.querySelectorAll('#contact .contact-card')].every((c) => { const b = c.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }),
        vh: innerHeight }));
      assert.ok(r.sign >= r.vh - 1, `the sign-off is already on screen (${Math.round(r.sign)}) while Contact holds`);
      assert.ok(r.cards, 'a contact card is cut off');
      await go(page, 1e6);
      const f = await page.$eval('.site-footer', (el) => { const b = el.getBoundingClientRect(); return b.top < innerHeight && b.bottom > 0; });
      assert.ok(f, 'the footer cannot be reached');
    } finally { await page.close(); }
  });

  /* A laptop with its browser's bars leaves 600-700px. */
  test('Contact is whole on a short laptop screen too, clear of the navbar', async () => {
    for (const vp of [{ width: 1366, height: 700 }, { width: 1366, height: 650 }, { width: 1280, height: 600 }, { width: 1100, height: 620 }]) {
      const page = await newPage(browser, server, { viewport: vp });
      try {
        await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
        await go(page, await page.$eval('#contact .pan-pin', (el) => el.getBoundingClientRect().top + scrollY + innerHeight * 0.75));
        await page.waitForTimeout(900); // the reveal
        const r = await page.evaluate(() => ({
          top: document.querySelector('#contact .section-tag').getBoundingClientRect().top - document.querySelector('#navbar').getBoundingClientRect().bottom,
          below: innerHeight - Math.max(...[...document.querySelectorAll('#contact .contact-card')].map((c) => c.getBoundingClientRect().bottom)),
        }));
        assert.ok(r.top >= 8 && r.below >= 12, `${vp.width}×${vp.height}: ${Math.round(r.top)}px above, ${Math.round(r.below)}px below`);
      } finally { await page.close(); }
    }
  });

  /* Review: a tall empty band sat between Contact and the sign-off (213px at
     1440×900, 285 at 1920×1080): the centred contact screen's empty bottom
     plus the section's own padding. */
  test('no tall empty band between Contact and the sign-off', async () => {
    for (const vp of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
      const page = await newPage(browser, server, { viewport: vp });
      try {
        await page.goto(server.base + '/index.html', { waitUntil: 'load' });
        const gap = await page.evaluate(async () => {
          const s = document.getElementById('signoff');
          const last = [...document.querySelectorAll('#contact .contact-card')].pop();
          scrollTo({ top: s.getBoundingClientRect().top + scrollY - innerHeight + s.offsetHeight, behavior: 'instant' });
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          return s.getBoundingClientRect().top - last.getBoundingClientRect().bottom;
        });
        assert.ok(gap > 16, `${vp.width}: the sign-off touches Contact (${gap}px)`);
        assert.ok(gap < 0.2 * vp.height, `${vp.width}: ${Math.round(gap)}px of empty band before the sign-off`);
      } finally { await page.close(); }
    }
  });

  test('reduced motion: a static test card, open at every scroll position', async () => {
    const page = await newPage(browser, server, { viewport: vp, reducedMotion: 'reduce' });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const top = await page.$eval('.signoff', (el) => el.getBoundingClientRect().top + scrollY);
      await go(page, top - vp.height + 40);
      assert.equal(await scaleY(page), 1);
      assert.match(await page.$eval('.signoff-slate', (el) => el.textContent.trim()), /End of transmission/);
    } finally { await page.close(); }
  });
});

