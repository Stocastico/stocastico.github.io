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
import { handAngles, msToNextMinute } from './tv-clock.js';
import { clamp01, tvFrame } from './tv-frame.js';
import { CLOCK, FEET, ROOM, ROOM_PHOTO, SCREEN, SET, TV_PHOTO } from './tv-scene.js';

export const TV_QUERY = '(min-width: 768px) and (prefers-reduced-motion: no-preference) and (forced-colors: none)';

const px = (o) => Object.entries(o).map(([k, v]) => `${k}:${v.toFixed(1)}px`).join(';');

/* The set is its photograph; each knob is the same photograph again, clipped
   to the knob's disc, so that it can turn. */
function setSvg() {
  const { src, w, h, knobs } = TV_PHOTO;
  const photo = `<image href="${src}" width="${w}" height="${h}"/>`;
  const turning = Object.entries(knobs).map(([name, k]) =>
    `<clipPath id="tv-clip-${name}"><circle cx="${k.x}" cy="${k.y}" r="${k.r}"/></clipPath>`
    + `<g class="tv-knob tv-knob--${name}" clip-path="url(#tv-clip-${name})"><g class="tv-knob-turn" transform="rotate(0 ${k.x} ${k.y})">${photo}</g></g>`).join('');
  return `<svg class="tv-set" viewBox="0 0 ${w} ${h}" style="${px({ left: SET.left, top: SET.top, width: SET.w, height: SET.h })}">${photo}${turning}</svg>`;
}

function artHtml() {
  const foot = (x) => `<div class="tv-contact" style="${px({ left: x - 45, top: FEET.y - 8 })}"></div>`;
  return `<img class="tv-room" src="${ROOM_PHOTO.src}" alt="" decoding="async" style="${px({ left: ROOM.x, top: ROOM.y, width: ROOM.w, height: ROOM.h })}">
    <svg class="tv-hands" viewBox="-120 -120 240 240" style="${px({ left: CLOCK.x - 120, top: CLOCK.y - 120 })}">
      <g class="tv-hand-shadow" transform="translate(2 2)"><line class="tv-hour" x1="0" y1="6" x2="0" y2="-${CLOCK.hourLen}"/><line class="tv-minute" x1="0" y1="8" x2="0" y2="-${CLOCK.minuteLen}"/></g>
      <line class="tv-hand tv-hour" x1="0" y1="6" x2="0" y2="-${CLOCK.hourLen}"/><line class="tv-hand tv-minute" x1="0" y1="8" x2="0" y2="-${CLOCK.minuteLen}"/><circle r="5" class="tv-pivot"/>
    </svg>
    <div class="tv-wallshadow" style="${px({ left: SET.left + 30, top: SET.top + SET.h * 0.15, width: SET.w - 40, height: SET.h * 0.7 })}"></div>
    ${foot(FEET.left)}${foot(FEET.right)}
    ${setSvg()}
    <div class="tv-screen-ground" style="${screenBox()}"></div>`;
}

const screenBox = () => `${px({ left: SCREEN.x, top: SCREEN.y, width: SCREEN.w, height: SCREEN.h })};border-radius:${SCREEN.rx.toFixed(0)}px / ${SCREEN.ry.toFixed(0)}px`;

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
    glass.innerHTML = `<div class="tv-screen" style="${screenBox()}"><div class="tv-scan"></div><div class="tv-vignette"></div><div class="tv-glare"></div></div>`;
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

    /* The room arrives whole: the stage stays dark until both photographs
       are decoded, then the set fades in and the screen comes on (hero-grid.js
       starts its snow on `tv:ready`). It used to show the TV floating on the
       page ground while the room painted in strips behind it. */
    document.documentElement.classList.add('tv-on');
    if (!this.land) stage.classList.add('is-loading');
    const room = art.querySelector('.tv-room');
    const set = new Image();
    let done = false;
    const ready = () => {
      if (done || this.stage !== stage) return;
      done = true;
      stage.classList.replace('is-loading', 'is-arriving');
      this._arriveT = setTimeout(() => stage.classList.remove('is-arriving'), 700);
      hero.dataset.tvReady = '1';
      hero.dispatchEvent(new CustomEvent('tv:ready'));
    };
    set.src = TV_PHOTO.src;
    Promise.all([room, set].map((img) => img.decode?.())).then(ready, ready);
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
    /* The photograph is the knobs at rest: they turn from there. */
    const { volume, channel } = TV_PHOTO.knobs;
    this.volume.setAttribute('transform', `rotate(${(f.volume + 120).toFixed(1)} ${volume.x} ${volume.y})`);
    this.channel.setAttribute('transform', `rotate(${(f.channel + 135).toFixed(1)} ${channel.x} ${channel.y})`);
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
