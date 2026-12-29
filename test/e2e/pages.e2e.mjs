/* ─────────────────────────────────────────────────────────────────────────────
   pages.e2e.mjs — every page, at every width, loads clean.

   The page list is read from dist/ rather than hard-coded, so adding a page
   adds coverage automatically instead of quietly shipping untested.

   The layout assertions here are the cheap kind that catch expensive bugs: a
   page that scrolls sideways, text that has overflowed its box, an element
   pushed off-screen. None of these can be seen without a layout engine, which
   is why none of the 780 static tests can see them.
   ───────────────────────────────────────────────────────────────────────────── */
import assert from 'node:assert/strict';
import test, { after, before, describe } from 'node:test';

import {
  VIEWPORTS, allPages, blockExternalRequests, collectPageErrors, launchBrowser, newPage, scrollThrough, startServer,
} from './harness.mjs';

let server, browser, PAGES;

before(async () => {
  server = await startServer();
  browser = await launchBrowser();
  PAGES = allPages();
  assert.ok(PAGES.length >= 8, `expected the built site, found ${PAGES.length} pages`);
});
after(async () => {
  await browser?.close();
  await server?.close();
});

describe('smoke: every page loads without errors', () => {
  test('no console errors or uncaught exceptions on any page', async () => {
    const failures = [];
    for (const path of allPages()) {
      const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
      const errors = collectPageErrors(page);
      try {
        const res = await page.goto(server.base + path, { waitUntil: 'networkidle' });
        if (path !== '/404.html' && res && res.status() >= 400) {
          failures.push(`${path}: HTTP ${res.status()}`);
        }
        await scrollThrough(page);
        if (errors.length) failures.push(`${path}: ${errors.join(' | ')}`);
      } finally { await page.close(); }
    }
    assert.deepEqual(failures, []);
  });

  test('every page has a non-empty, unique title', async () => {
    const titles = new Map();
    for (const path of allPages()) {
      const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
      try {
        await page.goto(server.base + path, { waitUntil: 'domcontentloaded' });
        const title = (await page.title()).trim();
        assert.ok(title.length > 0, `${path} has an empty <title>`);
        assert.ok(!titles.has(title), `${path} duplicates the title of ${titles.get(title)}: "${title}"`);
        titles.set(title, path);
      } finally { await page.close(); }
    }
  });

  test('every page renders a main landmark and a level-1 heading', async () => {
    for (const path of allPages()) {
      const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
      try {
        await page.goto(server.base + path, { waitUntil: 'domcontentloaded' });
        const shape = await page.evaluate(() => ({
          main: !!document.querySelector('main, [role="main"]'),
          h1: document.querySelectorAll('h1').length,
        }));
        assert.ok(shape.main, `${path} has no <main> landmark`);
        assert.equal(shape.h1, 1, `${path} has ${shape.h1} <h1> elements, expected exactly 1`);
      } finally { await page.close(); }
    }
  });
});

describe('layout: nothing is pushed outside the viewport', () => {
  /* This asserted `doc.scrollWidth <= doc.clientWidth` for most of its life,
     which made it a test that could not fail.

     css/styles.css puts `overflow-x: clip` on both html and body (§2). A clip
     container is not a scroll container, so its scrollWidth is its clientWidth
     no matter what sticks out of it — the early return on line 1 was therefore
     always taken and the per-element loop below it was unreachable code.
     Measured directly: injecting a 3000px-wide <div> into a 390px viewport
     left scrollWidth at 390 and the assertion green. Fifteen pages times three
     viewports of assertions, none of which could ever go red.

     Two real bugs went through the gap, and both are the same shape — content
     pushed off the right edge with no scrollbar to admit it:

       · the navbar between 681 and 835px (the ⌘K chip up to 146px off-screen,
         "Contact" entirely gone below ~705px, both still keyboard-focusable);
       · the five-column table on projects/aroundtheworld.html at 390px, whose
         last column started 15px past the right edge.

     So the question has to be asked of each element about the viewport, never
     of the document about itself: `overflow-x: clip` converts every horizontal
     overflow from a visible scrollbar into silent truncation, which is exactly
     the failure mode a layout test exists to catch. Clipping is not overflow.

     What is deliberately not a failure: an element sticking out of an ancestor
     that clips or scrolls on purpose (.table-scroll, a rounded card, a canvas
     box). The ancestor walk below stops *before* body precisely because
     html/body carry the clip — including them would make every element
     "handled by an ancestor" and hand the test straight back its no-op. */
  const BANDS = [
    ['mobile', VIEWPORTS.mobile],
    ['small', VIEWPORTS.small],
    ['tablet', VIEWPORTS.tablet],
    /* 820px is iPad portrait and the widest width at which the navbar used to
       clip. It is here because a breakpoint set slightly too low looks
       identical to a correct one at every other width in this list. */
    ['tablet-wide', { width: 820, height: 1180 }],
  ];

  for (const [label, viewport] of BANDS) {
    test(`nothing sits outside the viewport at ${label} (${viewport.width}px)`, async () => {
      const failures = [];
      for (const path of allPages()) {
        const page = await newPage(browser, server, { viewport });
        try {
          await page.goto(server.base + path, { waitUntil: 'networkidle' });
          await scrollThrough(page);
          const offenders = await page.evaluate(() => {
            const vw = document.documentElement.clientWidth;
            const slack = 2;   /* sub-pixel rounding */
            const out = [];

            /* True when something between el and <body> deliberately clips or
               scrolls, so the overflow is contained and reachable. */
            const containedByAncestor = (el) => {
              for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
                const ox = getComputedStyle(p).overflowX;
                if (ox && ox !== 'visible') return true;
              }
              return false;
            };

            for (const el of document.querySelectorAll('body *')) {
              const cs = getComputedStyle(el);
              if (cs.display === 'none' || cs.visibility === 'hidden') continue;
              const r = el.getBoundingClientRect();
              /* Tracking pixels and 1x1 .visually-hidden clips are parked
                 off-canvas on purpose. */
              if (r.width <= 2 || r.height <= 2) continue;
              if (el.closest('.visually-hidden')) continue;
              const over = Math.max(r.right - vw, -r.left);
              if (over <= slack) continue;
              if (containedByAncestor(el)) continue;
              out.push({
                over: Math.round(over),
                side: (r.right - vw) >= -r.left ? 'right' : 'left',
                tag: el.tagName.toLowerCase(),
                cls: el.className.toString().slice(0, 50),
                text: (el.textContent || '').trim().slice(0, 30),
              });
            }
            /* Widest first — the outermost offender is usually the cause and
               the rest are its children riding along. */
            out.sort((a, b) => b.over - a.over);
            return out.slice(0, 5);
          });
          if (offenders.length) failures.push(`${path}: ${JSON.stringify(offenders)}`);
        } finally { await page.close(); }
      }
      assert.deepEqual(failures, []);
    });
  }

  /* The guard on the guard. The assertion above is only meaningful while it
     can still see an element that leaves the viewport — and the reason it
     stopped being meaningful last time was a stylesheet change nowhere near
     this file. So plant one and require the detector to find it. */
  test('the detector actually detects (canary)', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.mobile });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'load' });
      const found = await page.evaluate(() => {
        const canary = document.createElement('div');
        canary.style.cssText = 'width:3000px;height:80px';
        canary.className = 'overflow-canary';
        document.body.appendChild(canary);
        const vw = document.documentElement.clientWidth;
        const r = canary.getBoundingClientRect();
        const seen = (r.right - vw) > 2;
        canary.remove();
        return { seen, right: Math.round(r.right), viewport: vw };
      });
      assert.ok(
        found.seen,
        `a 3000px-wide element was not registered as leaving the ${found.viewport}px viewport `
        + `(measured right edge ${found.right}) — the overflow detector above is a no-op`,
      );
    } finally { await page.close(); }
  });
});

describe('layout: text is not clipped by its container', () => {
  test('no visible text overflows its box at 375px', async () => {
    /* The narrowest common phone. Reported once already as "text overflowing
       the small rectangles" on iPhone. */
    const failures = [];
    for (const path of allPages()) {
      const page = await newPage(browser, server, { viewport: VIEWPORTS.small });
      try {
        await page.goto(server.base + path, { waitUntil: 'networkidle' });
        await scrollThrough(page);
        const clipped = await page.evaluate(() => {
          const bad = [];
          const SELECTORS = '.project-card, .pub-item, .contact-card, .link-card, .btn, .skill-tag, .project-tag';
          for (const el of document.querySelectorAll(SELECTORS)) {
            const cs = getComputedStyle(el);
            if (cs.overflow === 'hidden' || cs.overflowX === 'hidden') continue;
            if (el.scrollWidth > el.clientWidth + 2) {
              bad.push(`${el.className.toString().split(' ')[0]} (${el.scrollWidth} > ${el.clientWidth})`);
            }
          }
          return bad;
        });
        if (clipped.length) failures.push(`${path}: ${clipped.join(', ')}`);
      } finally { await page.close(); }
    }
    assert.deepEqual(failures, []);
  });
});

describe('assets: nothing 404s', () => {
  test('every request a page makes succeeds', async () => {
    const failures = [];
    for (const path of allPages()) {
      const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
      const bad = [];
      page.on('response', (res) => {
        const url = res.url();
        if (url.includes('goatcounter')) return;      /* external, offline in CI */
        if (res.status() >= 400) bad.push(`${res.status()} ${url.replace(server.base, '')}`);
      });
      try {
        await page.goto(server.base + path, { waitUntil: 'networkidle' });
        await scrollThrough(page);
        if (bad.length) failures.push(`${path}: ${bad.join(', ')}`);
      } finally { await page.close(); }
    }
    assert.deepEqual(failures, []);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   Every image renders at the shape it actually is.

   The width/height attributes on `<img>` exist for CLS protection, and they
   are also a presentational hint: `height="1024"` sets `height: 1024px`, which
   is not `auto`. So an image whose intrinsic width exceeds its column has its
   width clamped by `max-width: 100%` while its height stays pinned at the
   attribute, and the picture is stretched vertically. The UA `aspect-ratio:
   attr(width)/attr(height)` rule cannot save it, because that rule only
   applies when height is auto.

   It shipped. Every body figure on every project page wider than the 760px
   prose measure was drawn too tall — the ARoundTheWorld survey plots, at
   2030x575 in a 1020px box, at nearly double their real height. Nothing in
   the static suite can see it (the markup is correct and the CSS is valid),
   and it survives a screenshot review too, because a diagram stretched by a
   consistent factor still looks like a diagram.

   Measured against naturalWidth/naturalHeight rather than the attributes, so
   a wrong attribute pair is caught by the same assertion.
   ───────────────────────────────────────────────────────────────────────────── */
/* Only the geometry checks need every image's intrinsic size. A vertical
   scroll does not load off-screen horizontal carousel cards, and enhancement
   may remove their nodes while an event-based wait is pending. Ask the
   browser to load them for this test alone, then poll the current DOM with a
   deadline. The production lazy-loading behaviour is tested separately. */
async function loadImagesForGeometry(page) {
  await page.evaluate(() => {
    for (const img of document.images) {
      if (!img.complete) img.loading = 'eager';
    }
  });
  try {
    await page.waitForFunction(() => [...document.images].every((img) => img.complete),
      null, { timeout: 15_000 });
  } catch (error) {
    const pending = await page.evaluate(() => [...document.images]
      .filter((img) => !img.complete).map((img) => img.getAttribute('src')));
    throw new Error(`${page.url()}: images did not finish loading: ${pending.join(', ')}`, { cause: error });
  }
}

describe('layout: images are not stretched', () => {
  test('the geometry check also loads a lazy image far outside the viewport', async () => {
    const page = await newPage(browser, server);
    try {
      await page.route('**/lazy-image-fixture.html', (route) => route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><img id="lazy-probe" loading="lazy" ' +
          'style="position:absolute;top:20000px;left:20000px;width:640px;height:360px" ' +
          'src="/img/thumbs/gaussian-nerf.webp">',
      }));
      await page.goto(server.base + '/lazy-image-fixture.html', { waitUntil: 'load' });
      assert.equal(await page.$eval('#lazy-probe', (img) => img.complete), false);
      await loadImagesForGeometry(page);
      assert.ok(await page.$eval('#lazy-probe', (img) => img.complete && img.naturalWidth > 0));
    } finally { await page.close(); }
  });

  for (const [name, viewport] of Object.entries(VIEWPORTS)) {
    test(`every rendered image keeps its intrinsic ratio at ${name}`, async () => {
      const failures = [];
      for (const path of allPages()) {
        const page = await newPage(browser, server, { viewport });
        try {
          await page.goto(server.base + path, { waitUntil: 'load' });
          await scrollThrough(page);
          await loadImagesForGeometry(page);
          const bad = await page.evaluate(() => [...document.images]
            .filter((img) => img.naturalWidth > 0 && img.getBoundingClientRect().width > 0)
            /* `object-fit` other than `fill` preserves the ratio inside the box
               by cropping or letterboxing, so a box of a different shape is the
               point rather than the bug — the About portrait is a square file
               in a taller frame. `fill` is the default, and the only value that
               can stretch. */
            .filter((img) => getComputedStyle(img).objectFit === 'fill')
            .map((img) => {
              /* The content box, not the border box: a framed figure pads the
                 image, and padding is not part of the picture. */
              const r = img.getBoundingClientRect();
              const cs = getComputedStyle(img);
              const px = (v) => parseFloat(cs[v]) || 0;
              const w = r.width - px('paddingLeft') - px('paddingRight')
                - px('borderLeftWidth') - px('borderRightWidth');
              const h = r.height - px('paddingTop') - px('paddingBottom')
                - px('borderTopWidth') - px('borderBottomWidth');
              return {
                src: img.getAttribute('src'),
                natural: img.naturalWidth / img.naturalHeight,
                drawn: w / h,
                box: `${Math.round(w)}x${Math.round(h)}`,
                intrinsic: `${img.naturalWidth}x${img.naturalHeight}`,
              };
            })
            /* 2% covers sub-pixel rounding. */
            .filter((m) => Math.abs(m.drawn - m.natural) / m.natural > 0.02));
          for (const m of bad) {
            failures.push(`${path}: ${m.src} is ${m.intrinsic} but drawn ${m.box}`);
          }
        } finally { await page.close(); }
      }
      assert.deepEqual(failures, [],
        `these images are stretched — the usual cause is a missing \`height: auto\`:\n  ${failures.join('\n  ')}`);
    });
  }
});

/* ─────────────────────────────────────────────────────────────────────────────
   Wide figures stay readable on a phone (#182).

   `.post` is capped at 760px for line length, and a framed figure's breakout
   to `min(96vw, 1020px)` is a no-op at 390px — 96vw is 374. So a 1536px poster
   was being scaled to 0.24x and an 11px label inside it landed under 3 CSS
   pixels. Pinch-zoom works (the viewport meta allows it), but a figure drawn
   that small does not look like something worth zooming into.

   The fix is the pattern `.table-scroll` already established: below the
   breakpoint the figure is its own horizontal scroller and the content renders
   large enough to read. Two halves, and both are asserted here, because
   shipping the first without the second trades one bug for another:

     · the content is not squeezed to the viewport (CONTENT_FLOOR), and
     · the scroller is keyboard-reachable — an unfocusable scroll region is
       WCAG 2.1.1, and axe's scrollable-region-focusable is tagged wcag2a.

   The desktop case is asserted too, in the opposite direction: the mechanism
   must stay confined to narrow viewports. A scroller that appears at 1440,
   where everything already fits, would be a regression nothing else would
   report.
   ───────────────────────────────────────────────────────────────────────────── */
const WIDE_FIGURES = '.post figure .figure-scroll';

/* Below this the figure is not really readable, and above ~1100 the pan gets
   long enough that a reader gives up. It is a floor, not the chosen width. */
const CONTENT_FLOOR = 700;

const measureWideFigures = (page) => page.evaluate((sel) => [...document.querySelectorAll(sel)]
  .map((el) => ({
    cls: el.className || el.tagName.toLowerCase(),
    clientWidth: el.clientWidth,
    scrollWidth: el.scrollWidth,
    tabIndex: el.tabIndex,
    role: el.getAttribute('role'),
    label: el.getAttribute('aria-label'),
    overflowX: getComputedStyle(el).overflowX,
  })), WIDE_FIGURES);

describe('layout: wide figures are readable on a phone', () => {
  test('at 390px a wide figure scrolls instead of shrinking, and can be focused', async () => {
    const failures = [];
    let seen = 0;
    for (const path of allPages()) {
      const page = await newPage(browser, server, { viewport: VIEWPORTS.mobile });
      try {
        await page.goto(server.base + path, { waitUntil: 'load' });
        await scrollThrough(page);
        for (const f of await measureWideFigures(page)) {
          seen += 1;
          if (f.scrollWidth < CONTENT_FLOOR) {
            failures.push(`${path}: ${f.cls} content is only ${f.scrollWidth}px wide`);
          }
          if (!['auto', 'scroll'].includes(f.overflowX)) {
            failures.push(`${path}: ${f.cls} has overflow-x: ${f.overflowX}, so the content is cut off`);
          }
          if (f.scrollWidth > f.clientWidth && f.tabIndex < 0) {
            failures.push(`${path}: ${f.cls} scrolls but is not focusable (WCAG 2.1.1)`);
          }
          if (f.scrollWidth > f.clientWidth && !(f.role && f.label)) {
            failures.push(`${path}: ${f.cls} is a focus stop with no role/aria-label`);
          }
        }
      } finally { await page.close(); }
    }
    assert.ok(seen >= 8, `expected the wide figures to be found, saw ${seen}`);
    assert.deepEqual(failures, [], `\n  ${failures.join('\n  ')}`);
  });

  test('at 1440px no wide figure needs to scroll', async () => {
    const failures = [];
    for (const path of allPages()) {
      const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
      try {
        await page.goto(server.base + path, { waitUntil: 'load' });
        await scrollThrough(page);
        for (const f of await measureWideFigures(page)) {
          if (f.scrollWidth > f.clientWidth + 1) {
            failures.push(`${path}: ${f.cls} scrolls at 1440 (${f.scrollWidth} in ${f.clientWidth})`);
          }
        }
      } finally { await page.close(); }
    }
    assert.deepEqual(failures, [],
      `the phone treatment has leaked on to the desktop layout:\n  ${failures.join('\n  ')}`);
  });
});
