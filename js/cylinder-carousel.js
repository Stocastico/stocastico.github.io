/* CylinderCarousel — the projects, on a wall that bends at the edges.

   The card in the middle is a flat, undistorted picture; toward the edges of the
   screen the wall curves away and the cards grow taller, hard at first sight
   and gently near the middle. The profile and the easing are measured on the
   reference carousel and pinned by test/cylinder.test.mjs: flat across the
   centre card, then a hyperbola; a card moves at once at top speed and eases out
   exponentially (tau 0.22 s), with no spring. The maths is in js/cylinder.js
   (pure); this file is the canvas, the pointer and the loop.

   Drag, flick, wheel sideways, press an arrow key or a button. Optionally it
   advances by itself every few seconds.

   Canvas2D, no Three.js. Each card is rendered once to an offscreen canvas
   (picture, year chip, personal outline, bottom strip — the project-card frame
   of css/styles.css) and then drawn in thin vertical strips, each snapped to
   whole device pixels so neighbours tile with no seam. The real DOM underneath
   is one <a> laid over the centre card and a caption, so keyboard, screen
   reader and crawler get a link and a name, not a picture.

   Still by default: nothing runs between gestures. The loop starts on input and
   stops when the carousel comes to rest. Reduced motion: no easing and no
   autoplay, the cards jump to where they land. */
import { THEME, rgba } from './theme.js';
import {
  cylinderX,
  cylinderS,
  cylinderScale,
  stripSpans,
  bendParams,
  bendScale,
  easeStep,
  momentumTarget,
} from './cylinder.js';

const STEP = 2; // px of the card per strip (4 left visible stairs along the curved edges at 1×)
const GAP = 27; // px between cards, flat (the reference's)
const CARD_RADIUS = 16;
const DRAG_SLOP = 6;
const TAU = 0.22; // s: the reference's easing, 99% of a move in about a second
const IDLE_MS = 110; // after the last wheel event, the carousel settles
let uid = 0; // one id per carousel, for the link's keyboard description
const HINT_BAND = 48; // px under the centre card the browse hint needs to sit in the picture
const AUTOPLAY_MS = 7000; // the reference advances every 7 s
const CURVE_ROOM = 250; // px of curved width at which the full edgeScale is reached
const DEFAULTS = { edgeScale: 1.35, edgeAngle: 0.55, dim: 0.68, cardFrac: 0.67, wall: false, autoplay: false };

const mod = (a, n) => ((a % n) + n) % n;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export class CylinderCarousel {
  /* items: [{ id, title, year, kind, url, img }]
     opts.mode:      'bend' (default: flat middle, curved edges) | 'cylinder'
                     (a true cylinder, curved everywhere; kept for comparison)
     opts.edgeScale: height multiplier at the screen edge in 'bend' (1.35). 1 = flat
     opts.edgeAngle: radians from the axis to the screen edge in 'cylinder' (0.55)
     opts.dim:       0..1, how much the cards beside the centre are darkened (0.68)
     opts.cardFrac:  the centre card's share of the width (0.67): how much of its
                     neighbours shows. Wider card, less neighbour
     opts.wall:      draw a faint band behind the cards that follows the curve (false)
     opts.autoplay:  advance by itself every `autoplay` ms (false; true = 7000).
                     Pauses on hover, focus, input and while off screen; never
                     under reduced motion
     opts.maxDpr:    cap on the canvas's pixel ratio (1.5) */
  constructor(root, items, opts = {}) {
    this.root = root;
    this.items = items;
    this.n = items.length;
    this.mode = opts.mode === 'cylinder' ? 'cylinder' : 'bend';
    this.edgeScale = opts.edgeScale ?? DEFAULTS.edgeScale;
    this.edgeAngle = opts.edgeAngle ?? DEFAULTS.edgeAngle;
    this.dimAmount = opts.dim ?? DEFAULTS.dim;
    this.cardFrac = opts.cardFrac ?? DEFAULTS.cardFrac;
    this.wall = opts.wall ?? DEFAULTS.wall;
    this.maxDpr = opts.maxDpr ?? 1.5; // canvas cost scales with pixels; a photo this soft loses nothing
    this.pos = 0; // in items; 2.0 = item 2 dead centre; unbounded (it loops)
    this.target = 0;
    this._raf = 0;
    this._last = 0;
    this._cards = new Map(); // item index -> { bright, dim }
    this._images = new Map();
    this._listeners = [];
    this._drag = null;
    this._samples = [];
    this._wheelTimer = 0;
    this._wheeling = false;
    this._wheelAt = 0;
    this._dragged = false;
    this._frames = []; // frame times (ms) while moving, for frameStats()
    this._hover = false;
    this._focus = false;
    this._visible = true;
    this._touched = 0;

    this._build();
    this._on(root, 'pointerdown', (e) => this._down(e));
    this._on(root, 'pointermove', (e) => this._move(e));
    this._on(root, 'pointerup', (e) => this._up(e));
    this._on(root, 'pointercancel', (e) => this._up(e));
    this._on(root, 'wheel', (e) => this._wheel(e), { passive: false });
    this._on(root, 'keydown', (e) => this._key(e));
    this._on(root, 'pointerenter', () => (this._hover = true));
    this._on(root, 'pointerleave', () => (this._hover = false));
    this._on(root, 'focusin', () => (this._focus = true));
    this._on(root, 'focusout', () => (this._focus = false));
    // A link is draggable by default: starting a drag on the centre card would
    // hand the gesture to the browser's own link drag, which cancels the pointer
    // and leaves the carousel stuck or jerking. Never let that start.
    this._on(root, 'dragstart', (e) => e.preventDefault());
    this._on(this.link, 'click', (e) => {
      if (this._dragged) e.preventDefault();
    });
    this._on(this.prev, 'click', () => this.go(-1));
    this._on(this.next, 'click', () => this.go(1));

    this._ro = new ResizeObserver(() => this._layout());
    this._ro.observe(root);
    this._io = new IntersectionObserver((entries) => {
      this._visible = entries.some((e) => e.isIntersecting);
    });
    this._io.observe(root);
    // The year chip is drawn on a canvas, and drawing does not make the browser
    // fetch a font: ask for the two faces, then redraw the cards that were
    // built in the fallback.
    Promise.all([document.fonts?.load('500 13px "JetBrains Mono"'), document.fonts?.load('500 12px Archivo')])
      .catch(() => {})
      .then(() => {
        this._cards.clear();
        this._schedule();
      });
    // A taller or shorter window changes the room a pinned carousel has, which
    // the observer above cannot see when the carousel's own box is unchanged.
    this._on(window, 'resize', () => this._layout());
    items.forEach((it, i) => this._loadImage(i, it.img));
    this._autoplay(opts.autoplay ?? DEFAULTS.autoplay);
  }

  /* Change the look without rebuilding: { edgeScale, edgeAngle, dim, cardFrac,
     wall, autoplay }. */
  set(opts) {
    if (opts.edgeScale !== undefined) this.edgeScale = opts.edgeScale;
    if (opts.edgeAngle !== undefined) this.edgeAngle = opts.edgeAngle;
    if (opts.dim !== undefined) this.dimAmount = opts.dim;
    if (opts.cardFrac !== undefined) this.cardFrac = opts.cardFrac;
    if (opts.wall !== undefined) this.wall = opts.wall;
    if (opts.autoplay !== undefined) this._autoplay(opts.autoplay);
    this._cards.clear();
    this._layout();
  }

  /* Frame times seen while the carousel was moving: { n, avg, p95 } in ms. */
  frameStats() {
    const f = this._frames.toSorted((a, b) => a - b);
    if (!f.length) return { n: 0, avg: 0, p95: 0 };
    return { n: f.length, avg: f.reduce((s, x) => s + x, 0) / f.length, p95: f[Math.min(f.length - 1, Math.floor(f.length * 0.95))] };
  }

  /* ---- autoplay ------------------------------------------------------ */

  _autoplay(ms) {
    clearInterval(this._auto);
    this._auto = 0;
    if (!ms) return;
    const every = ms === true ? AUTOPLAY_MS : ms;
    this._auto = setInterval(() => {
      const quiet = performance.now() - this._touched > every;
      if (document.hidden || !this._visible || this._hover || this._focus || this._drag || this._wheeling || !quiet || reduced()) return;
      this.go(1);
    }, every);
  }

  /* ---- DOM ---------------------------------------------------------- */

  _build() {
    const r = this.root;
    r.classList.add('cyl');
    r.setAttribute('role', 'region');
    r.setAttribute('aria-roledescription', 'carousel');
    r.setAttribute('aria-label', 'Projects');
    /* The keyboard hint is said to a screen reader by the link it applies to
       (aria-describedby); the visible hint beside it is the same words for
       the eye, so it is hidden from AT rather than read twice. */
    const keys = `cyl-keys-${++uid}`;
    r.innerHTML = `
      <canvas class="cyl-canvas" aria-hidden="true"></canvas>
      <div class="cyl-cues" aria-hidden="true">
        <svg class="cyl-cue cyl-cue--prev" viewBox="0 0 16 40" focusable="false"><path d="M14 2 2 20 14 38"/></svg>
        <svg class="cyl-cue cyl-cue--next" viewBox="0 0 16 40" focusable="false"><path d="M2 2 14 20 2 38"/></svg>
      </div>
      <a class="cyl-open" draggable="false" aria-describedby="${keys}"></a>
      <div class="cyl-bar">
        <button class="cyl-btn" type="button" aria-label="Previous project" title="Previous project">←</button>
        <div class="cyl-caption" aria-live="polite"><span class="cyl-count"><span class="visually-hidden"></span><span aria-hidden="true"></span></span><strong class="cyl-title"></strong><span class="cyl-meta"></span><span class="cyl-sum"></span></div>
        <button class="cyl-btn" type="button" aria-label="Next project" title="Next project">→</button>
      </div>
      <p class="cyl-hint" aria-hidden="true"><span class="cyl-hint-fine">Drag, or use ← → to browse</span><span class="cyl-hint-coarse">Swipe to browse</span></p>
      <span class="visually-hidden" id="${keys}">Use the left and right arrow keys to move between projects.</span>`;
    this.canvas = r.querySelector('.cyl-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.link = r.querySelector('.cyl-open');
    this.bar = r.querySelector('.cyl-bar');
    this.prev = r.querySelectorAll('.cyl-btn')[0];
    this.next = r.querySelectorAll('.cyl-btn')[1];
    this.title = r.querySelector('.cyl-title');
    this.meta = r.querySelector('.cyl-meta');
    this.sum = r.querySelector('.cyl-sum');
    this.hint = r.querySelector('.cyl-hint');
    const [countSr, countShown] = r.querySelector('.cyl-count').children;
    this.countSr = countSr;
    this.countShown = countShown;
  }

  _on(el, type, fn, opts) {
    el.addEventListener(type, fn, opts);
    this._listeners.push(() => el.removeEventListener(type, fn, opts));
  }

  _loadImage(i, src) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      this._images.set(i, img);
      this._cards.delete(i);
      this._schedule();
    };
    img.src = src;
  }

  /* ---- the profile ---------------------------------------------------- */

  /* Height multiplier at arc length s, and screen x of that point, and back. In
     'bend' x is the arc length itself. */
  _scaleAt(s) {
    return this.mode === 'bend' ? bendScale(s, this.bend) : cylinderScale(s, this.R);
  }

  _xAt(s) {
    return this.mode === 'bend' ? s : cylinderX(s, this.R, this.F, 'equidistant');
  }

  _sAt(x) {
    return this.mode === 'bend' ? x : cylinderS(x, this.R, this.F, 'equidistant');
  }

  /* ---- layout ------------------------------------------------------- */

  /* Geometry for a centre card `cardW` wide: its height, the pitch, the curve
     and the canvas height the curve needs at the screen edge. */
  _fit(cardW) {
    const W = this.W;
    this.cardW = Math.max(160, Math.round(cardW));
    this.cardH = Math.round((this.cardW * 9) / 16);
    this.pitch = this.cardW + GAP;
    let maxScale;
    if (this.mode === 'bend') {
      // flat across the centre card and its gap; how much room is left to curve
      // in decides how much of the requested edgeScale is used (a phone, where
      // the card fills the screen, has nothing to bend)
      const flat = this.cardW / 2 + GAP;
      const room = Math.max(0, W / 2 - flat);
      const edge = 1 + (this.edgeScale - 1) * Math.min(1, room / CURVE_ROOM);
      this.bend = bendParams({ halfWidth: W / 2, flat, edgeScale: edge });
      maxScale = bendScale(W / 2, this.bend);
    } else {
      // R = F: the cylinder's radius is the focal distance, and the screen edge
      // (W/2) sits edgeAngle from the axis.
      this.R = this.F = W / 2 / this.edgeAngle;
      maxScale = cylinderScale(this.R * this.edgeAngle, this.R);
    }
    this.H = Math.round(this.cardH * maxScale + 32);
  }

  _layout() {
    const W = this.root.clientWidth;
    if (!W) return;
    this.dpr = Math.min(this.maxDpr, window.devicePixelRatio || 1);
    this.W = W;
    // On a phone one card should own the screen. On a desktop the card is a
    // share of the width, not a fixed size, so a wide screen does not turn the
    // neighbours into the main event.
    let cw = W < 700 ? W * 0.74 : Math.min(1100, W * this.cardFrac);
    this._fit(cw);
    // Where the page gives the carousel a ceiling (the pinned screen on a
    // desktop sets max-height in CSS) the card shrinks until canvas and
    // caption fit under it. The curve's room changes with the card, so it
    // converges in a couple of passes rather than one.
    const ceiling = parseFloat(getComputedStyle(this.root).maxHeight);
    /* The browse hint sits in the band the curve leaves empty under the flat
       centre card when that band is tall enough for it (a desktop: about a
       hundred pixels), so it costs the picture nothing; where the curve has
       faded out (a phone) it drops into the flow under the caption. */
    const fits = (hint) => {
      if (!Number.isFinite(ceiling)) return;
      const room = ceiling - this.bar.offsetHeight - (hint ? this.hint.offsetHeight : 0) - 16;
      for (let i = 0; i < 4 && this.H > room && room > 120; i++) {
        cw = (cw * (room - 32)) / (this.H - 32);
        this._fit(cw);
      }
    };
    this._barH = this.bar.offsetHeight;
    fits(false);
    const band = (this.H - this.cardH) / 2;
    const over = band >= HINT_BAND;
    if (!over) fits(true);
    this.root.classList.toggle('cyl--hint-over', over);
    this.root.style.setProperty('--cyl-hint-y', `${Math.round(this.H / 2 + this.cardH / 2 + Math.min(24, band / 3))}px`);
    this.canvas.width = Math.round(W * this.dpr);
    this.canvas.height = Math.round(this.H * this.dpr);
    this.canvas.style.height = `${this.H}px`;
    this.root.style.setProperty('--cyl-h', `${this.H}px`);
    this._cards.clear();
    this._render();
  }

  /* ---- the cards ----------------------------------------------------- */

  _card(i) {
    let c = this._cards.get(i);
    if (c) return c;
    const img = this._images.get(i);
    if (!img) return null;
    const it = this.items[i];
    const { cardW: w, cardH: h, dpr } = this;
    const make = () => {
      const cv = document.createElement('canvas');
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      const x = cv.getContext('2d');
      x.scale(dpr, dpr);
      return [cv, x];
    };
    const [bright, bx] = make();
    bx.save();
    bx.beginPath();
    bx.roundRect(0, 0, w, h, CARD_RADIUS);
    bx.clip();
    bx.fillStyle = THEME.mapBg;
    bx.fillRect(0, 0, w, h);
    const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const iw = img.naturalWidth * k;
    const ih = img.naturalHeight * k;
    bx.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
    // the strip along the bottom: filled for work, outlined for personal
    bx.fillStyle = THEME.accent2;
    if (it.kind === 'personal') {
      bx.fillRect(0, h - 4, w, 1);
      bx.fillRect(0, h - 1, w, 1);
    } else bx.fillRect(0, h - 4, w, 4);
    bx.restore();
    // year chip, bottom right, on a solid ground so it never depends on the image
    bx.font = '500 13px "JetBrains Mono", ui-monospace, monospace';
    const tw = bx.measureText(it.year).width;
    bx.fillStyle = THEME.bg;
    bx.beginPath();
    bx.roundRect(w - tw - 36, h - 40, tw + 24, 26, 4);
    bx.fill();
    bx.fillStyle = THEME.text;
    bx.textBaseline = 'middle';
    bx.fillText(it.year, w - tw - 24, h - 27);
    if (it.kind === 'personal') {
      bx.font = '500 12px Archivo, system-ui, sans-serif';
      const pw = bx.measureText('Personal').width;
      bx.strokeStyle = THEME.textMuted;
      bx.lineWidth = 1;
      bx.beginPath();
      bx.roundRect(w - tw - 36 - pw - 24, h - 40, pw + 16, 26, 4);
      bx.fillStyle = THEME.bg;
      bx.fill();
      bx.stroke();
      bx.fillStyle = THEME.textMuted;
      bx.fillText('Personal', w - tw - 36 - pw - 16, h - 27);
    }
    // a darkened twin, crossfaded as a card leaves the centre
    let dim = null;
    if (this.dimAmount > 0) {
      let dx;
      [dim, dx] = make();
      dx.drawImage(bright, 0, 0, w, h);
      dx.globalCompositeOperation = 'source-atop';
      dx.fillStyle = rgba(THEME.bg, this.dimAmount);
      dx.fillRect(0, 0, w, h);
    }
    c = { bright, dim };
    this._cards.set(i, c);
    return c;
  }

  /* ---- drawing -------------------------------------------------------- */

  _render() {
    if (!this.W) return;
    // The edge cues say "this goes on sideways"; once the visitor has moved
    // off the first card, by any input, they know, and the cues go.
    if (!this._browsed && Math.abs(this.pos) > 0.25) {
      this._browsed = true;
      this.root.classList.add('cyl--browsed');
    }
    const { ctx, W, H, dpr, cardW, cardH, pitch } = this;
    const bend = this.mode === 'bend';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const cx = W / 2;
    const cy = H / 2;

    // optionally the wall itself: a band whose edges bend with the cards
    if (this.wall) {
      const half = cardH / 2 + 30;
      ctx.beginPath();
      const xs = [];
      for (let x = -W / 2; x <= W / 2 + 4; x += 4) xs.push(Math.min(x, W / 2));
      xs.forEach((x, i) => {
        const y = cy - half * this._scaleAt(this._sAt(x));
        i ? ctx.lineTo(cx + x, y) : ctx.moveTo(cx + x, y);
      });
      for (let i = xs.length - 1; i >= 0; i--) ctx.lineTo(cx + xs[i], cy + half * this._scaleAt(this._sAt(xs[i])));
      ctx.closePath();
      ctx.fillStyle = rgba(THEME.bgAlt, 0.5);
      ctx.fill();
    }

    // the cards, as vertical strips snapped to device pixels so they tile
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const base = Math.round(this.pos);
    const live = new Set();
    const spanOpts = bend
      ? { mode: 'bend', bend: this.bend, radius: 1, focal: 1 }
      : { mode: 'equidistant', radius: this.R, focal: this.F };
    for (let j = base - 3; j <= base + 3; j++) {
      const i = mod(j, this.n);
      const dist = j - this.pos;
      const sCentre = dist * pitch;
      const spans = stripSpans({ width: cardW, step: STEP, offset: sCentre - cardW / 2, ...spanOpts });
      if (!spans.length) continue;
      live.add(i);
      const card = this._card(i);
      if (!card) continue;
      const t = card.dim ? Math.min(1, Math.abs(dist)) : 0; // 0 at the centre, 1 a card away
      for (const sp of spans) {
        const X1 = Math.round((cx + sp.dx) * dpr);
        const X2 = Math.round((cx + sp.dx2) * dpr);
        if (X2 <= X1) continue;
        const dh = cardH * sp.scale * dpr;
        const dy = cy * dpr - dh / 2;
        const sx = sp.sx * dpr;
        const sw = sp.sw * dpr;
        if (t >= 1) ctx.drawImage(card.dim, sx, 0, sw, cardH * dpr, X1, dy, X2 - X1, dh);
        else if (t <= 0) ctx.drawImage(card.bright, sx, 0, sw, cardH * dpr, X1, dy, X2 - X1, dh);
        else {
          ctx.drawImage(card.dim, sx, 0, sw, cardH * dpr, X1, dy, X2 - X1, dh);
          ctx.globalAlpha = 1 - t;
          ctx.drawImage(card.bright, sx, 0, sw, cardH * dpr, X1, dy, X2 - X1, dh);
          ctx.globalAlpha = 1;
        }
      }
    }
    for (const k of [...this._cards.keys()]) if (!live.has(k) && this._images.has(k) && this._cards.size > 9) this._cards.delete(k);

    this._syncDom(cx, cy);
  }

  /* The <a> follows the centre card; the caption follows the item that is
     nearest. The link only takes the pointer once the carousel is at rest. */
  _syncDom(cx, cy) {
    const { cardW, cardH, pitch } = this;
    const j = Math.round(this.pos);
    const sc = (j - this.pos) * pitch;
    const x1 = cx + this._xAt(sc - cardW / 2);
    const x2 = cx + this._xAt(sc + cardW / 2);
    const hh = cardH * this._scaleAt(sc);
    Object.assign(this.link.style, {
      left: `${x1}px`,
      width: `${x2 - x1}px`,
      top: `${cy - hh / 2}px`,
      height: `${hh}px`,
      pointerEvents: Math.abs(this.pos - j) < 0.02 && !this._drag ? 'auto' : 'none',
    });
    const it = this.items[mod(j, this.n)];
    if (this._shown !== it.id) {
      this._shown = it.id;
      this.link.href = it.url;
      this.link.setAttribute('aria-label', `Open ${it.title}`);
      this.title.textContent = it.title;
      /* One line: the summary's first sentence, cut by CSS where the caption ends. */
      this.sum.textContent = (it.summary.match(/^.*?[.!?](?=\s|$)/) || [it.summary])[0];
      this.meta.textContent = `${it.kind === 'personal' ? 'Personal' : 'Work'} · ${it.year}`;
      /* "04 / 15" for the eye, "Project 4 of 15" for the ear: read out as
         digits and a slash it would be "zero four slash fifteen". */
      const k = mod(j, this.n) + 1;
      const w = Math.max(2, String(this.n).length);
      this.countShown.textContent = `${String(k).padStart(w, '0')} / ${String(this.n).padStart(w, '0')}`;
      this.countSr.textContent = `Project ${k} of ${this.n}: `;
      /* The caption's height is part of the fit: the first layout measured it
         empty, and a pinned host at its max-height does not resize when its
         content grows, so the observer would never say. Refit if it moved. */
      if (this._barH !== undefined && this.bar.offsetHeight !== this._barH) requestAnimationFrame(() => this._layout());
    }
  }

  /* ---- motion --------------------------------------------------------- */

  _schedule() {
    if (this._raf) return;
    this._last = performance.now();
    this._first = true;
    this._raf = requestAnimationFrame((t) => this._tick(t));
  }

  _tick(t) {
    this._raf = 0;
    const ms = t - this._last;
    const dt = Math.min(0.05, ms / 1000);
    this._last = t;
    if (!this._first) {
      this._frames.push(ms);
      if (this._frames.length > 240) this._frames.shift();
    }
    this._first = false;

    if (!this._drag && !this._wheeling && this.target !== null) {
      this.pos = reduced() ? this.target : easeStep(this.pos, this.target, dt, TAU);
      if (Math.abs(this.target - this.pos) < 5e-4) this.pos = this.target;
    }
    this._render();
    const moving = this._drag || this._wheeling || (this.target !== null && this.pos !== this.target);
    if (moving) this._raf = requestAnimationFrame((tt) => this._tick(tt));
  }

  go(delta) {
    this._touched = performance.now();
    this.target = Math.round(this.target ?? this.pos) + delta;
    this._schedule();
  }

  /* Let go of the carousel at `vel` items per second: settle on the card that
     speed would carry it to. */
  _release(vel) {
    this.target = momentumTarget(this.pos, vel);
    this._schedule();
  }

  /* ---- input ---------------------------------------------------------- */

  _down(e) {
    if (e.button !== 0 || e.target.closest('.cyl-bar')) return;
    this._touched = performance.now();
    this._dragged = false;
    this._press = { id: e.pointerId, x: e.clientX, pos: this.pos };
  }

  _move(e) {
    const p = this._press;
    if (!p || e.pointerId !== p.id) return;
    if (!this._drag) {
      if (Math.abs(e.clientX - p.x) < DRAG_SLOP) return;
      this._drag = true;
      this._dragged = true;
      this.root.setPointerCapture(e.pointerId);
      this.root.classList.add('is-dragging');
      this.target = null;
      this._samples = [];
      this._schedule();
    }
    this.pos = p.pos - (e.clientX - p.x) / this.pitch;
    this._samples.push({ t: e.timeStamp, pos: this.pos });
    while (this._samples.length > 2 && e.timeStamp - this._samples[0].t > 120) this._samples.shift();
  }

  _up(e) {
    const p = this._press;
    if (!p || e.pointerId !== p.id) return;
    this._press = null;
    this._touched = performance.now();
    if (this._drag) {
      this._drag = false;
      this.root.classList.remove('is-dragging');
      // speed over the last ~100 ms, or none if the pointer had stopped
      const s = this._samples;
      let v = 0;
      if (s.length > 1 && e.timeStamp - s[s.length - 1].t < 90) {
        const a = s[0];
        const b = s[s.length - 1];
        v = ((b.pos - a.pos) / Math.max(1, b.t - a.t)) * 1000;
      }
      this._release(v);
      // a click follows a captured drag; swallow it
      setTimeout(() => (this._dragged = false), 0);
      return;
    }
    // a tap on a card beside the centre brings it to the centre
    const rect = this.root.getBoundingClientRect();
    const s = this._sAt(e.clientX - rect.left - this.W / 2);
    const j = Math.round(this.pos + s / this.pitch);
    if (j !== Math.round(this.pos) && e.target === this.canvas) {
      this.target = j;
      this._schedule();
    }
  }

  /* A trackpad sends a stream of small horizontal deltas (and its own
     momentum): follow them 1:1, and settle once they stop. A mouse wheel sends
     a notch per click (Shift + wheel, or a sideways wheel): one notch, one
     card. A plain vertical mouse wheel is left alone, so the page still
     scrolls. */
  _wheel(e) {
    if (e.ctrlKey) return;
    let d = e.deltaX;
    if (!d && e.shiftKey) d = e.deltaY;
    if (!d || (!e.shiftKey && Math.abs(e.deltaX) <= Math.abs(e.deltaY))) return;
    e.preventDefault();
    this._touched = performance.now();
    const px = e.deltaMode === 1 ? d * 16 : e.deltaMode === 2 ? d * this.W : d;
    const now = e.timeStamp;
    // Chrome reports a notch as 100 device px, so 50 CSS px on a 2x display
    const notch = e.deltaMode !== 0 || (Math.abs(px) * (window.devicePixelRatio || 1) >= 90 && now - this._wheelAt > 80);
    this._wheelAt = now;
    if (notch && !this._wheeling) {
      this.go(Math.sign(px));
      return;
    }
    this._wheeling = true;
    this.target = null;
    this.pos += px / this.pitch;
    this._wheelV = 0.7 * (this._wheelV ?? 0) + 0.3 * ((px / this.pitch / Math.max(1, e.timeStamp - (this._wheelT ?? e.timeStamp - 16))) * 1000);
    this._wheelT = e.timeStamp;
    this._schedule();
    clearTimeout(this._wheelTimer);
    this._wheelTimer = setTimeout(() => {
      this._wheeling = false;
      const v = this._wheelV ?? 0;
      this._wheelV = 0;
      this._wheelT = undefined;
      this._release(v);
    }, IDLE_MS);
  }

  _key(e) {
    if (e.key === 'ArrowLeft') this.go(-1);
    else if (e.key === 'ArrowRight') this.go(1);
    else return;
    e.preventDefault();
  }

  destroy() {
    cancelAnimationFrame(this._raf);
    clearTimeout(this._wheelTimer);
    clearInterval(this._auto);
    this._ro?.disconnect();
    this._io?.disconnect();
    this._listeners.forEach((off) => off());
    this._listeners = [];
  }
}

/* The carousel is built late and is not as tall as the cards it replaces.
   While it settles, whoever is already past it stays where they are, and a
   jump to an anchor below it is aimed again. Call before building. */
export function holdPlace(host, ms = 2000) {
  const id = decodeURIComponent(location.hash.slice(1));
  let target = id ? document.getElementById(id) : null;
  if (target && !(host.compareDocumentPosition(target) & 4 /* following */)) target = null;
  const root = document.documentElement;
  let height = host.offsetHeight;
  let y = scrollY;
  /* Not once the height has changed: that scroll may be the browser's own. */
  const note = () => { if (host.offsetHeight === height) y = scrollY; };
  const release = () => { target = null; };
  const ro = new ResizeObserver(() => {
    /* Still far: a smooth scroll goes on to the new place (CSS decides). */
    if (target) target.scrollIntoView({ behavior: target.getBoundingClientRect().top < innerHeight ? 'instant' : 'auto' });
    else if (host.getBoundingClientRect().bottom + scrollY - host.offsetHeight + height <= y) {
      scrollTo({ top: y + host.offsetHeight - height, behavior: 'instant' });
    }
    height = host.offsetHeight;
    y = scrollY;
  });
  const gestures = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  root.style.overflowAnchor = 'none'; // or the browser corrects it a second time
  addEventListener('scroll', note, { passive: true });
  for (const g of gestures) addEventListener(g, release, { passive: true });
  ro.observe(host);
  const stop = () => {
    clearTimeout(timer);
    ro.disconnect();
    root.style.overflowAnchor = '';
    removeEventListener('scroll', note);
    for (const g of gestures) removeEventListener(g, release);
  };
  const timer = setTimeout(stop, ms);
  return stop;
}
