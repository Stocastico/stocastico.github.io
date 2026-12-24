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
import { clamp01, tvFrame } from './tv-frame.js';

export const TV_QUERY = '(min-width: 768px) and (prefers-reduced-motion: no-preference) and (forced-colors: none)';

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
    <div class="tv-wallshadow"></div>
    <div class="tv-contact" style="left:96px"></div><div class="tv-contact" style="left:640px"></div>
    <svg class="tv-antenna" viewBox="0 0 260 160"><g stroke="#cfcfcf" stroke-width="5" stroke-linecap="round" fill="none"><path d="M130 158 L24 14"/><path d="M130 158 L236 30"/></g><circle cx="130" cy="158" r="22" fill="#2a1a0e"/><circle cx="24" cy="14" r="6" fill="#cfcfcf"/><circle cx="236" cy="30" r="6" fill="#cfcfcf"/></svg>
    <div class="tv-leg" style="left:110px;transform:rotate(7deg)"></div><div class="tv-leg" style="left:650px;transform:rotate(-7deg)"></div>
    <div class="tv-body"></div><div class="tv-bezel"></div><div class="tv-screen-ground"></div>
    <div class="tv-panel"></div>
    ${knobSvg('channel', 12, true)}${knobSvg('volume', 9, false)}
    <div class="tv-label tv-label--channel">CHANNEL</div><div class="tv-label tv-label--volume">VOLUME</div>
    <div class="tv-plate">SM·60</div>
    <div class="tv-grille">${'<i></i>'.repeat(7)}</div>`;
}

export class TvIntro {
  constructor(hero) {
    this.hero = hero;
    this.seen = hero.dataset.intro === 'seen';
    this.mq = matchMedia(TV_QUERY);
    this._onMq = () => (this.mq.matches ? this._build() : this._unbuild());
    this.mq.addEventListener('change', this._onMq);
    this._onScroll = () => this._queue();
    this._onResize = () => { this._measure(); this._paint(); this._measureSnow(); };
    this._raf = 0;
    /* Home, from the homepage itself: to the hero, not up to the TV. The hero
       is inside a sticky stage, so the browser's own jump to it stops anywhere. */
    this._onHome = (e) => {
      const a = e.target.closest?.('a[href$="#hero"]');
      if (!a || !this.pin || a.pathname !== location.pathname || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      scrollTo({ top: this._heroTop(), behavior: 'smooth' });
    };
    document.addEventListener('click', this._onHome);
    /* Back in the same visit through a link (js/main.js): start on the hero,
       with the room above for whoever scrolls up to it. */
    this.land = document.documentElement.classList.contains('intro-land') && scrollY === 0;
    if (this.mq.matches) this._build();
    if (this.land && this.pin) scrollTo({ top: this._heroTop(), behavior: 'instant' });
    this.land = false;
  }

  /* Where the zoom is done (tvFrame, p = 0.85) and the hero fills the window. */
  _heroTop() { return Math.ceil(this.top + this.run * 0.85 + 1); }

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
    stage.append(art, hero, glass);
    pin.append(stage);
    if (this.hint) pin.append(this.hint);
    this.placeholder.after(pin);

    this.pin = pin;
    this.stage = stage;
    this.hands = art.querySelectorAll('.tv-hands .tv-hour, .tv-hands .tv-minute');
    this.volume = art.querySelector('.tv-knob--volume .tv-knob-turn');
    this.channel = art.querySelector('.tv-knob--channel .tv-knob-turn');
    addEventListener('scroll', this._onScroll, { passive: true });
    addEventListener('resize', this._onResize);
    /* A click on the "Scroll" plate goes straight to the clean hero. A mouse shortcut for a decoration
       that is aria-hidden; the keyboard scrolls as it always did. */
    if (this.hint) {
      this._onHint = () => scrollTo({ top: this._heroTop(), behavior: 'smooth' });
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
    if (!this.land) stage.classList.add('is-loading');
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
    if (this.hint && this._onHint) this.hint.removeEventListener('click', this._onHint);
    for (const k of ['--snow-x', '--snow-y', '--snow-r']) this.hero.style.removeProperty(k);
    this.placeholder.replaceWith(this.hero);
    if (this.hint) this.hero.append(this.hint);
    this.pin.remove();
    this.pin = this.stage = null;
    clearTimeout(this._readyT);
    clearTimeout(this._arriveT);
    delete document.documentElement.dataset.homeTop;
    document.documentElement.classList.remove('tv-hide-nav', 'tv-on');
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
    const hold = (parseFloat(getComputedStyle(this.pin).getPropertyValue('--tv-hold')) || 0) / 100 * innerHeight;
    this.run = Math.max(1, this.pin.offsetHeight - innerHeight - hold);
    document.documentElement.dataset.homeTop = this._heroTop();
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
    this.channel.setAttribute('transform', `rotate(${f.channel.toFixed(1)} 80 80)`);
    this._clock(f.tvOpacity > 0);
    /* Back on the homepage in the same visit, the navbar stays: the room is
       no longer a surprise, and the visitor is going somewhere. */
    document.documentElement.classList.toggle('tv-hide-nav', f.hideNav && !this.seen);
  }

  destroy() {
    this._unbuild();
    document.removeEventListener('click', this._onHome);
    this.mq.removeEventListener('change', this._onMq);
  }
}
