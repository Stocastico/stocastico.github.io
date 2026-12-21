/* ═══════════════════════════════════════════════════════════
   HERO GRID — the name, as an untuned television shows it

   The homepage hero. "Stefano Masneri" is rasterised into a grid of cells and
   painted in black and white: ink where the letters are, a faint cell where
   they are not. Now and then, for a third of a second, broadcast static tears
   across it — a few horizontal bands slip sideways, and on one or two of them
   the edges split into two colours taken from the palette's colour bars.
   Then the picture settles back to the plain name.

   It replaced the receptive-field hero (a 5×5 convolution window dragged over
   the name, with filters including a learned LeNet kernel). That was a fine
   idea for a reader who already knew what a convolution is, and a puzzle for
   everyone else; this one needs no explanation, and it says "video" rather
   than "machine learning", which is the half of the site's two-line pitch the
   old hero never touched.

   Three decisions worth keeping straight:

   · **Still by default, drawn in bursts.** Between bursts nothing runs: no
     animation loop, no listeners, no observers beyond the resize one. A burst
     is five frames at ~16 fps (a TV tear should look stepped, not smooth),
     re-rolled each frame, followed by a clean frame. Under reduced motion
     there are no bursts at all and the hero is the plain picture.

   · **The maths are pure** (glitchBands, sampleShifted) and take their random
     source as a parameter, so test/hero-grid.test.mjs can hold them to the
     invariants that keep the name legible: bands stay inside the grid, never
     overlap, never slip by zero and never cover more than half the rows.

   · **The <h1> stays the text.** The canvas is aria-hidden decoration laid
     over it, and the CSS only hides the text once the canvas has painted
     (`.is-drawn` on the hero), so no-JS, print, forced colours and crawlers
     keep the name.
   ═══════════════════════════════════════════════════════════ */

import { getTheme, rgba } from './theme.js';
import { prefersReducedMotion } from './utils.js';

/* The shape of a burst. Heights and shifts are in grid cells. */
export const BURST = {
  minBands: 2,
  maxBands: 5,
  maxHeight: 3,
  maxShift: 9,
  maxTinted: 2,
  frames: 5,
  stepMs: 60,
  firstAfterMs: [1200, 1800],
  everyMs: [5000, 10000],
};

/* The name is born from the snow: for DENOISE.ms the whole hero is
   salt-and-pepper noise (a canvas over all of it, not just the name's box)
   that holds for the first `hold` share, then thins out while the grid
   underneath settles onto the letters — once per visit, in stepped frames
   like the bursts. On the TV it waits for the room to be on screen
   (`tv:ready`), or it would play out while nobody can see it. */
export const DENOISE = { ms: 2800, stepMs: 50, snow: 0.7, hold: 0.2 };
/* Changing channel: this long on pure snow, then the new picture. */
export const CHANNEL_SNOW_MS = 250;

/* ── Pure maths (unit-tested in Node) ──────────────────────────────────── */

/* The colour bars of channel 3: which of n bars column x of `cols` falls in.
   The lowest `reverseRows` share of the rows runs the bars backwards, like the
   castellations under a broadcast test card. */
export function barIndex(x, cols, n = 7, mirrored = false) {
  const i = Math.max(0, Math.min(n - 1, Math.floor((x / cols) * n)));
  return mirrored ? n - 1 - i : i;
}

/* One cell of the denoise: the noise at t = 0, the mask (the letter's
   coverage) from t = T on, an eased mix between. Every value stays in [0, 1]
   and only ever moves toward the mask. */
export function denoiseCell(mask, noise, t, T) {
  if (!(T > 0) || t >= T) return mask;
  if (t <= 0) return noise;
  const p = t / T;
  const k = p * p * (3 - 2 * p);
  return noise * (1 - k) + mask * k;
}

/* Share of the screen that is salt-and-pepper at time t of T: all of it for
   the first DENOISE.hold, then an eased fall to none at T. Never rises. */
export function snowDensity(t, T, hold = DENOISE.hold) {
  if (!(T > 0) || t >= T) return 0;
  const p = t / T;
  if (p <= hold) return 1;
  const q = (p - hold) / (1 - hold);
  return 1 - q * q * (3 - 2 * q);
}

/* One frame of salt-and-pepper into a 32-bit pixel buffer: each pixel is,
   with probability `density`, salt or pepper (even odds), else transparent. */
export function saltPepper(buf, density, rand, salt, pepper) {
  const half = density / 2;
  for (let i = 0; i < buf.length; i++) {
    const r = rand();
    buf[i] = r < half ? salt : r < density ? pepper : 0;
  }
  return buf;
}

/* The bands of one frame of a burst: where each is, how far it slips, and —
   for one or two of them — the pair of colours its edges split into.
   `rand` is any () => [0, 1) source. Bands never overlap and together never
   take more than half the rows, so the name stays readable through the worst
   frame. */
export function glitchBands(rand, cols, rows, colors) {
  if (!(rows >= 1) || !(cols >= 1)) return [];
  const want = BURST.minBands + Math.floor(rand() * (BURST.maxBands - BURST.minBands + 1));
  const budget = Math.ceil(rows / 2);
  const taken = new Set();
  const bands = [];
  for (let attempt = 0; attempt < want * 6 && bands.length < want; attempt++) {
    const h = Math.min(rows, 1 + Math.floor(rand() * BURST.maxHeight));
    const y = Math.floor(rand() * (rows - h + 1));
    let clash = taken.size + h > budget;
    for (let r = y; r < y + h && !clash; r++) clash = taken.has(r);
    if (clash) continue;
    for (let r = y; r < y + h; r++) taken.add(r);
    const dx = (rand() < 0.5 ? -1 : 1) * (1 + Math.floor(rand() * BURST.maxShift));
    bands.push({ y, h, dx, tint: null });
  }
  if (bands.length && colors.length >= 2) {
    const k = Math.min(bands.length, 1 + Math.floor(rand() * BURST.maxTinted));
    const start = Math.floor(rand() * bands.length);
    for (let j = 0; j < k; j++) {
      const a = Math.floor(rand() * colors.length);
      const b = (a + 1 + Math.floor(rand() * (colors.length - 1))) % colors.length;
      bands[(start + j) % bands.length].tint = [colors[a], colors[b]];
    }
  }
  return bands;
}

/* The cell that shows at (x, y) when its row has slipped right by dx: the one
   dx to its left, wrapping round the edge like a tape running off its reel. */
export function sampleShifted(grid, w, x, y, dx) {
  return grid[y * w + (((x - dx) % w) + w) % w];
}

/* The font size (in cells) at which the widest line exactly fills the grid.
   `measure(text, size)` is canvas measureText in production and a stub in the
   tests. */
export function fitFont(lines, cols, measure) {
  /* Text width is linear in the font size, so the size that fills `cols` is
     cols over the width of the longest line at any reference size. No integer
     steps: the <h1> is sized in CSS as width / (advance in em), and the grid
     has to use the same ratio or the two are visibly different sizes. The
     loop only guards a measure that is not quite linear (hinting). */
  const REF = 100;
  const widest = (s) => Math.max(...lines.map((l) => measure(l, s)));
  let size = Math.min(400, Math.max(4, (cols * REF) / widest(REF)));
  while (size > 4 && widest(size) > cols) size *= 0.999;
  return size;
}

/* CSS font-stretch (a percentage, as getComputedStyle reports it) → the
   keyword the canvas font shorthand accepts, which takes no percentages. */
export function stretchKeyword(value) {
  const pct = parseFloat(value);
  if (!Number.isFinite(pct)) return 'normal';
  const steps = [
    [50, 'ultra-condensed'], [62.5, 'extra-condensed'], [75, 'condensed'], [87.5, 'semi-condensed'],
    [100, 'normal'], [112.5, 'semi-expanded'], [125, 'expanded'], [150, 'extra-expanded'], [200, 'ultra-expanded'],
  ];
  let best = steps[0];
  for (const st of steps) if (Math.abs(st[0] - pct) < Math.abs(best[0] - pct)) best = st;
  return best[1];
}

/* ── Renderer ──────────────────────────────────────────────────────────── */

/* Longest the first paint waits for the display face before drawing anyway. */
const FONT_WAIT_MS = 2500;
/* When to read the <h1>'s style again (see _restyle). */
export const RESTYLE_CHECK_MS = [400, 1500];

const INK = 0.35; // coverage above which a cell counts as ink

export class HeroGrid {
  /* root: the hero section. It must contain #field-canvas and the h1 the name
     is read from. opts.random drives bursts and their timing (tests pin it). */
  constructor(root, onReady, { random = Math.random } = {}) {
    this.root = root;
    this.canvas = root.querySelector('#field-canvas');
    this.ctx = this.canvas && typeof this.canvas.getContext === 'function' ? this.canvas.getContext('2d') : null;
    this._listeners = [];
    this._timers = [];
    this._ro = null;
    if (!this.ctx) return;

    this._random = random;
    this._theme = getTheme();
    const { accent, accent2, pins } = this._theme;
    this._colors = [accent, accent2, pins.lived, pins.holiday, pins.current, pins.worktrip];
    this._onReady = typeof onReady === 'function' ? onReady : null;
    this._words = (root.querySelector('h1')?.textContent || 'Stefano Masneri').trim().split(/\s+/);

    /* Born from the snow, except under reduced motion: that is the clean name
       at once. `.is-resolved` marks the end of it either way. */
    this._dn = prefersReducedMotion() ? null : { start: null };
    if (!this._dn) this.root.classList.add('is-resolved');
    else {
      /* The snow covers the whole hero, at a third of the resolution: a
         grain of about 3 CSS px, like a set's own noise. */
      this.snow = document.createElement('canvas');
      this.snow.className = 'hero-snow';
      this.snow.setAttribute('aria-hidden', 'true');
      root.append(this.snow);
      this._sctx = this.snow.getContext('2d');
      const pack = (hex) => {
        const n = parseInt(hex.slice(1), 16);
        return ((255 << 24) | ((n & 0xff) << 16) | (n & 0xff00) | ((n >> 16) & 0xff)) >>> 0;
      };
      this._salt = pack(this._theme.text);
      this._pepper = pack('#000000');
      /* On the TV, hold on pure noise until the room is on screen. */
      this._held = root.dataset.hold === 'tv' && !root.dataset.tvReady;
      if (this._held) {
        const release = () => { if (!this._held || !this.ctx) return; this._held = false; this._draw(null); };
        root.addEventListener('tv:ready', release);
        this._listeners.push({ target: root, type: 'tv:ready', fn: release });
        this._later(release, 4500); // never stuck on snow if the room never loads
      }
    }

    this._layout();
    /* The display face is a web font, and the canvas only uses a face the
       browser already has: drawn too early it measures and rasterises the
       fallback, hides the <h1>, and then redraws in Archivo a moment later, so
       the name visibly changes type after load. When the face is not in yet,
       hold the first paint (the <h1> text, reserved box and all, stays on
       screen meanwhile) and draw once it arrives, or after FONT_WAIT_MS if it
       never does, so the name cannot stay hidden behind a font that failed. */
    const fonts = typeof document !== 'undefined' && document.fonts && typeof document.fonts.load === 'function'
      ? document.fonts : null;
    this._waiting = !!fonts && typeof fonts.check === 'function' && !fonts.check(this._font(100));
    if (!this._waiting) this._draw(null);

    if (typeof ResizeObserver === 'function') {
      let last = this.canvas.clientWidth;
      this._ro = new ResizeObserver(() => {
        if (this.canvas.clientWidth === last) return;
        last = this.canvas.clientWidth;
        this._layout();
        this._draw(null);
      });
      this._ro.observe(this.root);
    }

    if (fonts) {
      let settled = false;
      const settle = () => {
        if (settled || !this.ctx) return;
        settled = true;
        this._waiting = false;
        this._layout(); // measured against the real face this time
        this._draw(null);
      };
      fonts.load(this._font(100)).then(settle, settle);
      if (this._waiting) this._later(settle, FONT_WAIT_MS);
    }

    /* Chromium sometimes reports the <h1> with the browser's own style
       (700, normal width) for the first ~120 ms although the stylesheet is
       in — seen when the carousel is built first — and a grid fitted to that
       kept the wrong type for the whole visit. Read it again once the page
       has settled, and redraw if it was not what it is now. */
    for (const ms of RESTYLE_CHECK_MS) this._later(() => this._restyle(fonts), ms);

    if (!prefersReducedMotion() && !this._dn) this._schedule(BURST.firstAfterMs);

    /* The TV's channel knob (js/tv-intro.js) asks for a channel by event, so
       neither module imports the other. 2 is the name, 3 the colour bars. */
    this._channel = 2;
    const onChannel = (e) => this.setChannel(e.detail);
    root.addEventListener('tv:channel', onChannel);
    this._listeners.push({ target: root, type: 'tv:channel', fn: onChannel });
  }

  setChannel(ch) {
    if (!this.ctx || ch === this._channel || (ch !== 2 && ch !== 3)) return;
    this._channel = ch;
    const seq = (this._chSeq = (this._chSeq || 0) + 1);
    this._dn = null;
    this._snowing = true;
    for (let k = 0; k * DENOISE.stepMs < CHANNEL_SNOW_MS; k++) {
      this._later(() => { if (seq === this._chSeq) this._draw(null); }, k * DENOISE.stepMs);
    }
    this._later(() => {
      if (seq !== this._chSeq || !this.ctx) return;
      this._snowing = false;
      if (ch === 2) this._dn = { start: null }; // the name is born again
      else this._paintSnow(0);
      this.root.classList.add('is-resolved');
      this._draw(null);
    }, CHANNEL_SNOW_MS);
  }

  _typeOf(cs = getComputedStyle(this.root.querySelector('h1') || this.root)) {
    return `${cs.fontWeight} ${cs.fontStretch} ${cs.fontFamily}`;
  }

  _restyle(fonts) {
    if (!this.ctx || this._typeOf() === this._type) return;
    this._layout();
    if (this._waiting) return; // the font wait draws when it settles
    this._draw(null);
    /* The real face may not be in yet (the wrong weight is what was asked
       for); draw again once it is. */
    fonts?.load(this._font(100)).then(() => {
      if (!this.ctx) return;
      this._layout();
      this._draw(null);
    }, () => {});
  }

  _later(fn, ms) {
    const t = setTimeout(fn, ms);
    if (t && typeof t.unref === 'function') t.unref(); // never keep a Node test process alive
    this._timers.push(t);
    return t;
  }

  _between([lo, hi]) {
    return lo + this._random() * (hi - lo);
  }

  _denoiseStep() {
    if (!this.ctx || !this._dn) return;
    if (performance.now() - this._dn.start >= DENOISE.ms) {
      this._dn = null;
      this._paintSnow(0);
      this._draw(null);
      this.root.classList.add('is-resolved');
      this._schedule(BURST.firstAfterMs);
    } else {
      this._draw(null);
      this._later(() => this._denoiseStep(), DENOISE.stepMs);
    }
  }

  /* Wait, then tear — and only when the page is on screen to see it. */
  _schedule(range) {
    clearTimeout(this._next);
    this._next = this._later(() => {
      if (!this.ctx) return;
      const busy = this._channel !== 2 || this._dn || this._snowing;
      if (busy || (typeof document !== 'undefined' && document.hidden)) this._schedule(BURST.everyMs);
      else this._burst();
    }, this._between(range));
  }

  _burst() {
    for (let k = 0; k < BURST.frames; k++) {
      this._later(() => {
        if (this.ctx && this._channel === 2 && !this._snowing && !this._dn) this._draw(glitchBands(this._random, this.cols, this.rows, this._colors));
      }, k * BURST.stepMs);
    }
    this._later(() => {
      if (!this.ctx) return;
      this._draw(null);
      this._schedule(BURST.everyMs);
    }, BURST.frames * BURST.stepMs);
  }

  /* Grid size from the canvas width, then the name rasterised into it. */
  _layout() {
    const width = Math.max(200, this.canvas.clientWidth || this.root.clientWidth);
    /* ~7px cells on a desktop, ~5px on a phone: big enough to read as
       pixels, small enough that a condensed stroke is several cells wide. */
    const target = width >= 900 ? 7 : width >= 600 ? 6 : 5;
    const cols = Math.round(width / target);
    /* One line where there is room for it, a word per line where there is
       not: set condensed, the whole name runs as a banner across a desktop,
       and on a phone two lines keep each letter tall enough to read in 5px
       cells. */
    this._lines = width >= 900 ? [this._words.join(' ')] : this._words;
    /* Weight, width and family come from the <h1> itself, so the grid and
       the no-JS text are the same type and a CSS change moves both. */
    const cs = getComputedStyle(this.root.querySelector('h1') || this.root);
    const head = `${cs.fontWeight || 800} ${stretchKeyword(cs.fontStretch)}`;
    this._type = this._typeOf(cs);
    const probe = document.createElement('canvas').getContext('2d');
    const font = (s) => `${head} ${s}px ${cs.fontFamily}`;
    this._font = font;
    const size = fitFont(this._lines, cols, (text, s) => { probe.font = font(s); return probe.measureText(text).width; });
    /* Exact, not rounded to whole cells: the cells are shaded by coverage, so a
       fractional baseline costs nothing, and the <h1> that stands in for the
       grid is placed in CSS from the same 0.94 em line and 0.76 em of cap
       height. Rounding each to a cell put the two a cell or more apart. */
    const lineH = size * 0.94;
    const cap = size * 0.76;
    const n = this._lines.length;
    /* Two cells of margin, and never fewer rows than the last baseline plus
       half a cell, or the bottom of a round letter is cut. */
    const rows = Math.max(Math.round(2 + lineH * (n - 1) + cap), Math.ceil(1 + cap + lineH * (n - 1) + 0.5));

    const off = document.createElement('canvas');
    off.width = cols; off.height = rows;
    const g = off.getContext('2d');
    g.font = font(size);
    g.fillStyle = '#fff';
    g.textBaseline = 'alphabetic';
    this._lines.forEach((l, i) => g.fillText(l, 0, 1 + cap + i * lineH));
    const px = g.getImageData(0, 0, cols, rows).data;
    const grid = new Float32Array(cols * rows);
    for (let i = 0; i < grid.length; i++) grid[i] = px[i * 4 + 3] / 255;

    Object.assign(this, { cols, rows, grid, cell: width / cols });

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(rows * this.cell * dpr);
    this.canvas.style.height = `${rows * this.cell}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* One frame. `bands` is null for the plain name, or glitchBands() output. */
  _draw(bands) {
    const { ctx, cols, rows, cell, grid } = this;
    if (!ctx || !grid || this._waiting) return;
    const { text } = this._theme;
    const gap = Math.max(1, cell * 0.14);
    const s = cell - gap;
    const empty = rgba(text, 0.07);
    const rand = this._random;

    /* The denoise is the plain frame with every cell pulled from snow. */
    let dnT = null;
    if (!bands && this._snowing) dnT = 0;
    else if (!bands && this._dn) {
      if (this._dn.start == null && !this._held) {
        this._dn.start = performance.now();
        this._later(() => this._denoiseStep(), DENOISE.stepMs);
      }
      dnT = this._dn.start == null ? 0 : performance.now() - this._dn.start;
    }
    if (dnT != null) this._paintSnow(this._snowing ? 1 : snowDensity(dnT, DENOISE.ms));
    /* The grid stays pure noise while the snow over it is total, then
       settles in the time the snow takes to clear. */
    const gT = dnT == null ? null : Math.max(0, dnT - DENOISE.hold * DENOISE.ms);
    const gSpan = DENOISE.ms * (1 - DENOISE.hold);

    const byRow = new Array(rows).fill(null);
    for (const b of bands || []) for (let y = b.y; y < Math.min(rows, b.y + b.h); y++) byRow[y] = b;

    ctx.clearRect(0, 0, cols * cell, rows * cell);
    for (let y = 0; y < rows; y++) {
      const b = byRow[y];
      for (let x = 0; x < cols; x++) {
        let fill = empty;
        if (!bands && !this._snowing && this._channel === 3) {
          const c = this._theme;
          const bars = [c.text, c.accent, c.accent2, c.pins.lived, c.pins.holiday, c.pins.current, c.pins.worktrip];
          fill = rgba(bars[barIndex(x, cols, 7, y > rows * 0.72)], 1);
        } else if (dnT != null) {
          const v = denoiseCell(grid[y * cols + x], rand() * DENOISE.snow, gT, gSpan);
          fill = rgba(text, Math.max(0.07, Math.round(v * 20) / 20));
        } else if (!b) {
          const v = grid[y * cols + x];
          if (v > INK) fill = rgba(text, v);
        } else if (b.tint) {
          /* Two ghosts of the row, slipped opposite ways: each in its own
             colour, white where they overlap — a mis-registered print. */
          const a = sampleShifted(grid, cols, x, y, b.dx) > INK;
          const c = sampleShifted(grid, cols, x, y, -b.dx) > INK;
          if (a && c) fill = rgba(text, 1);
          else if (a) fill = rgba(b.tint[0], 1);
          else if (c) fill = rgba(b.tint[1], 1);
        } else if (sampleShifted(grid, cols, x, y, b.dx) > INK) {
          fill = rgba(text, 1);
        }
        /* Snow: the odd lit cell where a torn row has nothing to show. */
        if (b && fill === empty && rand() < 0.05) fill = rgba(text, 0.3 + rand() * 0.3);
        ctx.fillStyle = fill;
        ctx.fillRect(x * cell, y * cell, s, s);
      }
    }

    if (this._onReady) { const cb = this._onReady; this._onReady = null; cb(); }
  }

  /* The whole-hero salt-and-pepper at one density; 0 clears and hides it. */
  _paintSnow(density) {
    const c = this.snow;
    if (!c || !this._sctx) return;
    if (!(density > 0)) {
      c.hidden = true;
      return;
    }
    c.hidden = false;
    const w = Math.max(1, Math.ceil(this.root.clientWidth / 3));
    const h = Math.max(1, Math.ceil(this.root.clientHeight / 3));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; this._simg = null; }
    if (!this._simg) this._simg = this._sctx.createImageData(w, h);
    saltPepper(new Uint32Array(this._simg.data.buffer), density, this._random, this._salt, this._pepper);
    this._sctx.putImageData(this._simg, 0, 0);
  }

  destroy() {
    if (this.snow) { this.snow.remove(); this.snow = null; }
    for (const t of this._timers) clearTimeout(t);
    this._timers = [];
    if (this._ro) { this._ro.disconnect(); this._ro = null; }
    for (const { target, type, fn, opts } of this._listeners) {
      try { target.removeEventListener(type, fn, opts); } catch (_) { /* ignore */ }
    }
    this._listeners = [];
    this.ctx = null;
  }
}
