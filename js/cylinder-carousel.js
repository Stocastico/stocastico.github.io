/* CylinderCarousel — the projects, seen from inside a cylinder.

   You stand at the axis and the cards are pasted on the wall around you: the
   one ahead is flat and full size, the ones either side bend away and grow
   taller toward the edges of the screen. Drag, flick, wheel sideways, press an
   arrow key or a button. The maths is in js/cylinder.js (pure, tested); this
   file is the canvas, the pointer and the loop.

   Canvas2D, no Three.js. Each card is rendered once to an offscreen canvas
   (picture, year chip, personal outline, bottom strip — the project-card frame
   of css/styles.css) and then drawn onto the cylinder in thin vertical strips,
   each snapped to whole device pixels so neighbours tile with no seam and no
   double-blended overlap. The real DOM underneath is one <a> laid over the
   centre card and a caption, so keyboard, screen reader and crawler get a link
   and a name, not a picture.

   Motion is a critically damped spring that inherits the speed a drag was
   released at, so a flick carries on and settles instead of stopping dead.

   Still by default: nothing runs between gestures. The loop starts on input
   and stops when the carousel comes to rest. Reduced motion: no easing, the
   cards jump to where they land. */
import { THEME, rgba } from './theme.js';
import { cylinderX, cylinderS, cylinderScale, stripSpans, springStep, momentumTarget } from './cylinder.js';

const STEP = 4; // px of the card per strip
const GAP = 28; // px between cards, flat
const CARD_RADIUS = 16;
const DRAG_SLOP = 6;
const OMEGA = 10; // spring stiffness, rad/s: settles in about half a second
const IDLE_MS = 110; // after the last wheel event, the carousel settles
const DEFAULTS = { edgeAngle: 0.55, dim: 0.25, cardFrac: 0.64 };
const MAX_CARD = 1100; // px; past this a card is bigger than a 16:9 thumbnail can fill

const mod = (a, n) => ((a % n) + n) % n;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export class CylinderCarousel {
  /* items: [{ id, title, year, kind, url, img }]
     opts.mode:      'equidistant' (default) | 'tan'
     opts.edgeAngle: radians from the axis to the screen edge; the curvature (0.55)
     opts.dim:       0..1, how much the cards beside the centre are darkened (0.25)
     opts.cardFrac:  the centre card's share of the width (0.64): how much of its
                     neighbours shows. Wider card, less neighbour
     opts.maxDpr:    cap on the canvas's pixel ratio (1.5) */
  constructor(root, items, opts = {}) {
    this.root = root;
    this.items = items;
    this.n = items.length;
    this.mode = opts.mode === 'tan' ? 'tan' : 'equidistant';
    this.edgeAngle = opts.edgeAngle ?? DEFAULTS.edgeAngle;
    this.dimAmount = opts.dim ?? DEFAULTS.dim;
    this.cardFrac = opts.cardFrac ?? DEFAULTS.cardFrac;
    this.maxDpr = opts.maxDpr ?? 1.5; // canvas cost scales with pixels; a photo this soft loses nothing
    this.pos = 0; // in items; 2.0 = item 2 dead centre; unbounded (it loops)
    this.vel = 0; // items per second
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

    this._build();
    this._on(root, 'pointerdown', (e) => this._down(e));
    this._on(root, 'pointermove', (e) => this._move(e));
    this._on(root, 'pointerup', (e) => this._up(e));
    this._on(root, 'pointercancel', (e) => this._up(e));
    this._on(root, 'wheel', (e) => this._wheel(e), { passive: false });
    this._on(root, 'keydown', (e) => this._key(e));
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
    document.fonts?.ready.then(() => {
      this._cards.clear();
      this._schedule();
    });
    items.forEach((it, i) => this._loadImage(i, it.img));
  }

  /* Change the look without rebuilding: { edgeAngle, dim }. */
  set(opts) {
    if (opts.edgeAngle !== undefined) this.edgeAngle = opts.edgeAngle;
    if (opts.dim !== undefined) this.dimAmount = opts.dim;
    if (opts.cardFrac !== undefined) this.cardFrac = opts.cardFrac;
    this._cards.clear();
    this._layout();
  }

  /* Frame times seen while the carousel was moving: { n, avg, p95 } in ms. */
  frameStats() {
    const f = [...this._frames].sort((a, b) => a - b);
    if (!f.length) return { n: 0, avg: 0, p95: 0 };
    return { n: f.length, avg: f.reduce((s, x) => s + x, 0) / f.length, p95: f[Math.min(f.length - 1, Math.floor(f.length * 0.95))] };
  }

  /* ---- DOM ---------------------------------------------------------- */

  _build() {
    const r = this.root;
    r.classList.add('cyl');
    r.setAttribute('role', 'region');
    r.setAttribute('aria-roledescription', 'carousel');
    r.setAttribute('aria-label', 'Projects');
    r.tabIndex = 0;
    r.innerHTML = `
      <canvas class="cyl-canvas" aria-hidden="true"></canvas>
      <a class="cyl-open" tabindex="-1" draggable="false"></a>
      <div class="cyl-bar">
        <button class="cyl-btn" type="button" aria-label="Previous project">←</button>
        <div class="cyl-caption" aria-live="polite"><strong class="cyl-title"></strong><span class="cyl-meta"></span></div>
        <button class="cyl-btn" type="button" aria-label="Next project">→</button>
      </div>`;
    this.canvas = r.querySelector('.cyl-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.link = r.querySelector('.cyl-open');
    this.prev = r.querySelectorAll('.cyl-btn')[0];
    this.next = r.querySelectorAll('.cyl-btn')[1];
    this.title = r.querySelector('.cyl-title');
    this.meta = r.querySelector('.cyl-meta');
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

  /* ---- layout ------------------------------------------------------- */

  _layout() {
    const W = this.root.clientWidth;
    if (!W) return;
    this.dpr = Math.min(this.maxDpr, window.devicePixelRatio || 1);
    this.W = W;
    // On a phone one card should own the screen. On a desktop the card is a
    // share of the width, not a fixed size, so a wide screen does not turn the
    // neighbours into the main event.
    this.cardW = Math.round(W < 700 ? W * 0.74 : Math.min(MAX_CARD, W * this.cardFrac));
    this.cardH = Math.round((this.cardW * 9) / 16);
    this.pitch = this.cardW + GAP;
    // R = F: the cylinder's radius is the focal distance, and the screen edge
    // (W/2) sits edgeAngle from the axis.
    const a = this.edgeAngle;
    this.R = this.F = this.mode === 'tan' ? W / 2 / Math.tan(a) : W / 2 / a;
    // tall enough for the wall at the screen edge, where it has grown the most
    this.H = Math.round((this.cardH / 2 + 30) * 2 * cylinderScale(cylinderS(W / 2, this.R, this.F, this.mode), this.R) + 16);
    this.canvas.width = Math.round(W * this.dpr);
    this.canvas.height = Math.round(this.H * this.dpr);
    this.canvas.style.height = `${this.H}px`;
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
    const { ctx, W, H, dpr, R, F, cardW, cardH, pitch, mode } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const cx = W / 2;
    const cy = H / 2;

    // the wall itself: a band whose top and bottom edges bend with the cards
    const half = cardH / 2 + 30;
    ctx.beginPath();
    const xs = [];
    for (let x = -W / 2; x <= W / 2 + 4; x += 4) xs.push(Math.min(x, W / 2));
    xs.forEach((x, i) => {
      const y = cy - half * cylinderScale(cylinderS(x, R, F, mode), R);
      i ? ctx.lineTo(cx + x, y) : ctx.moveTo(cx + x, y);
    });
    for (let i = xs.length - 1; i >= 0; i--) {
      const x = xs[i];
      ctx.lineTo(cx + x, cy + half * cylinderScale(cylinderS(x, R, F, mode), R));
    }
    ctx.closePath();
    ctx.fillStyle = rgba(THEME.bgAlt, 0.5);
    ctx.fill();

    // the cards, as vertical strips snapped to device pixels so they tile
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const base = Math.round(this.pos);
    const live = new Set();
    for (let j = base - 3; j <= base + 3; j++) {
      const i = mod(j, this.n);
      const dist = j - this.pos;
      const sCentre = dist * pitch;
      const spans = stripSpans({ width: cardW, step: STEP, offset: sCentre - cardW / 2, radius: R, focal: F, mode });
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
    const { R, F, cardW, cardH, pitch, mode } = this;
    const j = Math.round(this.pos);
    const sc = (j - this.pos) * pitch;
    const x1 = cx + cylinderX(sc - cardW / 2, R, F, mode);
    const x2 = cx + cylinderX(sc + cardW / 2, R, F, mode);
    const k = cylinderScale(sc, R);
    const hh = cardH * k;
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
      this.meta.textContent = `${it.kind === 'personal' ? 'Personal' : 'Work'} · ${it.year}`;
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
      if (reduced()) {
        this.pos = this.target;
        this.vel = 0;
      } else {
        const s = springStep(this.pos, this.vel, this.target, dt, OMEGA);
        this.pos = s.pos;
        this.vel = s.vel;
        if (Math.abs(this.target - this.pos) < 5e-4 && Math.abs(this.vel) < 5e-3) {
          this.pos = this.target;
          this.vel = 0;
        }
      }
    }
    this._render();
    const moving = this._drag || this._wheeling || (this.target !== null && (this.pos !== this.target || this.vel !== 0));
    if (moving) this._raf = requestAnimationFrame((tt) => this._tick(tt));
  }

  go(delta) {
    this.target = Math.round(this.target ?? this.pos) + delta;
    this._schedule();
  }

  /* Let go of the carousel at `vel` items per second: carry on, then settle. */
  _release(vel) {
    this.vel = vel;
    this.target = momentumTarget(this.pos, vel);
    this._schedule();
  }

  /* ---- input ---------------------------------------------------------- */

  _down(e) {
    if (e.button !== 0 || e.target.closest('.cyl-bar')) return;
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
      this.vel = 0;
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
    if (this._drag) {
      this._drag = false;
      this.root.classList.remove('is-dragging');
      // speed over the last ~100 ms, or none if the pointer had stopped
      const s = this._samples;
      let v = 0;
      if (s.length > 1 && e.timeStamp - s[s.length - 1].t < 90) {
        const a = s[0];
        const b = s[s.length - 1];
        v = (b.pos - a.pos) / Math.max(1, b.t - a.t) * 1000;
      }
      this._release(v);
      // a click follows a captured drag; swallow it
      setTimeout(() => (this._dragged = false), 0);
      return;
    }
    // a tap on a card beside the centre brings it to the centre
    const rect = this.root.getBoundingClientRect();
    const s = cylinderS(e.clientX - rect.left - this.W / 2, this.R, this.F, this.mode);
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
    this._ro?.disconnect();
    this._listeners.forEach((off) => off());
    this._listeners = [];
  }
}
