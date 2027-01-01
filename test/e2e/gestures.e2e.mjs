/* Gestures, keys and paper: what a hand, a modifier key or a printer does to a
   page that looks right when it is only looked at. */
import assert from 'node:assert/strict';
import test, { after, before, describe } from 'node:test';
import { launchBrowser, newPage, startServer } from './harness.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launchBrowser(); });
after(async () => { await browser?.close(); await server?.close(); });

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const DESK = { viewport: { width: 1280, height: 800 } };

async function open(path, options = DESK) {
  const page = await newPage(browser, server, options);
  await page.goto(server.base + path);
  return page;
}

async function swipeUp(page, x, y, by = 150) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  await send('touchStart', [{ x, y }]);
  for (let i = 1; i <= 12; i++) {
    await send('touchMove', [{ x, y: y - (by * i) / 12 }]);
    await page.waitForTimeout(16);
  }
  await send('touchEnd', []);
  await page.waitForTimeout(700);
}

async function openCarousel(options) {
  const page = await open('/index.html', options);
  await page.evaluate(() => document.getElementById('projects').scrollIntoView({ behavior: 'instant' }));
  await page.waitForSelector('#projects-carousel canvas');
  await page.waitForTimeout(600);
  return page;
}

describe('touch: a vertical swipe scrolls the page', () => {
  test('from a side card of the carousel, which stays on its project', async () => {
    const page = await openCarousel(PHONE);
    try {
      const at = () => page.$eval('.cyl-bar', (el) => el.textContent.match(/Project \d/)[0]);
      const box = await (await page.$('#projects-carousel canvas')).boundingBox();
      const [before, y] = [await at(), await page.evaluate(() => scrollY)];
      await swipeUp(page, 378, box.y + box.height * 0.4);
      assert.ok(await page.evaluate(() => scrollY) > y + 50, 'the page did not scroll');
      assert.equal(await at(), before);
    } finally { await page.close(); }
  });

  test('from the globe', async () => {
    const page = await open('/travel.html', PHONE);
    try {
      await page.evaluate(() => document.getElementById('globe-canvas').scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.waitForTimeout(2500);
      const box = await (await page.$('#globe-canvas')).boundingBox();
      const y = await page.evaluate(() => scrollY);
      await swipeUp(page, box.x + box.width / 2, box.y + box.height * 0.7);
      assert.ok(await page.evaluate(() => scrollY) > y + 50, 'the globe kept the swipe');
    } finally { await page.close(); }
  });
});

describe('travel chart: the names', () => {
  test('on a phone a tap shows one until the next tap, and none leaves the screen', async () => {
    const page = await open('/travel.html', PHONE);
    try {
      await page.waitForSelector('.sea-chart-tip', { state: 'attached' });
      await page.waitForTimeout(2500);
      const mark = await page.evaluate(() => {
        for (const m of document.querySelectorAll('.sea-chart-svg [data-tip]')) {
          const r = m.getBoundingClientRect();
          const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
          if (x > 40 && x < 350 && y > 90 && document.elementFromPoint(x, y) === m) return { x, y };
        }
        return null;
      });
      assert.ok(mark, 'no mark to tap');
      await page.touchscreen.tap(mark.x, mark.y);
      await page.waitForTimeout(150);
      assert.ok(await page.isVisible('.sea-chart-tip'), 'the name went with the finger');
      await page.touchscreen.tap(195, 560);
      await page.waitForTimeout(150);
      assert.ok(await page.isHidden('.sea-chart-tip'), 'the name stayed after a tap elsewhere');

      const off = await page.evaluate(() => [...document.querySelectorAll('.sea-chart-svg [data-tip]')].flatMap((m) => {
        const r = m.getBoundingClientRect();
        const [clientX, clientY] = [r.x + r.width / 2, r.y + r.height / 2];
        if (clientX < 0 || clientX > innerWidth) return [];
        m.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, clientX, clientY }));
        const t = document.querySelector('.sea-chart-tip').getBoundingClientRect();
        return t.left < 0 || t.right > innerWidth ? [m.dataset.tip] : [];
      }));
      assert.deepEqual(off, []);
    } finally { await page.close(); }
  });
});

describe('keyboard', () => {
  test('the palette opens on its first row wherever the pointer rests', async () => {
    const page = await open('/cv.html');
    try {
      await page.mouse.move(640, 360);
      await page.keyboard.press('Control+k');
      await page.waitForTimeout(400);
      const active = () => page.$eval('#cmd-list [aria-selected="true"]', (el) => el.id);
      assert.equal(await active(), 'cmd-opt-0');
      const row = await (await page.$('#cmd-opt-3')).boundingBox();
      await page.mouse.move(row.x + 40, row.y + 10, { steps: 3 });
      assert.equal(await active(), 'cmd-opt-3', 'moving the pointer still chooses');
    } finally { await page.close(); }
  });

  test('the palette closes an open mobile menu', async () => {
    const page = await open('/index.html#about', { viewport: { width: 800, height: 900 } });
    try {
      await page.waitForTimeout(1500);
      await page.click('#nav-toggle');
      await page.keyboard.press('Control+k');
      await page.keyboard.type('contact');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(200);
      assert.equal(await page.evaluate(() => document.body.classList.contains('menu-open')), false);
    } finally { await page.close(); }
  });

  test('Alt, Cmd and Ctrl with an arrow stay the browser\'s on the carousel', async () => {
    const page = await openCarousel(DESK);
    try {
      const taken = await page.evaluate(() => ['', 'altKey', 'metaKey', 'ctrlKey'].filter((k) => {
        const e = new KeyboardEvent('keydown', { key: 'ArrowLeft', [k]: true, bubbles: true, cancelable: true });
        document.querySelector('#projects-carousel .cyl-btn').dispatchEvent(e);
        return e.defaultPrevented;
      }));
      assert.deepEqual(taken, ['']);
    } finally { await page.close(); }
  });

  test('reduced motion: the palette and back-to-top jump, they do not glide', async () => {
    const page = await open('/index.html', { ...DESK, reducedMotion: 'reduce' });
    try {
      await page.waitForTimeout(600);
      await page.evaluate(() => {
        window.asked = [];
        const into = Element.prototype.scrollIntoView;
        Element.prototype.scrollIntoView = function (o) { window.asked.push(o?.behavior); return into.call(this, o); };
        const to = window.scrollTo;
        window.scrollTo = (o) => { window.asked.push(o?.behavior); return to.call(window, o); };
      });
      await page.keyboard.press('Control+k');
      await page.keyboard.type('contact');
      await page.keyboard.press('Enter');
      await page.evaluate(() => document.getElementById('back-to-top').click());
      const asked = (await page.evaluate(() => window.asked)).filter(Boolean);
      assert.ok(asked.length >= 2 && !asked.includes('smooth'), asked.join());
    } finally { await page.close(); }
  });
});

describe('MNIST: the drawing surface', () => {
  const lab = async () => {
    const page = await open('/projects/mnist-lenet.html');
    await page.waitForSelector('.mnist-lab.is-ready');
    await page.evaluate(() => {
      const c = document.querySelector('[data-mnist="draw"]');
      const at = (v, size) => size * v;
      window.pen = (type, pointerId, x, y) => {
        const r = c.getBoundingClientRect();
        c.dispatchEvent(new PointerEvent(type, { pointerId, button: 0, bubbles: true, clientX: r.x + at(x, r.width), clientY: r.y + at(y, r.height) }));
      };
      window.ink = (x, y) => c.getContext('2d').getImageData(at(x, c.width), at(y, c.height), 1, 1).data[3];
      window.covered = () => {
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
        return n / (c.width * c.height);
      };
    });
    return page;
  };

  test('a second finger neither joins the first stroke nor ends it', async () => {
    const page = await lab();
    try {
      const r = await page.evaluate(() => {
        window.pen('pointerdown', 1, 0.1, 0.1);
        window.pen('pointerdown', 2, 0.9, 0.9);
        window.pen('pointermove', 1, 0.1, 0.2);
        window.pen('pointerup', 2, 0.9, 0.9);
        window.pen('pointermove', 1, 0.1, 0.6);
        return { across: window.ink(0.5, 0.5), first: window.ink(0.1, 0.5) };
      });
      assert.deepEqual(r, { across: 0, first: 255 });
    } finally { await page.close(); }
  });

  test('the first stroke after "Load an example" starts clean too', async () => {
    const page = await lab();
    try {
      await page.click('[data-mnist="example"]');
      const covered = await page.evaluate(() => { window.pen('pointerdown', 1, 0.05, 0.05); return window.covered(); });
      assert.ok(covered < 0.01, `${(covered * 100).toFixed(1)}% ink`);
    } finally { await page.close(); }
  });
});

describe('print', () => {
  test('no skip link, the whole timeline, all the selected projects', async () => {
    const page = await open('/index.html', { viewport: { width: 720, height: 1000 } });
    try {
      await page.emulateMedia({ media: 'print' });
      const r = await page.evaluate(() => {
        const out = (sel) => [...document.querySelectorAll(sel)].filter((el) => {
          const b = el.getBoundingClientRect();
          return !b.width || b.left < -1 || b.right > innerWidth + 1;
        }).length;
        return {
          skip: getComputedStyle(document.querySelector('.skip-link')).display,
          clips: out('.edit-clip'),
          cards: out('#projects-carousel > .project-card'),
        };
      });
      assert.deepEqual(r, { skip: 'none', clips: 0, cards: 0 });
    } finally { await page.close(); }
  });
});

describe('small screens', () => {
  test('the timeline opens on the present with every clip on screen named', async () => {
    const page = await open('/index.html', PHONE);
    try {
      const hidden = await page.evaluate(() => {
        const box = document.querySelector('.edit-scroll').getBoundingClientRect();
        return [...document.querySelectorAll('.edit-clip')].filter((clip) => {
          const c = clip.getBoundingClientRect();
          const shown = Math.min(c.right, box.right) - Math.max(c.left, box.left);
          if (shown < 90) return false;
          const range = document.createRange();
          range.selectNodeContents(clip.querySelector('.edit-clip-title'));
          const t = range.getBoundingClientRect();
          return t.left < box.left - 1 || t.right > box.right + 1;
        }).map((clip) => clip.querySelector('.edit-clip-title').textContent);
      });
      assert.deepEqual(hidden, []);
    } finally { await page.close(); }
  });

  test('the sign-off slate fits with the text at 200%', async () => {
    const page = await open('/index.html', PHONE);
    try {
      await page.addStyleTag({ content: 'html { font-size: 200% !important }' });
      const [l, r] = await page.$eval('.signoff-slate', (el) => { const b = el.getBoundingClientRect(); return [b.left, innerWidth - b.right]; });
      assert.ok(l >= 0 && r >= 0, `left ${l}, right ${r}`);
    } finally { await page.close(); }
  });
});

describe('interrupted interactions', () => {
  test('releasing outside the carousel cannot start a drag on re-entry', async () => {
    const page = await openCarousel(DESK);
    try {
      const root = page.locator('#projects-carousel');
      const box = await root.boundingBox();
      const x = box.x + box.width / 2;
      const y = box.y + 30;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, box.y - 10);
      await page.mouse.up();
      await page.mouse.move(x + 220, y);
      assert.equal(await root.evaluate(el => el.classList.contains('is-dragging')), false);
    } finally { await page.close(); }
  });

  test('Escape from the palette restores focus to the visible menu toggle', async () => {
    const page = await open('/now.html', { viewport: { width: 800, height: 900 } });
    try {
      await page.click('#nav-toggle');
      await page.keyboard.press('Tab');
      assert.ok(await page.locator('#nav-links a:focus').count());
      await page.keyboard.press('Control+k');
      await page.keyboard.press('Escape');
      await page.waitForSelector('#cmd-overlay', { state: 'hidden' });
      assert.equal(await page.evaluate(() => document.activeElement.id), 'nav-toggle');
    } finally { await page.close(); }
  });

  test('the first selected command is visible when reopening a scrolled palette', async () => {
    const page = await open('/now.html');
    try {
      await page.keyboard.press('Control+k');
      await page.waitForSelector('#cmd-input:focus');
      for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowDown');
      const offset = () => page.locator('#cmd-list').evaluate(el => el.scrollTop);
      assert.ok(await offset() > 0);
      await page.keyboard.press('Escape');
      await page.waitForSelector('#cmd-overlay', { state: 'hidden' });
      await page.keyboard.press('Control+k');
      await page.waitForSelector('#cmd-input:focus');
      assert.equal(await offset(), 0);
    } finally { await page.close(); }
  });
});
