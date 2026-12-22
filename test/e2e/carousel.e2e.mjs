/* ───────────────────────────────────────────────────────────────────────────
   carousel.e2e.mjs — the homepage's project carousel, in a real browser.

   The geometry is unit-tested (test/cylinder.test.mjs) and the markup is
   checked as text (test/carousel.test.mjs). What neither can say is whether the
   thing on the screen is the thing that was meant: a canvas that is drawn but
   blank, a card that bends in the middle where it should be flat, a carousel
   taller than the screen it is pinned to, a keyboard that cannot reach it, a
   visitor without JavaScript who gets nothing. Each test below is one of those,
   asked of what the browser painted.
   ─────────────────────────────────────────────────────────────────────────── */
import assert from 'node:assert/strict';
import test, { after, before, describe } from 'node:test';

import { PROJECTS as DATA } from '../../data/projects.js';
import { carouselOrder } from '../../js/render-cards.js';
import { VIEWPORTS, collectPageErrors, launchBrowser, newPage, startServer } from './harness.mjs';

let server, browser;

before(async () => {
  server = await startServer();
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  await server?.close();
});

const HOST = '#projects-carousel';

/* Open the homepage and wait until the carousel has replaced the cards and the
   first picture is on the canvas. */
async function open(viewport, opts = {}) {
  const page = await newPage(browser, server, { viewport, ...opts });
  const errors = collectPageErrors(page);
  await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
  await page.waitForSelector(`${HOST}.cyl canvas`);
  await page.waitForFunction((h) => {
    const cv = document.querySelector(`${h} canvas`);
    if (!cv || !cv.width) return false;
    const x = cv.getContext('2d');
    const d = x.getImageData(Math.floor(cv.width / 2), Math.floor(cv.height / 2), 1, 1).data;
    return d[3] > 200;
  }, HOST, { timeout: 8000 });
  return { page, errors };
}

/* Height, in CSS px, of the opaque part of one canvas column: what the browser
   actually painted at that x, which is what "curved" and "flat" are claims about. */
const columnExtent = (page, xFraction) => page.evaluate(([h, f]) => {
  const cv = document.querySelector(`${h} canvas`);
  const x = cv.getContext('2d');
  const px = Math.min(cv.width - 1, Math.round(cv.width * f));
  const col = x.getImageData(px, 0, 1, cv.height).data;
  let a = -1; let b = -1;
  for (let y = 0; y < cv.height; y++) {
    if (col[y * 4 + 3] > 200) { if (a < 0) a = y; b = y; }
  }
  return b < 0 ? 0 : (b - a + 1) / (cv.height / cv.clientHeight);
}, [HOST, xFraction]);

/* In the order the carousel shows them. */
const PROJECTS = carouselOrder(DATA);
const caption = (page) => page.$eval(`${HOST} .cyl-title`, (el) => el.textContent.trim());

/* Scroll to where the projects screen is held: after it has panned in over
   the title card and before the page scrolls on. A pointer test has to start
   here: earlier it is sliding in from the right, later it is leaving. */
const hold = async (page) => {
  await page.evaluate(() => {
    /* Where the carousel's stage is held: a quarter screen into its hold,
       after it has panned in (the pin's last screen and a quarter). Where it
       is not pinned (a phone, reduced motion), just its top under the navbar. */
    const heldAt = (navH) => {
      const pin = document.querySelector('#projects .pan-pin');
      const top = pin.getBoundingClientRect().top + window.scrollY;
      if (getComputedStyle(pin.querySelector('.pan-stage')).position !== 'sticky') return top - navH;
      return top + pin.offsetHeight - 1.25 * window.innerHeight;
    };
    const navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 68;
    window.scrollTo({ top: heldAt(navH), behavior: 'instant' });
  });
  await page.waitForTimeout(300);
};

describe('carousel: it is there, and it is not blank', () => {
  test('the canvas replaces the cards, starts on the lead project and links to it', async () => {
    const { page, errors } = await open(VIEWPORTS.desktop);
    try {
      assert.equal(await page.$$eval(`${HOST} .project-card`, (els) => els.length), 0,
        'the server-rendered cards are still in the page next to the carousel');
      assert.equal(await caption(page), PROJECTS[0].title);
      const href = await page.$eval(`${HOST} .cyl-open`, (a) => new URL(a.href).pathname);
      assert.equal(href, '/' + PROJECTS[0].url.replace(/^\//, ''));
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  });

  test('a work project is badged nothing and a personal one is badged in the caption', async () => {
    const { page } = await open(VIEWPORTS.desktop);
    try {
      const first = PROJECTS[0];
      const meta = await page.$eval(`${HOST} .cyl-meta`, (el) => el.textContent);
      assert.match(meta, new RegExp(first.kind === 'personal' ? 'Personal' : 'Work'));
      assert.match(meta, new RegExp(String(first.year)));
    } finally { await page.close(); }
  });
});

/* Where you are in the row, and how to move along it. The picture alone said
   neither: nothing told a visitor there were fifteen projects or that the row
   is dragged (review: "make the selected project and total clearly visible",
   "a subtle hint that users can drag, swipe or use the arrow keys"). */
describe('carousel: position and how to browse', () => {
  const pad = (k) => String(k).padStart(2, '0');
  const count = (page) => page.$eval(`${HOST} .cyl-count`, (el) => el.textContent.replace(/\s+/g, ' ').trim());

  test('the counter shows the position and the total, and follows a move', async () => {
    const { page } = await open(VIEWPORTS.desktop);
    try {
      const n = PROJECTS.length;
      const shown = await page.$eval(`${HOST} .cyl-count [aria-hidden="true"]`, (el) => el.textContent.trim());
      assert.equal(shown, `${pad(1)} / ${pad(n)}`);
      await hold(page);
      await page.click(`${HOST} .cyl-btn >> nth=1`);
      await page.waitForFunction((t) => document.querySelector('#projects-carousel .cyl-count [aria-hidden="true"]').textContent.trim() === t,
        `${pad(2)} / ${pad(n)}`);
      /* A screen reader hears words, not "zero two slash fifteen". */
      assert.match(await count(page), new RegExp(`Project 2 of ${n}`));
      /* It loops, so left from the first is the last. */
      await page.click(`${HOST} .cyl-btn >> nth=0`);
      await page.click(`${HOST} .cyl-btn >> nth=0`);
      await page.waitForFunction((t) => document.querySelector('#projects-carousel .cyl-count [aria-hidden="true"]').textContent.trim() === t,
        `${pad(n)} / ${pad(n)}`);
    } finally { await page.close(); }
  });

  test('the counter is read with the caption, as one announcement', async () => {
    const { page } = await open(VIEWPORTS.desktop);
    try {
      const live = await page.$eval(`${HOST} .cyl-count`, (el) => el.closest('[aria-live]')?.className);
      assert.equal(live, 'cyl-caption', 'the counter is outside the live caption');
    } finally { await page.close(); }
  });

  test('a quiet hint says how to browse, in words that fit the device', async () => {
    for (const [vp, want, not] of [[VIEWPORTS.desktop, /drag/i, /swipe/i], [VIEWPORTS.mobile, /swipe/i, /drag/i]]) {
      const page = await newPage(browser, server, { viewport: vp, hasTouch: vp === VIEWPORTS.mobile, isMobile: vp === VIEWPORTS.mobile });
      try {
        await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
        await page.waitForSelector(`${HOST}.cyl canvas`);
        const h = await page.$eval(`${HOST} .cyl-hint`, (el) => {
          const vis = [...el.children].filter((c) => getComputedStyle(c).display !== 'none').map((c) => c.textContent).join(' ');
          const cs = getComputedStyle(el);
          return { vis, hidden: el.getAttribute('aria-hidden'), size: parseFloat(cs.fontSize), color: cs.color, opacity: +cs.opacity };
        });
        assert.match(h.vis, want, `the hint at ${vp.width}px reads "${h.vis}"`);
        assert.doesNotMatch(h.vis, not, `the hint at ${vp.width}px reads "${h.vis}"`);
        assert.equal(h.hidden, 'true', 'the visible hint duplicates the described-by text; it should be hidden from AT');
        assert.ok(h.size <= 14, `the hint is ${h.size}px: it should be quiet`);
        assert.equal(h.opacity, 1, 'never de-emphasise text with opacity (CLAUDE.md); use a colour token');
      } finally { await page.close(); }
    }
  });

  test('the link and the buttons say what they do, and the arrow keys are announced', async () => {
    const { page } = await open(VIEWPORTS.desktop);
    try {
      const r = await page.evaluate((h) => {
        const a = document.querySelector(`${h} .cyl-open`);
        const ids = (a.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
        return {
          desc: ids.map((id) => document.getElementById(id)?.textContent.trim()).join(' '),
          label: a.getAttribute('aria-label'),
          btns: [...document.querySelectorAll(`${h} .cyl-btn`)].map((b) => [b.getAttribute('aria-label'), b.title]),
        };
      }, HOST);
      assert.match(r.desc, /arrow keys/i, `the link is described as "${r.desc}"`);
      assert.match(r.label, /^Open /);
      assert.deepEqual(r.btns, [['Previous project', 'Previous project'], ['Next project', 'Next project']]);
    } finally { await page.close(); }
  });

  test('the hint fades once the visitor has browsed, like the edge cues', async () => {
    const { page } = await open(VIEWPORTS.desktop);
    try {
      await hold(page);
      await page.click(`${HOST} .cyl-btn >> nth=1`);
      await page.waitForTimeout(900);
      const o = await page.$eval(`${HOST} .cyl-hint`, (el) => +getComputedStyle(el).opacity);
      assert.ok(o < 0.05, `the hint still shows after browsing (${o})`);
    } finally { await page.close(); }
  });
});

describe('carousel: flat in the middle, curved at the edges', () => {
  test('the picture is as tall at 20% and 80% as at the centre, and taller at the edge', async () => {
    const { page } = await open(VIEWPORTS.desktop);
    try {
      const centre = await columnExtent(page, 0.5);
      /* A quarter of a card either side of the middle: still the centre card
         however tall the caption leaves it (the card is fitted to the screen). */
      const w = await page.evaluate((h) => document.querySelector(`${h} .cyl-open`).getBoundingClientRect().width / document.querySelector(`${h} canvas`).clientWidth, HOST);
      const left = await columnExtent(page, 0.5 - w / 4);
      const right = await columnExtent(page, 0.5 + w / 4);
      assert.ok(centre > 200, `the centre card is only ${centre}px tall`);
      assert.ok(Math.abs(left - centre) <= 2 && Math.abs(right - centre) <= 2,
        `not flat across the centre card: ${left.toFixed(1)} / ${centre.toFixed(1)} / ${right.toFixed(1)}`);
      const edgeL = await columnExtent(page, 0.003);
      const edgeR = await columnExtent(page, 0.997);
      assert.ok(edgeL / centre > 1.15 && edgeR / centre > 1.15,
        `the edges are not curved: ${edgeL.toFixed(1)} and ${edgeR.toFixed(1)} against ${centre.toFixed(1)}`);
    } finally { await page.close(); }
  });

  test('the curve is the same whichever card is passing: it follows the screen, not the card', async () => {
    const { page } = await open(VIEWPORTS.desktop);
    try {
      const before = await columnExtent(page, 0.997);
      await page.focus(`${HOST} .cyl-open`);
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction((t) => document.querySelector('#projects-carousel .cyl-title').textContent.trim() === t,
        PROJECTS[1].title);
      await page.waitForTimeout(1300);
      const after = await columnExtent(page, 0.997);
      assert.ok(Math.abs(after - before) <= 3, `edge height changed from ${before.toFixed(1)} to ${after.toFixed(1)} on a new card`);
    } finally { await page.close(); }
  });
});

describe('carousel: keyboard, pointer, wheel', () => {
  test('the link is reachable by Tab and the arrow keys move through every project', async () => {
    const { page } = await open(VIEWPORTS.desktop);
    try {
      await page.focus(`${HOST} .cyl-open`);
      assert.equal(await page.evaluate(() => document.activeElement.className), 'cyl-open');
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction((t) => document.querySelector('#projects-carousel .cyl-title').textContent.trim() === t, PROJECTS[1].title);
      assert.equal(await page.$eval(`${HOST} .cyl-open`, (a) => a.getAttribute('aria-label')), `Open ${PROJECTS[1].title}`);
      await page.keyboard.press('ArrowLeft');
      await page.waitForFunction((t) => document.querySelector('#projects-carousel .cyl-title').textContent.trim() === t, PROJECTS[0].title);
      /* It loops: left from the first is the last. */
      await page.keyboard.press('ArrowLeft');
      await page.waitForFunction((t) => document.querySelector('#projects-carousel .cyl-title').textContent.trim() === t,
        PROJECTS[PROJECTS.length - 1].title);
    } finally { await page.close(); }
  });

  test('the buttons are named and work', async () => {
    const { page } = await open(VIEWPORTS.desktop);
    try {
      await hold(page);
      assert.equal(await page.$eval(`${HOST} .cyl-btn >> nth=0`, (b) => b.getAttribute('aria-label')), 'Previous project');
      await page.click(`${HOST} .cyl-btn >> nth=1`);
      await page.waitForFunction((t) => document.querySelector('#projects-carousel .cyl-title').textContent.trim() === t, PROJECTS[1].title);
    } finally { await page.close(); }
  });

  /* A faint cue that the row goes on sideways (review: "the user has to
     swipe to browse them. Maybe add a faint hint for left right"): a chevron
     at each edge of the picture, never in the way of a click, gone once the
     visitor has browsed. */
  test('a faint left/right cue sits at the edges until the visitor browses', async () => {
    const { page } = await open(VIEWPORTS.desktop);
    try {
      await hold(page);
      const cues = () => page.evaluate((h) => {
        const cv = document.querySelector(`${h} canvas`).getBoundingClientRect();
        return [...document.querySelectorAll(`${h} .cyl-cue`)].map((el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          let o = 1;
          for (let n = el; n && n.nodeType === 1; n = n.parentElement) o *= +getComputedStyle(n).opacity;
          return { x: (r.left + r.right) / 2 - cv.left, y: (r.top + r.bottom) / 2 - cv.top, w: cv.width, h: cv.height,
            o, cw: r.width, pe: cs.pointerEvents, hidden: el.closest('[aria-hidden="true"]') !== null };
        });
      }, HOST);
      const a = await cues();
      assert.equal(a.length, 2, `${a.length} cues`);
      assert.ok(a[0].x < a[0].w * 0.2 && a[1].x > a[1].w * 0.8, `cues not at the edges: ${a.map((c) => Math.round(c.x))}`);
      for (const c of a) {
        assert.ok(Math.abs(c.y - c.h / 2) < c.h * 0.15, 'a cue is not at the middle of the picture');
        // A hint, not a control: the review found 0.55 and 20px "too prominent".
        assert.ok(c.o > 0.15 && c.o <= 0.35, `a cue at opacity ${c.o}: it should be faint, not absent`);
        assert.ok(c.cw <= 14, `a cue ${c.cw}px wide: it should be small`);
        assert.equal(c.pe, 'none', 'a cue takes the pointer');
        assert.ok(c.hidden, 'a cue is not aria-hidden');
      }
      // The prev/next buttons are quiet too: no frame and a muted arrow at rest.
      const btn = await page.$eval(`${HOST} .cyl-btn`, (b) => {
        const cs = getComputedStyle(b);
        const muted = getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim();
        const probe = document.createElement('span'); probe.style.color = muted; document.body.append(probe);
        const mutedRgb = getComputedStyle(probe).color; probe.remove();
        return { border: cs.borderTopColor, width: parseFloat(cs.borderTopWidth), color: cs.color, mutedRgb };
      });
      assert.ok(btn.width === 0 || /, 0\)$|transparent/.test(btn.border), `the buttons have a frame at rest (${btn.border})`);
      assert.equal(btn.color, btn.mutedRgb, 'the button arrows are not muted at rest');
      await page.click(`${HOST} .cyl-btn >> nth=1`);
      await page.waitForTimeout(900);
      for (const c of await cues()) assert.ok(c.o < 0.05, `the cue is still showing after browsing (${c.o})`);
    } finally { await page.close(); }
  });

  test('dragging moves to another project, and does not follow the link it started on', async () => {
    const { page } = await open(VIEWPORTS.desktop);
    try {
      const url = page.url();
      await hold(page);
      const box = await (await page.$(`${HOST} canvas`)).boundingBox();
      const y = box.y + box.height / 2;
      await page.mouse.move(box.x + 900, y);
      await page.mouse.down();
      for (let i = 1; i <= 12; i++) { await page.mouse.move(box.x + 900 - i * 45, y); await page.waitForTimeout(16); }
      await page.mouse.up();
      await page.waitForFunction((t) => document.querySelector('#projects-carousel .cyl-title').textContent.trim() !== t, PROJECTS[0].title);
      await page.waitForTimeout(1000);
      assert.equal(page.url(), url, 'a drag that started on the centre card navigated away');
    } finally { await page.close(); }
  });

  test('a slow drag from the centre card is not taken over by the browser (the link is not draggable)', async () => {
    const { page } = await open(VIEWPORTS.desktop);
    try {
      assert.equal(await page.$eval(`${HOST} .cyl-open`, (a) => a.draggable), false);
      await hold(page);
      const box = await (await page.$(`${HOST} canvas`)).boundingBox();
      const y = box.y + box.height / 2;
      await page.mouse.move(box.x + 720, y);
      await page.mouse.down();
      for (let i = 1; i <= 10; i++) { await page.mouse.move(box.x + 720 - i * 40, y); await page.waitForTimeout(40); }
      const dragging = await page.$eval(HOST, (el) => el.classList.contains('is-dragging'));
      await page.mouse.up();
      assert.ok(dragging, 'the pointer was cancelled mid-drag');
    } finally { await page.close(); }
  });

  test('a sideways wheel moves the carousel; a vertical one over it still scrolls the page', async () => {
    const { page } = await open(VIEWPORTS.desktop);
    try {
      await hold(page);
      const box = await (await page.$(`${HOST} canvas`)).boundingBox();
      await page.mouse.move(box.x + 720, box.y + box.height / 2);
      const y0 = await page.evaluate(() => window.scrollY);
      await page.mouse.wheel(300, 0);
      await page.mouse.wheel(300, 0);
      await page.waitForFunction((t) => document.querySelector('#projects-carousel .cyl-title').textContent.trim() !== t,
        PROJECTS[0].title, { timeout: 3000 });
      assert.equal(await page.evaluate(() => window.scrollY), y0, 'a sideways wheel scrolled the page');
      await page.waitForTimeout(1500); // let it come to rest on a card
      const c1 = await caption(page);
      await page.mouse.wheel(0, 200);
      await page.waitForTimeout(500);
      assert.ok((await page.evaluate(() => window.scrollY)) > y0, 'a vertical wheel over the carousel did not scroll the page');
      assert.equal(await caption(page), c1, 'a vertical wheel moved the carousel');
    } finally { await page.close(); }
  });
});

describe('carousel: the pinned screen', () => {
  /* On a desktop the carousel is the whole screen while it is held, so it has to
     fit under the navbar and above the bottom edge, caption and buttons
     included. A canvas sized from the width alone is taller than the screen on
     any window that is not 16:9-ish. */
  for (const [name, vp] of [
    ['1440x900', VIEWPORTS.desktop], ['1280x640', { width: 1280, height: 640 }],
    ['1100x640', { width: 1100, height: 640 }], ['1920x1080', { width: 1920, height: 1080 }],
  ]) {
    test(`${name}: carousel, caption and buttons are all on screen while it is held`, async () => {
      const { page } = await open(vp);
      try {
        const r = await page.evaluate(() => {
          const navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 68;
          const pin = document.querySelector('#projects .pan-pin');
          const from = pin.querySelector('.pan-stage');
          const top = pin.getBoundingClientRect().top + window.scrollY + pin.offsetHeight - 1.25 * window.innerHeight;
          window.scrollTo({ top, behavior: 'instant' });
          return new Promise((res) => setTimeout(() => {
            const host = document.querySelector('#projects-carousel').getBoundingClientRect();
            const bar = document.querySelector('#projects-carousel .cyl-bar').getBoundingClientRect();
            res({ navH, hostTop: host.top, hostBottom: host.bottom, barBottom: bar.bottom, vh: window.innerHeight,
              sticky: getComputedStyle(from).position });
          }, 400));
        });
        assert.equal(r.sticky, 'sticky', 'the projects screen is not pinned at this size, so the test would prove nothing');
        assert.ok(r.hostTop >= r.navH - 2, `the carousel starts at ${Math.round(r.hostTop)}, under the navbar (${r.navH})`);
        assert.ok(r.hostBottom <= r.vh + 1 && r.barBottom <= r.vh + 1,
          `the carousel ends at ${Math.round(r.hostBottom)} (caption ${Math.round(r.barBottom)}) in a ${r.vh}px window`);
      } finally { await page.close(); }
    });
  }
});

describe('carousel: without JavaScript, and on a phone', () => {
  test('no script: every project is a visible link in a row you can swipe', async () => {
    const page = await newPage(browser, server, { viewport: VIEWPORTS.desktop, javaScriptEnabled: false });
    try {
      await page.goto(server.base + '/index.html', { waitUntil: 'load' });
      const r = await page.$$eval(`${HOST} .project-card`, (cards) => cards.map((c) => ({
        href: c.getAttribute('href'), opacity: parseFloat(getComputedStyle(c).opacity), w: c.getBoundingClientRect().width,
      })));
      assert.equal(r.length, PROJECTS.length);
      assert.deepEqual(r.map((c) => c.href), PROJECTS.map((p) => p.url));
      assert.ok(r.every((c) => c.opacity === 1 && c.w > 200), 'a fallback card is hidden or collapsed');
      const scrolls = await page.$eval(HOST, (el) => el.scrollWidth > el.clientWidth + 50 && getComputedStyle(el).overflowX === 'auto');
      assert.ok(scrolls, 'the fallback row does not scroll sideways');
    } finally { await page.close(); }
  });

  /* Building the carousel replaced the children of a scroll container, and
     Chromium measures a shift inside a scroller in the scroller's own
     coordinates: the swap scored 0.59-0.66 CLS on every width below 1100px,
     with the carousel three screens below the fold. Six times the "poor"
     threshold, on the page search engines rank. */
  test('building the carousel shifts no layout (CLS 0 on a phone and a tablet)', async () => {
    for (const viewport of [VIEWPORTS.mobile, { width: 768, height: 1024 }]) {
      const page = await newPage(browser, server, { viewport });
      try {
        await page.addInitScript(() => {
          window.__cls = [];
          new PerformanceObserver((l) => l.getEntries().forEach((e) => {
            if (!e.hadRecentInput) window.__cls.push([e.value, e.sources.map((s) => s.node?.id || s.node?.className || '?').join()]);
          })).observe({ type: 'layout-shift', buffered: true });
        });
        await page.goto(server.base + '/index.html', { waitUntil: 'networkidle' });
        await page.waitForSelector(`${HOST}.cyl canvas`);
        await page.waitForTimeout(500);
        const shifts = await page.evaluate(() => window.__cls);
        const total = shifts.reduce((s, [v]) => s + v, 0);
        assert.ok(total < 0.01, `CLS ${total.toFixed(3)} at ${viewport.width}px: ${JSON.stringify(shifts)}`);
      } finally { await page.close(); }
    }
  });

  test('phone: the card fills the screen, nothing overflows and the caption is there', async () => {
    const { page } = await open(VIEWPORTS.mobile);
    try {
      const m = await page.evaluate((h) => {
        const host = document.querySelector(h).getBoundingClientRect();
        const cv = document.querySelector(`${h} canvas`).getBoundingClientRect();
        return { w: host.width, cw: cv.width, vw: window.innerWidth, docW: document.documentElement.scrollWidth };
      }, HOST);
      assert.equal(Math.round(m.w), m.vw);
      assert.equal(Math.round(m.cw), m.vw);
      const centre = await columnExtent(page, 0.5);
      assert.ok(centre > 150, `the card is only ${centre}px tall on a phone`);
      assert.equal(await caption(page), PROJECTS[0].title);
    } finally { await page.close(); }
  });
});

describe('carousel: motion', () => {
  test('under reduced motion a move lands at once and nothing advances by itself', async () => {
    const { page } = await open(VIEWPORTS.desktop, { reducedMotion: 'reduce' });
    try {
      await page.focus(`${HOST} .cyl-open`);
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction((t) => document.querySelector('#projects-carousel .cyl-title').textContent.trim() === t,
        PROJECTS[1].title, { timeout: 700 });
      const t0 = await caption(page);
      await page.waitForTimeout(2500);
      assert.equal(await caption(page), t0, 'the carousel advanced on its own');
    } finally { await page.close(); }
  });

  test('autoplay is off by default: nothing moves while the pointer is away', async () => {
    const { page } = await open(VIEWPORTS.desktop);
    try {
      await page.mouse.move(2, 2);
      const t0 = await caption(page);
      await page.waitForTimeout(3000);
      assert.equal(await caption(page), t0);
    } finally { await page.close(); }
  });

  test('a move eases out, it does not jump: the card is between two positions part-way through', async () => {
    const { page } = await open(VIEWPORTS.desktop);
    try {
      await page.focus(`${HOST} .cyl-open`);
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(90);
      const mid = await page.evaluate(() => {
        const l = document.querySelector('#projects-carousel .cyl-open').getBoundingClientRect();
        return { left: l.left, right: l.right };
      });
      await page.waitForTimeout(1500);
      const rest = await page.evaluate(() => {
        const l = document.querySelector('#projects-carousel .cyl-open').getBoundingClientRect();
        return { left: l.left, right: l.right };
      });
      /* The link follows the card nearest the centre, so mid-move it has been
         handed on to the next card already. What is asserted is only that the
         carousel is not at rest 90 ms in. */
      assert.notEqual(Math.round(mid.left), Math.round(rest.left), 'at rest 90 ms after the key');
    } finally { await page.close(); }
  });
});
