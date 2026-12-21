/* The TV intro: the homepage opens on a 1960s television in a room, with the
   live hero on its screen, and the scroll zooms into the screen until the TV
   is gone and the hero fills the window. Then the page scrolls on.

   The hero is the real #hero, not a picture of it: it is moved into a sticky
   stage and scaled onto the screen's rectangle every frame, so the grid's
   static bursts play on the TV and the name is the page's heading all along.
   The TV itself is decoration built here (aria-hidden), so no-JS visitors,
   phones (under 768px), reduced motion and forced colours never get it and
   keep the plain hero. Loaded lazily from js/main.js; css/tv-intro.css rides
   with this chunk. */
import '../css/tv-intro.css';
import { keepAnchor } from './utils.js';
import { CLOCK, handAngles, msToNextMinute } from './tv-clock.js';

export const TV_QUERY = '(min-width: 768px) and (prefers-reduced-motion: no-preference) and (forced-colors: none)';

/* Geometry of the set, in the TV's own pixels: the screen is 640×400 with its
   centre at (410, 260), which is the zoom's transform origin. */
const SCREEN_W = 640;
const SCREEN_H = 400;
const ROOM_W = 3077;
const ROOM_H = 1925;
/* Where the TV sits in the room photograph, from the screen centre at the
   start (the room is framed, not the TV). */
const START_DX = 106.5;
const START_DY = -176;

/* The room's light skirting board, in the TV's pixels (y): where the scroll
   hint sits on the first screen. */
const BOARD_Y = 1068;

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => x * x * (3 - 2 * x);

/* Everything about one frame, as numbers. Pure, so the arithmetic is unit
   tested: p is scroll progress through the intro, 0..1. */
export function tvFrame(p, W, H) {
  const S = Math.max(W / SCREEN_W, H / SCREEN_H) * 1.03;      /* screen covers the window */
  const s0 = Math.max(W / ROOM_W, H / ROOM_H) * 1.02;          /* room covers the window */
  const k = smooth(Math.min(1, p / 0.85));
  const s = s0 * Math.pow(S / s0, k);
  const tx = START_DX * s * (1 - k);
  const ty = START_DY * s * (1 - k);
  /* The hero is fitted inside the screen (contain), never past full size. */
  const hs = Math.min(1, (SCREEN_W * s) / W, (SCREEN_H * s) / H);
  return {
    s, tx, ty, hs,
    /* Where the board crosses the window, kept a little above its bottom. */
    hintY: Math.min(H - 24, H / 2 + ty + (BOARD_Y - 260) * s),
    /* The navbar stays hidden until the TV has gone. */
    hideNav: p < 0.75,
    tvOpacity: 1 - clamp01((p - 0.5) / 0.25),
    scan: 1 - clamp01((p - 0.6) / 0.25),
    /* Volume turns up all the way through the zoom; the channel clicks over
       in steps of one numeral, four times. */
    volume: -120 + 240 * Math.min(1, p / 0.85),
    channel: -135 + (270 / 11) * Math.min(4, Math.floor(p * 5)),
  };
}

const svg = (tag, attrs, inner = '') =>
  `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')}>${inner}</${tag}>`;

function knobSvg(kind, ticks, numbered) {
  const c = 80;
  let dial = '';
  for (let i = 0; i < ticks; i++) {
    const a = ((-135 + (270 * i) / (ticks - 1)) * Math.PI) / 180;
    const sin = Math.sin(a);
    const cos = Math.cos(a);
    dial += svg('line', { x1: c + sin * 52, y1: c - cos * 52, x2: c + sin * 60, y2: c - cos * 60, stroke: 'var(--tv-print)', 'stroke-width': 2.4 });
    if (numbered) {
      dial += svg('text', { x: c + sin * 72, y: c - cos * 72 + 4, 'font-size': 10, fill: 'var(--tv-print)', 'text-anchor': 'middle', 'font-family': 'var(--font-mono)' }, i + 2);
    }
  }
  let flutes = '';
  for (let i = 0; i < 20; i++) {
    const a = (i * 18 * Math.PI) / 180;
    flutes += svg('line', { x1: c + Math.sin(a) * 34, y1: c - Math.cos(a) * 34, x2: c + Math.sin(a) * 40, y2: c - Math.cos(a) * 40, stroke: 'rgb(0 0 0 / 0.45)', 'stroke-width': 2 });
  }
  return svg('svg', { class: `tv-knob tv-knob--${kind}`, viewBox: '0 0 160 160', width: 160, height: 160 },
    svg('g', { class: 'tv-knob-dial' }, dial)
    + svg('circle', { cx: c, cy: c, r: 42, fill: 'var(--tv-brass)' })
    + svg('circle', { cx: c, cy: c, r: 38, fill: 'var(--tv-bakelite)', stroke: 'rgb(255 255 255 / 0.25)', 'stroke-width': 1.5 })
    + svg('g', { class: 'tv-knob-turn', transform: `rotate(0 ${c} ${c})` },
      flutes + svg('line', { x1: c, y1: c - 8, x2: c, y2: c - 32, stroke: 'var(--tv-brass)', 'stroke-width': 5, 'stroke-linecap': 'round' })));
}

function artHtml() {
  return `<img class="tv-room" src="/img/tv-room.webp" alt="" decoding="async">
    <svg class="tv-hands" viewBox="-120 -120 240 240" style="left:${CLOCK.x - 120}px;top:${CLOCK.y - 120}px">
      <g class="tv-hand-shadow" transform="translate(2 2)"><line class="tv-hour" x1="0" y1="6" x2="0" y2="-${CLOCK.hourLen}"/><line class="tv-minute" x1="0" y1="8" x2="0" y2="-${CLOCK.minuteLen}"/></g>
      <line class="tv-hand tv-hour" x1="0" y1="6" x2="0" y2="-${CLOCK.hourLen}"/><line class="tv-hand tv-minute" x1="0" y1="8" x2="0" y2="-${CLOCK.minuteLen}"/><circle r="5" class="tv-pivot"/>
    </svg>
    <div class="tv-veil"></div>
    <div class="tv-wallshadow"></div>
    <div class="tv-contact" style="left:96px"></div><div class="tv-contact" style="left:640px"></div>
    <svg class="tv-antenna" viewBox="0 0 260 160"><g stroke="#cfcfcf" stroke-width="5" stroke-linecap="round" fill="none"><path d="M130 158 L24 14"/><path d="M130 158 L236 30"/></g><circle cx="130" cy="158" r="22" fill="#2a1a0e"/><circle cx="24" cy="14" r="6" fill="#cfcfcf"/><circle cx="236" cy="30" r="6" fill="#cfcfcf"/></svg>
    <div class="tv-leg" style="left:110px;transform:rotate(7deg)"></div><div class="tv-leg" style="left:650px;transform:rotate(-7deg)"></div>
    <div class="tv-body"></div><div class="tv-bezel"></div><div class="tv-screen-ground"></div>
    <div class="tv-panel"></div>
    ${knobSvg('channel', 12, true)}${knobSvg('volume', 9, false)}
    <div class="tv-label tv-label--channel">CANAL</div><div class="tv-label tv-label--volume">VOL</div>
    <div class="tv-plate">SM·60</div>
    <div class="tv-grille">${'<i></i>'.repeat(7)}</div>`;
}

export class TvIntro {
  constructor(hero) {
    this.hero = hero;
    this.mq = matchMedia(TV_QUERY);
    this._onMq = () => (this.mq.matches ? this._build() : this._unbuild());
    this.mq.addEventListener('change', this._onMq);
    this._onScroll = () => this._queue();
    this._onResize = () => { this._measure(); this._paint(); this._measureSnow(); };
    this._raf = 0;
    if (this.mq.matches) this._build();
  }

  /* Building or removing the pin adds or takes away a screen and more above
     everything else. Landed on /#contact, or reloaded halfway down, the page
     has already scrolled; keep what was on screen where it was. */
  _keepPlace(change) {
    const jump = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    const ref = !jump && scrollY > 0 ? document.getElementById('about') : null;
    const before = ref?.getBoundingClientRect().top;
    /* A jump to an anchor is redone from scratch (it may still be in flight,
       smoothly); anything else is moved by what the pin added. */
    keepAnchor(change, this.hero);
    if (ref) window.scrollTo({ top: scrollY + ref.getBoundingClientRect().top - before, behavior: 'instant' });
  }

  _build() {
    if (this.pin) return;
    this._keepPlace(() => this._buildNow());
  }

  _buildNow() {
    const hero = this.hero;
    this.hint = hero.querySelector('.scroll-hint');
    this.placeholder = document.createComment('tv-intro');
    hero.before(this.placeholder);

    const pin = document.createElement('div');
    pin.className = 'tv-pin';
    const stage = document.createElement('div');
    stage.className = 'tv-stage';
    const art = document.createElement('div');
    art.className = 'tv-zoom tv-art';
    art.setAttribute('aria-hidden', 'true');
    art.innerHTML = artHtml();
    const glass = document.createElement('div');
    glass.className = 'tv-zoom tv-glass';
    glass.setAttribute('aria-hidden', 'true');
    glass.innerHTML = '<div class="tv-screen"><div class="tv-scan"></div><div class="tv-vignette"></div><div class="tv-glare"></div></div>';
    const ctl = document.createElement('div');
    ctl.className = 'tv-zoom tv-ctl';
    ctl.innerHTML = '<button type="button" class="tv-channel-btn" aria-label="Cambia canale"></button>'
      + '<button type="button" class="tv-lamp-btn" aria-label="Spegni la luce" aria-pressed="false"></button>';
    stage.append(art, hero, glass, ctl);
    pin.append(stage);
    if (this.hint) pin.append(this.hint);
    this.placeholder.after(pin);

    this.pin = pin;
    this.stage = stage;
    this.ctl = ctl;
    this.channelBtn = ctl.firstElementChild;
    this.lampBtn = ctl.lastElementChild;
    /* The lamp: click darkens the room, leaving the glow of the screen on the
       wall; click again and it is back. */
    this._onLamp = () => {
      const dark = this.stage.classList.toggle('is-dark');
      this.lampBtn.setAttribute('aria-pressed', String(dark));
      this.lampBtn.setAttribute('aria-label', dark ? 'Accendi la luce' : 'Spegni la luce');
    };
    this.lampBtn.addEventListener('click', this._onLamp);
    this.hands = art.querySelectorAll('.tv-hands .tv-hour, .tv-hands .tv-minute');
    this.ch = 2;
    this._chP = 0;
    this._onChannel = () => { this._setChannel(this.ch === 2 ? 3 : 2); };
    this.channelBtn.addEventListener('click', this._onChannel);
    this.volume = art.querySelector('.tv-knob--volume .tv-knob-turn');
    this.channel = art.querySelector('.tv-knob--channel .tv-knob-turn');
    addEventListener('scroll', this._onScroll, { passive: true });
    addEventListener('resize', this._onResize);
    /* A click on the "Scroll" plate goes straight to the clean hero: the
       zoom is done at p = 0.85 (tvFrame). A mouse shortcut for a decoration
       that is aria-hidden; the keyboard scrolls as it always did. */
    if (this.hint) {
      this._onHint = () => scrollTo({ top: this.top + this.run * 0.85 + 1, behavior: 'smooth' });
      this.hint.addEventListener('click', this._onHint);
    }
    this._measure();
    this._paint();
    this._measureSnow();

    /* The room arrives whole: the stage stays dark until the photograph is
       decoded, then the set fades in and the screen comes on (hero-grid.js
       starts its snow on `tv:ready`). It used to show the TV floating on the
       page ground while the room painted in strips behind it. */
    document.documentElement.classList.add('tv-on');
    stage.classList.add('is-loading');
    const room = art.querySelector('.tv-room');
    let done = false;
    const ready = () => {
      if (done || this.stage !== stage) return;
      done = true;
      stage.classList.replace('is-loading', 'is-arriving');
      this._arriveT = setTimeout(() => stage.classList.remove('is-arriving'), 700);
      hero.dataset.tvReady = '1';
      hero.dispatchEvent(new CustomEvent('tv:ready'));
    };
    (room && typeof room.decode === 'function' ? room.decode() : Promise.resolve()).then(ready, ready);
    this._readyT = setTimeout(ready, 4000);
  }

  _unbuild() {
    if (!this.pin) return;
    this._keepPlace(() => this._unbuildNow());
  }

  _unbuildNow() {
    removeEventListener('scroll', this._onScroll);
    removeEventListener('resize', this._onResize);
    cancelAnimationFrame(this._raf);
    this._raf = 0;
    this._clock(false);
    if (this.channelBtn) this.channelBtn.removeEventListener('click', this._onChannel);
    if (this.lampBtn) this.lampBtn.removeEventListener('click', this._onLamp);
    if (this.hint && this._onHint) this.hint.removeEventListener('click', this._onHint);
    for (const k of ['--snow-x', '--snow-y', '--snow-r']) this.hero.style.removeProperty(k);
    this.placeholder.replaceWith(this.hero);
    if (this.hint) this.hero.append(this.hint);
    this.pin.remove();
    this.pin = this.stage = null;
    clearTimeout(this._readyT);
    clearTimeout(this._arriveT);
    document.documentElement.classList.remove('tv-hide-nav', 'tv-on');
  }

  /* CH 2 is the name, CH 3 the colour bars. The hero shows it (hero-grid.js
     listens for the event); the knob takes one click of its own. Scrolling
     always goes back to CH 2, so the hero that fills the window is the name. */
  _setChannel(ch) {
    if (ch === this.ch) return;
    this.ch = ch;
    this._chP = clamp01((scrollY - this.top) / this.run);
    this.hero.dispatchEvent(new CustomEvent('tv:channel', { detail: ch }));
    this._paint();
  }

  /* Local time, once a minute on the minute, and only while the TV shows. */
  _setHands() {
    const now = new Date();
    const a = handAngles(now.getHours(), now.getMinutes());
    for (const el of this.hands) el.setAttribute('transform', `rotate(${el.classList.contains('tv-hour') ? a.hour : a.minute})`);
  }

  _clock(on) {
    if (!on) { clearTimeout(this._clockT); this._clockT = 0; return; }
    if (this._clockT) return;
    const tick = () => { this._setHands(); this._clockT = setTimeout(tick, msToNextMinute() + 20); };
    tick();
  }

  /* The screen in the hero's unscaled pixels, for the snow to fill it. Read
     after a paint, when the hero carries its scale; the two scale together,
     so once per size is enough. */
  _measureSnow() {
    const scr = this.stage.querySelector('.tv-screen').getBoundingClientRect();
    const hr = this.hero.getBoundingClientRect();
    const k = this.hero.offsetWidth / (hr.width || 1);
    this.hero.style.setProperty('--snow-x', `${Math.max(0, (scr.width - hr.width) / 2 * k)}px`);
    this.hero.style.setProperty('--snow-y', `${Math.max(0, (scr.height - hr.height) / 2 * k)}px`);
    this.hero.style.setProperty('--snow-r', `${(parseFloat(getComputedStyle(this.stage.querySelector('.tv-screen')).borderTopLeftRadius) || 0) * k}px`);
  }

  _measure() {
    this.top = this.pin.getBoundingClientRect().top + scrollY;
    this.run = Math.max(1, this.pin.offsetHeight - innerHeight);
    this.pin.style.setProperty('--tv-hint-y', `${tvFrame(0, innerWidth, innerHeight).hintY}px`);
  }

  _queue() {
    if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this._paint(); });
  }

  _paint() {
    if (!this.pin) return;
    const W = innerWidth;
    const H = innerHeight;
    const p = clamp01((scrollY - this.top) / this.run);
    if (this.ch !== 2 && Math.abs(p - this._chP) > 0.03) {
      this.ch = 2;
      this.hero.dispatchEvent(new CustomEvent('tv:channel', { detail: 2 }));
    }
    const f = tvFrame(p, W, H);
    const st = this.stage.style;
    st.setProperty('--tv-s', f.s);
    st.setProperty('--tv-tx', `${f.tx}px`);
    st.setProperty('--tv-ty', `${f.ty}px`);
    st.setProperty('--tv-o', f.tvOpacity);
    st.setProperty('--tv-scan', f.scan);
    /* The screen's centre is the window's centre moved by (tx, ty); the hero
       is scaled about its own centre, which is the window's. */
    st.setProperty('--tv-hx', `${f.tx}px`);
    st.setProperty('--tv-hy', `${f.ty}px`);
    st.setProperty('--tv-hs', f.hs);
    this.volume.setAttribute('transform', `rotate(${f.volume.toFixed(1)} 80 80)`);
    this.channel.setAttribute('transform', `rotate(${(f.channel + (this.ch - 2) * (270 / 11)).toFixed(1)} 80 80)`);
    /* Gone with the TV: not focusable once it cannot be seen. */
    const live = f.tvOpacity > 0;
    this.ctl.inert = !live;
    this._clock(live);
    this.ctl.style.visibility = live ? '' : 'hidden';
    document.documentElement.classList.toggle('tv-hide-nav', f.hideNav);
  }

  destroy() {
    this._unbuild();
    this.mq.removeEventListener('change', this._onMq);
  }
}
