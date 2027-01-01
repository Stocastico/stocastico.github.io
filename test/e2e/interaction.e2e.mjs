/* ─────────────────────────────────────────────────────────────────────────────
   interaction.e2e.mjs — the chrome still works after you use the site.

   Two categories here, and the second is the interesting one.

   The first is ordinary: the mobile menu opens, ⌘K opens, the theme toggle
   toggles, the palette dots repaint. Unit tests with DOM stubs cover some of
   this already, but a stub cannot tell you whether the button is reachable, on
   screen, and not covered by something else.

   The second is lifecycle, and no stub can reach it at all. A browser may
   freeze a page into the back/forward cache instead of unloading it, and
   restore it later with no reload and no DOMContentLoaded. The site tore
   itself down on that freeze, so Back returned a page whose hero, navbar,
   ⌘K palette and back-to-top were all dead. That is only observable with a
   real browser doing a real history navigation, with bfcache enabled.
   ───────────────────────────────────────────────────────────────────────────── */
import assert from 'node:assert/strict';
import test, { after, before, describe } from 'node:test';

import { PROJECTS } from '../../data/projects.js';
import { CONTACT_EMAIL } from '../../js/contact.js';
import {
  BFCACHE_ARGS, BFCACHE_IGNORE, VIEWPORTS, allPages, bfcacheWorks, blockExternalRequests,
  launchBrowser, launchBrowserWithBfcache, newPage, nudgePointer, resolveColor, startServer,
} from './harness.mjs';

/* Same-origin paths this build deliberately does not produce. A project entry
   whose `url` leaves `projects/` points at a page served from the same domain
   by a *different* repo — the Donostia dataviz is a GitHub Pages project site,
   and this repo's CNAME puts the user site on the apex domain, so /<repo>/ is
   already a real path in production. Against the dist/ served here it is a 404,
   and the crawl below has to know the difference or it fails on a link that
   works. Derived from data/projects.js rather than hardcoded, so it cannot
   drift from what the cards actually link to; test/generate-cards.test.mjs
   separately pins that these same urls stay out of the sitemap. */
const OFF_BUILD_PATHS = new Set(
  PROJECTS
    .filter((p) => p.url && !/^(https?:|mailto:|#)/.test(p.url) && !p.url.startsWith('projects/'))
    .map((p) => new URL(p.url, 'http://off-build.invalid/').pathname),
);

let server, browser, bfBrowser, bfcacheAvailable = false, bfWhy = '';

before(async () => {
  server = await startServer();
  browser = await launchBrowser();

  /* Only one configuration actually produces a bfcache restore, measured:

       default (headless shell)        no
       headless shell + flags          no
       channel:'chromium' alone        no
       channel:'chromium' + flags      YES

     So a launch failure on the channel is the whole story, and it used to be
     swallowed twice over — once by launchBrowser's executable fallback and
     again here — leaving a browser that simply cannot bfcache and a skip that
     said only "this browser does not implement it". True, but not why.
     Record the reason so one CI run identifies the cause instead of another
     round of guessing. */
  try {
    bfBrowser = await launchBrowserWithBfcache();
    bfWhy = `channel:'chromium' launched (v${bfBrowser.version()})`;
  } catch (err) {
    bfWhy = `channel:'chromium' failed to launch — ${String(err.message).split('\n')[0]}`;
    bfBrowser = await launchBrowser({ ignoreDefaultArgs: BFCACHE_IGNORE, args: BFCACHE_ARGS });
  }

  bfcacheAvailable = await bfcacheWorks(bfBrowser, server.base + '/index.html');
  console.warn(`[e2e] bfcache ${bfcacheAvailable ? 'available' : 'UNAVAILABLE'} — ${bfWhy}`);
  if (!bfcacheAvailable) {
    console.warn('[e2e] the real Back round trip will skip. Only channel:\'chromium\' plus the ' +
      'BackForwardCache flags produces a restore; `npx playwright install chromium` provides ' +
      'that build alongside the headless shell.');
  }
});
after(async () => {
  if (bfBrowser && bfBrowser !== browser) await bfBrowser.close();
  await browser?.close();
  await server?.close();
});

/* ─── Navigation ─────────────────────────────────────────────────────────── */

describe('navigation regressions', () => {
  const visit = async (path, viewport = VIEWPORTS.desktop, setup) => {
    const page = await newPage(browser, server, { viewport, reducedMotion: 'reduce' });
    if (setup) await page.addInitScript(setup);
    await page.goto(server.base + path, { waitUntil: 'networkidle' });
    return page;
  };

  test('the first and last menu links are reachable in landscape', async () => {
    const page = await visit('/cv.html', { width: 844, height: 390 });
    try {
      await page.click('#nav-toggle');
      for (const selector of ['#nav-links li:last-child a', '#nav-links li:first-child a']) {
        await page.locator(selector).scrollIntoViewIfNeeded();
        assert.ok(await page.$eval(selector, a => {
          const r = a.getBoundingClientRect();
          return a.contains(document.elementFromPoint(r.x + 5, r.y + r.height / 2));
        }), selector);
      }
    } finally { await page.close(); }
  });

  test('switching to desktop releases menu scroll lock and focus trap', async () => {
    const page = await visit('/cv.html', VIEWPORTS.mobile);
    try {
      await page.click('#nav-toggle');
      await page.setViewportSize(VIEWPORTS.desktop);
      await page.waitForSelector('#nav-toggle[aria-expanded="false"]', { state: 'attached', timeout: 2000 });
      assert.equal(await page.locator('body.menu-open, #nav-links.open').count(), 0);
    } finally { await page.close(); }
  });

  test('Escape returns focus to the mobile toggle', async () => {
    const page = await visit('/cv.html', VIEWPORTS.mobile);
    try {
      await page.click('#nav-toggle');
      await page.focus('#nav-links a');
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'nav-toggle');
    } finally { await page.close(); }
  });

  test('copy email in the palette gives the address without clipboard support', async () => {
    const page = await visit('/cv.html', VIEWPORTS.desktop, () => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined });
    });
    try {
      await page.keyboard.press('Control+k');
      await page.fill('#cmd-input', 'Copy email');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.toast.visible', { timeout: 2000 });
      assert.ok((await page.textContent('.toast')).includes(CONTACT_EMAIL));
    } finally { await page.close(); }
  });

  test('a malformed fragment does not prevent carousel setup', async () => {
    const page = await visit('/index.html#%');
    try {
      await page.locator('#projects-carousel').scrollIntoViewIfNeeded();
      await page.waitForSelector('#projects-carousel canvas', { timeout: 3500 });
    } finally { await page.close(); }
  });

  test('the current section is underlined and clears on returning to the hero', async () => {
    const page = await visit('/index.html#about');
    try {
      await page.waitForSelector('#nav-links [href="#about"][aria-current="location"]', { timeout: 2500 });
      const width = await page.$eval('#nav-links a[href="#about"]', a => parseFloat(getComputedStyle(a, '::after').width));
      assert.ok(width > 0, 'missing underline');
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.waitForSelector('#nav-links [aria-current="location"]', { state: 'detached', timeout: 2000 });
    } finally { await page.close(); }
  });
});

describe('navigation', () => {
  test('every internal link resolves to a real page', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    const broken = [];
    try {
      for (const path of ['/index.html', '/cv.html', '/projects.html', '/publications.html', '/travel.html', '/links.html', '/now.html']) {
        await page.goto(server.base + path, { waitUntil: 'domcontentloaded' });
        const hrefs = await page.$$eval('a[href]', (as) => as
          .map((a) => a.getAttribute('href'))
          .filter((h) => h && !/^(https?:|mailto:|tel:|#)/.test(h)));
        for (const href of new Set(hrefs)) {
          const url = new URL(href, server.base + path);
          if (OFF_BUILD_PATHS.has(url.pathname)) continue;
          const res = await page.request.get(url.toString());
          if (!res.ok()) broken.push(`${path} → ${href} (${res.status()})`);
        }
      }
    } finally { await page.close(); }
    assert.deepEqual(broken, []);
  });

  test('every in-page anchor has a matching target', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'domcontentloaded' });
      const dangling = await page.evaluate(() => [...document.querySelectorAll('a[href^="#"]')]
        .map((a) => a.getAttribute('href'))
        .filter((h) => h.length > 1 && !document.querySelector(h)));
      assert.deepEqual(dangling, [], 'nav links point at sections that do not exist');
    } finally { await page.close(); }
  });

  test('the mobile menu opens and exposes the nav links', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.mobile });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const toggle = await page.$('#nav-toggle');
      assert.ok(toggle, 'no mobile nav toggle');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
      await toggle.click();
      await page.waitForTimeout(400);
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true',
        'the toggle did not report itself expanded');
      const visibleLinks = await page.$$eval('#navbar a[href]', (as) =>
        as.filter((a) => a.getBoundingClientRect().width > 0).length);
      assert.ok(visibleLinks >= 3, `only ${visibleLinks} nav links visible once open`);
    } finally { await page.close(); }
  });

  test('the command palette opens on Ctrl+K and closes on Escape', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const overlay = await page.$('#cmd-overlay');
      assert.ok(overlay, 'no command palette overlay');
      assert.equal(await overlay.evaluate((el) => el.tagName), 'DIALOG',
        'the palette should be a <dialog>, not a div pretending to be one');
      assert.equal(await overlay.evaluate((el) => el.open), false, 'palette starts open');

      await page.keyboard.press('Control+k');
      await page.waitForTimeout(300);
      assert.equal(await overlay.evaluate((el) => el.open), true,
        'Ctrl+K did not open the palette');

      /* Nothing in js/ui.js handles Escape any more — this asserts the
         browser's own dialog behaviour is actually reaching us, i.e. that the
         dialog really was opened with showModal() and not just shown. */
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      assert.equal(await overlay.evaluate((el) => el.open), false,
        'Escape did not close the palette');
    } finally { await page.close(); }
  });

  /* The four behaviours showModal() replaced. Each was hand-written before and
     is now the browser's, which is exactly why they need asserting once: a
     dialog shown with .show() (or by setting the open attribute) looks
     identical on screen and has none of them. */
  test('the open palette is a real modal: inert background, trapped focus, restored focus', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });

      /* Open from a known element so the focus-restore target is unambiguous. */
      await page.focus('#cmd-trigger');
      await page.click('#cmd-trigger');
      await page.waitForTimeout(300);

      assert.equal(await page.evaluate(() => document.getElementById('cmd-overlay').open), true,
        'the trigger chip did not open the palette');

      /* Focus landed inside the dialog. */
      assert.equal(await page.evaluate(() => document.activeElement.id), 'cmd-input',
        'opening should focus the search input');

      /* Background is inert. Asserted by focusability, not by calling
         link.click(): `inert` blocks *user* interaction, so a scripted click
         still dispatches and navigates — which says nothing either way. What
         inert does guarantee is that the element drops out of the tab order
         and cannot be focused at all. */
      const focusEscaped = await page.evaluate(() => {
        const link = document.querySelector('#nav-links a[href$="cv.html"]');
        if (!link) return 'no-link';
        link.focus();
        return document.activeElement === link;
      });
      assert.equal(focusEscaped, false,
        'a background link was still focusable — the dialog is not modal');

      /* And it is in the top layer: with the dialog covering the viewport,
         hit-testing over the navbar reaches the dialog, not the nav. */
      const atNav = await page.evaluate(() => {
        const link = document.querySelector('#nav-links a[href$="cv.html"]');
        const r = link.getBoundingClientRect();
        /* The bar's own height, not the link's current top: on the homepage
           the navbar is slid out of view while the TV intro shows. */
        const y = document.getElementById('navbar').offsetHeight / 2;
        const hit = document.elementFromPoint(r.left + r.width / 2, y);
        return hit ? hit.closest('#cmd-overlay') !== null : false;
      });
      assert.equal(atNav, true,
        'a point over the navbar did not hit the dialog — it is not in the top layer');

      /* Focus never reaches the page behind. Two things make the naive
         "activeElement stays on #cmd-input" version of this wrong, and both
         are correct browser behaviour rather than leaks:

           · #cmd-list scrolls, and Chrome makes scrollable containers
             keyboard-focusable so they can be scrolled without a mouse, so
             Tab legitimately lands there;
           · tabbing past the last control in a modal dialog hands focus to
             the browser's own UI before wrapping back, and while it is there
             document.activeElement reports <body>.

         So the invariant is the one that actually matters: whatever Tab
         reaches is either inside the dialog or nothing at all — never a nav
         link, never the skip link, never a card. Several presses, because a
         trap that leaks usually leaks on the wrap rather than the first step. */
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press('Tab');
        const where = await page.evaluate(() => {
          const el = document.activeElement;
          if (!el) return { ok: true, id: 'none' };
          const id = el.id || el.tagName;
          const parked = el === document.body || el === document.documentElement;
          return { ok: parked || !!(el.closest && el.closest('#cmd-overlay')), id };
        });
        assert.equal(where.ok, true,
          `Tab #${i + 1} reached ${where.id} behind the modal dialog`);
      }

      /* Closing hands focus back to whatever opened it. */
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'cmd-trigger',
        'closing should restore focus to the element that opened the palette');

      /* And the scroll lock is released — that part is still ours, taken in
         open() and released from the dialog's close event, which is the only
         thing that fires when Escape closes it behind our back. */
      assert.equal(await page.evaluate(() => document.body.style.overflow), '',
        'closing should release the scroll lock');
    } finally { await page.close(); }
  });

  /* The palette used to be homepage-only: every other page shipped the nav and
     the key handler but no #cmd-overlay, so initCommandPalette() returned early
     and Ctrl+K silently did nothing. A shortcut advertised in the navbar chip
     that dies on the first navigation is worse than no shortcut, and nothing in
     the static suite could see it — the markup was simply absent, which reads
     as intentional to a file-level check. Page list comes from dist/, so a new
     page joins this automatically. */
  test('the command palette works on every page, not just the homepage', async () => {
    const pages = allPages();
    assert.ok(pages.length > 5, `only ${pages.length} pages found`);
    for (const path of pages) {
      const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
      try {
        await page.goto(server.base + path, { waitUntil: 'networkidle' });
        const overlay = await page.$('#cmd-overlay');
        assert.ok(overlay, `${path}: no command palette overlay`);

        await page.keyboard.press('Control+k');
        await page.waitForTimeout(250);
        assert.equal(await overlay.getAttribute('hidden'), null,
          `${path}: Ctrl+K did not open the palette`);

        /* Opened is not enough — the list has to be populated and reachable. */
        const items = await page.$$eval('#cmd-list .cmd-item:not([hidden])', (els) => els.length);
        assert.ok(items > 3, `${path}: palette opened with only ${items} items`);
      } finally { await page.close(); }
    }
  });

  /* Typing has to narrow the list *on screen*, which is a different question
     from whether `hidden` was set — and the difference is where the bug lived.
     applyFilter() set the attribute correctly all along; `.cmd-item`'s
     `display: flex` overrode the UA `[hidden] { display: none }`, so every row
     kept painting and the search did nothing visible. The check above asserts
     `:not([hidden])`, i.e. the same attribute the code writes, so it passed
     against a palette whose filter was inert. Measure what the browser drew. */
  test('typing in the command palette narrows what is actually on screen', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      await page.keyboard.press('Control+k');
      await page.waitForTimeout(300);

      /* offsetParent is null for anything display:none — it reports the
         rendered outcome rather than the attribute that was meant to cause it. */
      const painted = () => page.$$eval('#cmd-list .cmd-item',
        (els) => els.filter((e) => e.offsetParent !== null).length);

      const all = await painted();
      assert.ok(all > 5, `palette opened with only ${all} rows painted`);

      await page.fill('#cmd-input', 'publications');
      await page.waitForTimeout(250);
      const narrowed = await painted();
      assert.ok(narrowed < all,
        `filtering painted ${narrowed} of ${all} rows — the filter is not reaching the screen`);

      /* A query matching nothing leaves the "No results" row and nothing else.
         That row is a .cmd-item as well, which is why it was visible from the
         moment the palette opened, before anything had been typed. */
      await page.fill('#cmd-input', 'zzzznotacommand');
      await page.waitForTimeout(250);
      const empty = await page.$$eval('#cmd-list .cmd-item',
        (els) => els.filter((e) => e.offsetParent !== null).map((e) => e.textContent.trim()));
      assert.deepEqual(empty, ['No results'],
        `a query matching nothing painted ${empty.length} rows: ${empty.join(' | ')}`);
    } finally { await page.close(); }
  });
});

/* ─── Project facet filter ───────────────────────────────────────────────────
   The unit tests pin the chip markup, the matcher and the server-rendered
   attributes. None of that can answer the only question that matters: does
   clicking a chip change what is on the screen. `.project-card` declares
   `display: flex`, which beats the UA stylesheet's `[hidden] { display: none }`
   on origin, so the whole feature can be correct in every file and still hide
   nothing — the same way .cmd-item's rows once stayed painted. offsetParent is
   read here rather than the attribute, because the attribute is what was
   intended and offsetParent is what happened. */
describe('project filter', () => {
  /* Uses the file's shared browser and server, like every other describe here.
     An own pair worked, but it launched a second Chromium and a second HTTP
     server for four short tests — and the describe that follows needs the full
     channel:'chromium' build for a real bfcache round trip, which is the most
     resource-sensitive thing the suite does. */
  const openProjects = async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    await page.goto(server.base + '/projects.html', { waitUntil: 'networkidle' });
    /* renderProjects() replaces the grid asynchronously, and initProjectFilter()
       runs after it. Wait for the cards rather than for a timeout. */
    await page.waitForFunction(
      () => document.querySelectorAll('#projects-grid .project-card').length > 1);
    await page.waitForTimeout(250);
    return page;
  };

  const painted = (page) => page.$$eval('#projects-grid .project-card',
    (els) => els.filter((e) => e.offsetParent !== null).length);

  test('clicking a facet chip narrows what is actually painted', async () => {
    const page = await openProjects();
    try {
      const all = await painted(page);
      assert.equal(all, PROJECTS.length,
        `projects.html painted ${all} of ${PROJECTS.length} cards before filtering`);

      await page.click('.project-chip[data-filter="computer-vision"]');
      await page.waitForTimeout(200);

      const expected = PROJECTS.filter((p) => (p.tags || []).includes('Computer Vision')).length;
      const shown = await painted(page);
      assert.equal(shown, expected,
        `the Computer Vision facet painted ${shown} cards, expected ${expected}`);
      assert.ok(shown < all, 'the filter changed nothing on screen');

      /* Every painted card really belongs to the facet. */
      const straysShown = await page.$$eval('#projects-grid .project-card',
        (els) => els.filter((e) => e.offsetParent !== null)
          .filter((e) => !(e.getAttribute('data-tags') || '').split(' ').includes('computer-vision'))
          .length);
      assert.equal(straysShown, 0, 'a card outside the facet is still painted');
    } finally { await page.close(); }
  });

  test('cards are hidden, never removed', async () => {
    /* This page is where the CV\'s role -> project cross-links point their
       readers next. A filter that emptied the grid would make the page\'s
       content depend on which chip was last clicked. */
    const page = await openProjects();
    try {
      await page.click('.project-chip[data-filter="llms-mlops"]');
      await page.waitForTimeout(200);
      const inDom = await page.$$eval('#projects-grid .project-card', (els) => els.length);
      assert.equal(inDom, PROJECTS.length,
        `${inDom} cards left in the DOM after filtering — cards must be hidden, not removed`);

      await page.click('.project-chip[data-filter="all"]');
      await page.waitForTimeout(200);
      assert.equal(await painted(page), PROJECTS.length, '"All" did not bring every card back');
    } finally { await page.close(); }
  });

  test('single-select: aria-pressed moves to the clicked chip and the count follows', async () => {
    const page = await openProjects();
    try {
      const pressed = () => page.$$eval('.project-chip',
        (els) => els.filter((e) => e.getAttribute('aria-pressed') === 'true')
          .map((e) => e.getAttribute('data-filter')));

      assert.deepEqual(await pressed(), ['all'], '"All" is not pressed at rest');

      await page.click('.project-chip[data-filter="ar-3d"]');
      await page.waitForTimeout(200);
      assert.deepEqual(await pressed(), ['ar-3d'],
        'exactly one chip may be pressed — this is single-select');

      const count = await page.textContent('.projects-count');
      const expected = PROJECTS.filter((p) => (p.tags || []).includes('AR & 3D')).length;
      assert.match(count.trim(), new RegExp(`${expected} projects in AR & 3D`),
        `the live count reads "${count.trim()}"`);

      /* The count is announced politely, so a screen-reader user hears the
         result of their own click without it interrupting them. */
      assert.equal(await page.getAttribute('.projects-count', 'aria-live'), 'polite');
    } finally { await page.close(); }
  });

  test('the homepage grid ships no chips', async () => {
    /* Three shuffled work projects have nothing worth filtering, and a control
       that returns one of three is a control that only disappoints. */
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      assert.equal(await page.$$eval('.project-chip', (els) => els.length), 0,
        'the homepage grew a facet toolbar');
    } finally { await page.close(); }
  });
});

/* ─── Contact copy chip ──────────────────────────────────────────────────────
   The unit tests pin the honesty rule (a rejected write must not toast
   success) against a stub. What a stub cannot answer is whether the real
   Clipboard API actually received the address, whether the button is reachable
   by keyboard, and whether the address is in the served HTML before any script
   runs — which is the entire point of dropping the obfuscation. */
describe('contact', () => {
  test('the address is in the served HTML with JavaScript disabled', async () => {
    const ctx = await browser.newContext({ viewport: VIEWPORTS.desktop, javaScriptEnabled: false });
    const page = await ctx.newPage();
    await blockExternalRequests(page, server.base);
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'domcontentloaded' });
      const shown = await page.textContent('.contact-email-text');
      assert.equal(shown.trim(), CONTACT_EMAIL,
        'a no-JS visitor must see the address itself, not a "click to reveal" placeholder');
      assert.equal(await page.getAttribute('.contact-mailto', 'href'), `mailto:${CONTACT_EMAIL}`);
    } finally { await ctx.close(); }
  });

  test('clicking the chip puts the address on the clipboard', async () => {
    const ctx = await browser.newContext({ viewport: VIEWPORTS.desktop });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    const page = await ctx.newPage();
    await blockExternalRequests(page, server.base);
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      await page.click('.contact-copy');
      await page.waitForSelector('.contact-copy.is-copied');
      assert.equal(await page.getAttribute('.contact-copy-icon path', 'd'), 'M4 12 10 18 21 6');
      const clip = await page.evaluate(() => navigator.clipboard.readText());
      assert.equal(clip, CONTACT_EMAIL, `the clipboard holds "${clip}"`);

      /* The toast is role="status", so it must carry the text rather than only
         appear — an empty live region announces nothing. */
      const toast = await page.textContent('.toast');
      assert.match(toast, /copied/i, `the confirmation reads "${toast}"`);
      assert.equal(await page.getAttribute('.toast', 'role'), 'status');
      await page.waitForSelector('.contact-copy.is-copied', { state: 'detached' });
    } finally { await ctx.close(); }
  });

  test('the copy control is a keyboard-operable button with a descriptive name', async () => {
    const ctx = await browser.newContext({ viewport: VIEWPORTS.desktop });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    const page = await ctx.newPage();
    await blockExternalRequests(page, server.base);
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });

      const tag = await page.$eval('.contact-copy', (el) => el.tagName);
      assert.equal(tag, 'BUTTON', 'the copy control must be a real button, not an <a href="#">');

      const name = await page.$eval('.contact-copy', (el) => el.getAttribute('aria-label'));
      assert.match(name, new RegExp(`^Copy email address .*${CONTACT_EMAIL.replace(/\./g, '\\.')}`),
        `the accessible name reads "${name}"`);

      /* Space activates a <button> for free. If this ever regresses it means
         someone turned it back into an anchor. */
      await page.focus('.contact-copy');
      await page.keyboard.press('Space');
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), CONTACT_EMAIL,
        'Space did not activate the copy button');
    } finally { await ctx.close(); }
  });
});

/* ─── Theme: one, dark ───────────────────────────────────────────────────── */

describe('theme', () => {
  test('the site is dark by default even when the OS prefers light', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, colorScheme: 'light' });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const css = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      const { luminance } = await resolveColor(page, css);
      assert.ok(luminance < 60,
        `the page rendered light (luminance ${luminance.toFixed(1)}) despite dark being the default`);
    } finally { await page.close(); }
  });

  /* The toggle and the palette picker are gone (#188). A returning visitor
     whose browser still holds the old choices must get the one theme, not a
     half-applied light page: nothing reads those keys any more, and this
     checks that nothing quietly starts reading them again. */
  test('a stored light theme or palette from an old visit is ignored', async () => {
    const ctx = await browser.newContext({ viewport: VIEWPORTS.desktop });
    const page = await ctx.newPage();
    await blockExternalRequests(page, server.base);
    await page.addInitScript(() => {
      try { localStorage.setItem('theme', 'light'); localStorage.setItem('palette', 'forest'); } catch { /* private mode */ }
    });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const attrs = await page.evaluate(() => ({
        theme: document.documentElement.getAttribute('data-theme'),
        palette: document.documentElement.getAttribute('data-palette'),
      }));
      assert.deepEqual(attrs, { theme: null, palette: null });
      const css = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      const { luminance } = await resolveColor(page, css);
      assert.ok(luminance < 60, `a stale stored choice repainted the page (luminance ${luminance.toFixed(1)})`);
    } finally { await ctx.close(); }
  });
});

/* ─── Lifecycle: the back/forward cache ──────────────────────────────────── */

/* Two tests, because the property and the integration are different claims and
   only one of them can be checked everywhere.

   The property — a `pagehide` with `persisted: true` must not tear the page
   down — is what actually broke, and it can be checked on any browser by
   dispatching that event. It runs unconditionally.

   The integration — the browser really freezes and restores the document —
   needs a browser that implements bfcache. `chrome-headless-shell`, which is
   Playwright's default headless build, does not. Where it is unavailable that
   test skips with its reason stated, rather than failing (the code is fine, the
   browser simply cannot exercise it) or quietly passing (which is the habit
   that shipped the bug). The property test above still holds the line. */

describe('lifecycle: the page survives Back', () => {
  /* The hero draws a still picture and only moves in short bursts of static,
     so "alive" cannot be read off two quiet samples. It means: it is still
     laid out and painted after the freeze, and its timers survived — so the
     check watches for a burst (the first is due ~1.5 s after it paints, the
     next within 10 s). A torn-down instance has cancelled its timer, and the
     canvas never changes again. Resolves true on the first changed frame. */
  const heroIsAnimating = (page) => page.evaluate(async () => {
    const c = document.getElementById('field-canvas');
    if (!c) return 'no-canvas';
    const ctx = c.getContext('2d');
    const hash = () => {
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let h = 0;
      for (let i = 0; i < d.length; i += 4 * 7) h = (h * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7 + d[i + 3]) | 0;
      return h;
    };
    const before = hash();
    const t0 = performance.now();
    while (performance.now() - t0 < 14000) {
      await new Promise((r) => setTimeout(r, 30));
      if (hash() !== before) return true;
    }
    return false;
  });

  const paletteOpens = async (page) => {
    await page.keyboard.press('Control+k');
    await page.waitForTimeout(250);
    const open = await page.evaluate(() => document.getElementById('cmd-overlay').open);
    if (open) { await page.keyboard.press('Escape'); await page.waitForTimeout(200); }
    return open;
  };

  test('a freeze into the bfcache does not tear the page down', async () => {
    /* The regression itself, checked directly: dispatch the pagehide the
       browser fires when it freezes a page, and require everything to still be
       alive afterwards. No bfcache support needed, so this runs everywhere. */
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      await nudgePointer(page);
      await page.waitForTimeout(2200);

      assert.equal(await heroIsAnimating(page), true, 'hero was not animating to begin with');
      assert.equal(await paletteOpens(page), true, '⌘K did not work to begin with');

      await page.evaluate(() =>
        dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
      await page.waitForTimeout(600);

      assert.equal(await heroIsAnimating(page), true,
        'the hero canvas died on a persisted pagehide — teardown ran on a bfcache freeze');
      assert.equal(await paletteOpens(page), true,
        '⌘K died on a persisted pagehide');
      assert.equal(
        await page.evaluate(() => document.getElementById('nav-toggle')?.getAttribute('aria-expanded')),
        'false', 'the mobile menu lost its wiring on a persisted pagehide');
    } finally { await page.close(); }
  });

  test('a real Back restores a working page', async (t) => {
    if (!bfcacheAvailable) {
      t.skip(`no back/forward cache in this browser — ${bfWhy}. ` +
        'Only channel:\'chromium\' with the BackForwardCache flags restores a page; ' +
        'the headless shell cannot, whatever flags it is given.');
      return;
    }
    /* newPage(), not bfBrowser.newPage(): this was the one page in the suite
       opened without blockExternalRequests, and it waits on `networkidle`.
       The GoatCounter pixel does not fail fast on CI — it hangs until it times
       out, and networkidle dutifully waits for it. Measured against a real
       bfcache-capable Chromium: 13,297 ms unblocked versus 657 ms blocked, so
       the first goto sat a hair under Playwright's 30 s default and went over
       it the moment the runner's egress got slower. The same probe confirmed
       request interception does not cost bfcache eligibility — `pageshow:true`
       still arrives with the route in place — which is presumably why nobody
       expected the raw newPage() here to matter. */
    const page = await newPage(bfBrowser, server, { viewport: VIEWPORTS.desktop });
    await page.addInitScript(() => {
      window.__lifecycle = [];
      addEventListener('pagehide', (e) => window.__lifecycle.push(`pagehide:${e.persisted}`));
      addEventListener('pageshow', (e) => window.__lifecycle.push(`pageshow:${e.persisted}`));
    });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      await nudgePointer(page);
      await page.waitForTimeout(2200);
      assert.equal(await heroIsAnimating(page), true, 'hero was not animating before navigating away');

      await page.goto(server.base + '/cv.html', { waitUntil: 'networkidle' });
      await page.waitForTimeout(600);
      await page.goBack({ waitUntil: 'commit' }).catch(() => {});
      await page.waitForTimeout(1800);

      const lifecycle = await page.evaluate(() => window.__lifecycle);
      assert.ok(lifecycle.includes('pageshow:true'),
        `expected a bfcache restore, saw ${JSON.stringify(lifecycle)}`);

      await nudgePointer(page);
      await page.waitForTimeout(2000);
      assert.equal(await heroIsAnimating(page), true,
        'the hero canvas is dead after coming back');
      assert.equal(await paletteOpens(page), true, '⌘K is dead after coming back');
    } finally { await page.close(); }
  });

  test('a real unload still tears the page down', async () => {
    /* The other half of the contract: skipping teardown on a bfcache freeze
       must not turn into never tearing down at all. */
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
      const destroyed = await page.evaluate(() => new Promise((resolve) => {
        let called = false;
        addEventListener('pagehide', (e) => { if (!e.persisted) called = true; });
        dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
        setTimeout(() => resolve(called), 50);
      }));
      assert.equal(destroyed, true, 'a non-persisted pagehide must still fire teardown');
    } finally { await page.close(); }
  });
});

/* The cut between pages (review of #188): a same-site navigation runs a
   cross-document view transition — the old page wipes off over the colour
   bars and the new one wipes in — and none under reduced motion. Asked of
   the browser through `pagereveal`, whose event carries the transition. */
describe('page transition: the cut', () => {
  const navigate = async (reducedMotion) => {
    const page = await newPage(browser, server, { viewport: { width: 1440, height: 900 }, reducedMotion });
    await page.addInitScript(() => {
      /* How long the transition runs, not whether one exists: the opt-in
         holds under reduced motion too (see css/styles.css), so the
         question there is whether it takes any time. */
      window.addEventListener('pagereveal', (e) => {
        if (!e.viewTransition) { window.__cut = 0; return; }
        const t0 = performance.now();
        e.viewTransition.finished.then(() => { window.__cut = performance.now() - t0; });
      });
    });
    await page.goto(server.base + '/now.html', { waitUntil: 'networkidle' });
    await Promise.all([page.waitForURL('**/cv.html'), page.click('nav a[href$="cv.html"]')]);
    await page.waitForFunction(() => window.__cut !== undefined, null, { timeout: 5000 });
    const cut = await page.evaluate(() => window.__cut);
    await page.close();
    return cut;
  };
  /* Chromium may skip a transition on its own (a slow first paint under a
     loaded runner), which is the browser's call, not the site's — so the
     opt-in is checked in the stylesheet, and the duration is the best of
     up to eight navigations. */
  test('a navigation between pages is a cut', async () => {
    let ms = 0;
    for (let i = 0; i < 8 && ms <= 300; i++) ms = Math.max(ms, await navigate('no-preference'));
    assert.ok(ms > 300, `the cut ran ${ms} ms`);
  });
  test('every page opts in to the transition', async () => {
    const page = await newPage(browser, server, { viewport: { width: 1440, height: 900 } });
    try {
      await page.goto(server.base + '/now.html');
      const nav = await page.evaluate(() => [...document.styleSheets].flatMap((sh) => [...sh.cssRules])
        .filter((r) => r.constructor.name === 'CSSViewTransitionRule').map((r) => r.navigation));
      assert.deepEqual(nav, ['auto']);
    } finally { await page.close(); }
  });
  test('reduced motion: no cut', async () => {
    const ms = await navigate('reduce');
    assert.ok(ms < 100, `the cut ran ${ms} ms under reduced motion`);
  });
});

/* ─── Details of the phone, and Back to the homepage ─────────────────────── */

describe('navbar: the burger sits on the logo\'s line and on the page\'s edge', () => {
  for (const width of [320, 390, 768, 1000]) {
    test(`${width}px`, async () => {
      for (const isMobile of [true, false]) {
        const page = await newPage(browser, server, { viewport: { width, height: 800 }, isMobile, hasTouch: isMobile });
        try {
          await page.goto(server.base + '/cv.html', { waitUntil: 'load' });
          const r = await page.evaluate(() => {
            const button = document.querySelector('.nav-toggle');
            const bars = [...button.children].map((s) => s.getBoundingClientRect());
            const logo = document.querySelector('.nav-logo').getBoundingClientRect();
            const box = button.getBoundingClientRect();
            return {
              off: (bars[0].top + bars.at(-1).bottom) / 2 - (logo.top + logo.height / 2),
              left: logo.left, right: document.documentElement.clientWidth - bars[0].right,
              w: box.width, h: box.height,
            };
          });
          assert.ok(Math.abs(r.off) <= 1, `the bars are ${r.off}px off the logo's middle`);
          assert.ok(Math.abs(r.left - r.right) <= 1, `logo ${r.left}px from the left, bars ${r.right}px from the right`);
          assert.ok(r.w >= 44 && r.h >= 44, `the target is ${r.w}×${r.h}`);
        } finally { await page.close(); }
      }
    });
  }
});

describe('back to top: not over the text someone is reading', () => {
  const at = async (page, y) => {
    await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), y);
    await page.waitForTimeout(150);
    return page.$eval('#back-to-top', (b) => b.classList.contains('visible'));
  };
  test('phone: hidden going down, there going up and at the end', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.mobile });
    try {
      await page.goto(server.base + '/cv.html', { waitUntil: 'load' });
      assert.equal(await at(page, 1500), false, 'over the text on the way down');
      assert.equal(await at(page, 1300), true, 'missing on the way up');
      assert.equal(await at(page, 1700), false, 'still there on the way down again');
      assert.equal(await at(page, 1e6), true, 'missing at the end of the page');
    } finally { await page.close(); }
  });
  test('desktop: beside the content, it stays', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
    try {
      await page.goto(server.base + '/cv.html', { waitUntil: 'load' });
      assert.equal(await at(page, 1500), true);
    } finally { await page.close(); }
  });
});

/* The fallback faces have the widths of the real ones (css/fonts.css), so the
   lines break in the same places before and after the fonts arrive. */
describe('fonts: their arrival does not move the page', () => {
  for (const path of ['/publications.html', '/cv.html', '/index.html', '/projects/traction.html']) {
    test(`phone: ${path}`, async () => {
      const page = await newPage(browser, server, { viewport: VIEWPORTS.mobile });
      try {
        await page.route('**/*.woff2', async (route) => { await new Promise((r) => setTimeout(r, 1000)); await route.continue(); });
        await page.addInitScript(() => {
          window.__cls = 0;
          new PerformanceObserver((l) => l.getEntries().forEach((e) => { window.__cls += e.value; })).observe({ type: 'layout-shift', buffered: true });
        });
        await page.goto(server.base + path, { waitUntil: 'load' });
        await page.waitForFunction(() => document.fonts.status === 'loaded' && document.fonts.check('16px "Source Serif 4"'));
        await page.waitForTimeout(600);
        const cls = await page.evaluate(() => window.__cls);
        assert.ok(cls < 0.05, `layout shift ${cls.toFixed(3)}`);
      } finally { await page.close(); }
    });
  }
});

/* This browser keeps no page in memory, so Back loads the homepage again: the
   browser restores its scroll before the TV adds its screens above. */
describe('homepage, desktop: Back, Forward and a reload return to the same place', () => {
  const where = (page) => page.evaluate(() => ({
    y: Math.round(scrollY),
    ...Object.fromEntries(['hero', 'about', 'career', 'projects', 'contact'].map((id) => [id, Math.round(document.getElementById(id).getBoundingClientRect().top)])),
  }));
  const cases = {
    'the hero': ['', null, 'hero'],
    'a link to About': ['#about', null, 'about'],
    'past the link it came from': ['#about', 'contact', 'contact'],
    'halfway through the timeline': ['', 'career', 'career', 900],
  };
  for (const [name, [hash, goTo, ref, more = 0]] of Object.entries(cases)) {
    test(name, async () => {
      const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop });
      const settle = async () => { await page.waitForSelector('.tv-stage:not(.is-loading)'); await page.waitForTimeout(900); };
      try {
        await page.goto(server.base + '/index.html', { waitUntil: 'load' });
        await page.goto(server.base + '/now.html', { waitUntil: 'load' });
        await page.goto(`${server.base}/index.html${hash}`, { waitUntil: 'load' });
        await settle();
        if (goTo) {
          await page.evaluate(([id, d]) => scrollTo({ top: document.getElementById(id).getBoundingClientRect().top + scrollY + d, behavior: 'instant' }), [goTo, more]);
          await page.waitForTimeout(900);
        }
        const before = await where(page);
        for (const way of ['Reload', 'Back', 'Forward and Back']) {
          if (way === 'Reload') await page.reload({ waitUntil: 'load' });
          else {
            if (way === 'Back') await page.goto(server.base + '/cv.html', { waitUntil: 'load' });
            else await page.goForward({ waitUntil: 'load' });
            await page.goBack({ waitUntil: 'load' });
          }
          await settle();
          const after = await where(page);
          assert.ok(Math.abs(after[ref] - before[ref]) <= 8, `${way}: ${JSON.stringify({ before, after })}`);
        }
      } finally { await page.close(); }
    });
  }
});
