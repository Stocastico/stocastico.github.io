/* Project the live hero onto the TV glass so the original heading stays in the document. */
import '../css/tv-intro.css';
import { keepAnchor } from './utils.js';
import { SCREEN, clamp01, homography, matrix3d, tvFrame } from './tv-frame.js';
import { PHOTO } from './tv-scene.js';

export const TV_QUERY = '(min-width: 768px) and (prefers-reduced-motion: no-preference) and (forced-colors: none)';

/* The glass's own box, which the frame's homography lays on the photograph.
   Its width is fixed so that the scanlines and the vignette have a scale. */
const GLASS_W = 640;
const GLASS_H = Math.round((GLASS_W * SCREEN.h) / SCREEN.w);
const BOX = [[0, 0], [GLASS_W, 0], [GLASS_W, GLASS_H], [0, GLASS_H]];
const RADIUS = (PHOTO.radius * GLASS_W) / SCREEN.w;

const box = `width:${GLASS_W}px;height:${GLASS_H}px;border-radius:${RADIUS.toFixed(0)}px`;
const size = `width:${PHOTO.w}px;height:${PHOTO.h}px`;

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
    this._keepEntry();
  }

  /* Back, or a reload, to a homepage the browser did not keep in memory: it
     restores the scroll before the pin is there, or goes to the #anchor again.
     So each history entry remembers the section on screen and where it was. */
  _keepEntry() {
    const parts = () => [this.pin, ...document.querySelectorAll('main > section')].filter(Boolean);
    const saved = history.state?.place;
    const again = performance.getEntriesByType('navigation')[0]?.type !== 'navigate'; // Back, Forward, a reload
    if (this.pin && again && saved?.w === innerWidth) {
      const put = () => {
        const el = parts()[saved.i];
        if (el) scrollTo({ top: scrollY + el.getBoundingClientRect().top - saved.top, behavior: 'instant' });
      };
      let moved = false;
      const gestures = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
      const stop = () => { moved = true; };
      for (const g of gestures) addEventListener(g, stop, { passive: true, once: true });
      put();
      const settle = () => requestAnimationFrame(() => {
        if (!moved) put();
        for (const g of gestures) removeEventListener(g, stop);
      });
      if (document.readyState === 'complete') settle();
      else addEventListener('load', settle, { once: true });
    }
    this._onPlace = () => {
      clearTimeout(this._placeT);
      this._placeT = setTimeout(() => {
        if (!this.pin) return;
        const all = parts();
        const i = all.findIndex((el) => el.getBoundingClientRect().bottom > 100);
        if (i < 0) return;
        history.replaceState({ ...history.state, place: { i, top: all[i].getBoundingClientRect().top, w: innerWidth } }, '');
      }, 150);
    };
    addEventListener('scroll', this._onPlace, { passive: true });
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
    if (this.pin || this.failed) return;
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
    art.style.cssText = size;
    const { room: whole, detail } = PHOTO;
    art.innerHTML = `<img class="tv-room" src="${whole.src}" alt="" decoding="async" style="${size}">`
      + `<img class="tv-detail" alt="" decoding="async" style="left:${detail.x}px;top:${detail.y}px;width:${detail.w}px;height:${detail.h}px">`
      + `<div class="tv-screen-ground" style="${box}"></div>`;
    const glass = document.createElement('div');
    glass.className = 'tv-zoom tv-glass';
    glass.setAttribute('aria-hidden', 'true');
    glass.style.cssText = size;
    glass.innerHTML = `<div class="tv-screen" style="${box}"><div class="tv-scan"></div><div class="tv-vignette"></div><div class="tv-glare"></div></div>`;
    stage.append(art, hero, glass);
    pin.append(stage);
    if (this.hint) {
      this.hint.remove();
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'scroll-hint';
      button.setAttribute('aria-label', 'Scroll — skip intro');
      button.innerHTML = this.hint.innerHTML;
      pin.append(button);
      this.hintButton = button;
    }
    this.placeholder.after(pin);

    this.pin = pin;
    this.stage = stage;
    this.layers = [art, glass];
    this.panes = [art.querySelector('.tv-screen-ground'), glass.querySelector('.tv-screen')];
    addEventListener('scroll', this._onScroll, { passive: true });
    addEventListener('resize', this._onResize);
    if (this.hintButton) {
      this._onHint = () => {
        hero.setAttribute('tabindex', '-1');
        hero.focus({ preventScroll: true });
        scrollTo({ top: this._heroTop(), behavior: 'smooth' });
      };
      this.hintButton.addEventListener('click', this._onHint);
    }
    this._measure();
    this._paint();
    this._measureSnow();

    /* Reveal the room only after a successful decode. Failure or timeout
       restores the untransformed hero and releases its snow hold. */
    document.documentElement.classList.add('tv-on');
    if (!this.land) stage.classList.add('is-loading');
    const room = art.querySelector('.tv-room');
    const detailImage = art.querySelector('.tv-detail');
    let done = false;
    const fail = () => {
      if (done || this.stage !== stage) return;
      done = true;
      this.failed = true;
      document.documentElement.classList.add('tv-fallback');
      this._unbuild();
    };
    const ready = () => {
      if (done || this.stage !== stage) return;
      if (!room.naturalWidth) { fail(); return; }
      done = true;
      clearTimeout(this._readyT);
      stage.classList.replace('is-loading', 'is-arriving');
      this._arriveT = setTimeout(() => stage.classList.remove('is-arriving'), 700);
      detailImage.addEventListener('error', () => detailImage.remove(), { once: true });
      detailImage.src = PHOTO.detail.src;
      this._releaseHero();
    };
    this._readyT = setTimeout(fail, 4000);
    if (room.decode) room.decode().then(ready, fail);
    else if (room.complete) ready();
    else {
      room.addEventListener('load', ready, { once: true });
      room.addEventListener('error', fail, { once: true });
    }
  }

  _releaseHero() {
    this.hero.dataset.tvReady = '1';
    this.hero.dispatchEvent(new CustomEvent('tv:ready'));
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
    if (this.hintButton && this._onHint) this.hintButton.removeEventListener('click', this._onHint);
    this.hintButton = null;
    for (const k of ['--snow-x', '--snow-y', '--snow-r', 'transform', 'clip-path']) this.hero.style.removeProperty(k);
    this.placeholder.replaceWith(this.hero);
    if (this.hint) this.hero.append(this.hint);
    this.pin.remove();
    this.pin = this.stage = null;
    clearTimeout(this._readyT);
    clearTimeout(this._arriveT);
    delete document.documentElement.dataset.homeTop;
    document.documentElement.classList.remove('tv-hide-nav', 'tv-on');
    this._releaseHero();
  }

  /* The part of the hero the glass shows, in the hero's own pixels, for the
     snow to fill exactly. It scales with the hero, so once per size is enough. */
  _measureSnow() {
    const f = tvFrame(0, this.stage.clientWidth, this.stage.clientHeight);
    this.hero.style.setProperty('--snow-x', `${(f.region.w - this.stage.clientWidth) / 2}px`);
    this.hero.style.setProperty('--snow-y', `${(f.region.h - this.stage.clientHeight) / 2}px`);
    this.hero.style.setProperty('--snow-r', `${f.radius}px`);
  }

  _measure() {
    this.top = this.pin.getBoundingClientRect().top + scrollY;
    this.width = this.stage.clientWidth;
    this.height = this.stage.clientHeight;
    this.lastProgress = null;
    const hold = (parseFloat(getComputedStyle(this.pin).getPropertyValue('--tv-hold')) || 0) / 100 * innerHeight;
    this.run = Math.max(1, this.pin.offsetHeight - innerHeight - hold);
    document.documentElement.dataset.homeTop = this._heroTop();
  }

  _queue() {
    if (this.lastProgress === 0.85 && scrollY >= this._heroTop()) return;
    if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this._paint(); });
  }

  _paint() {
    if (!this.pin) return;
    const p = Math.min(0.85, clamp01((scrollY - this.top) / this.run));
    if (p === this.lastProgress) return;
    this.lastProgress = p;
    if (this.hintButton && !CSS.supports('animation-timeline: scroll()')) {
      const fade = clamp01((scrollY - this.top) / 80);
      this.hintButton.style.opacity = String(1 - fade);
      this.hintButton.style.visibility = fade === 1 ? 'hidden' : '';
    }
    if (p === 0.85) {
      this.stage.style.setProperty('--tv-o', 0);
      this.stage.style.setProperty('--tv-scan', 0);
      this.hero.style.transform = 'none';
      this.hero.style.clipPath = 'none';
      document.documentElement.classList.remove('tv-hide-nav');
      return;
    }
    const f = tvFrame(p, this.width, this.height);
    this.stage.style.setProperty('--tv-o', f.tvOpacity);
    this.stage.style.setProperty('--tv-scan', f.scan);
    for (const el of this.layers) el.style.transform = `translate(${f.x}px, ${f.y}px) scale(${f.s})`;
    const glass = matrix3d(homography(BOX, f.quad));
    for (const el of this.panes) el.style.transform = glass;
    this.hero.style.transform = matrix3d(f.hero);
    this.hero.style.clipPath = `inset(${f.clip.y}px ${f.clip.x}px round ${f.radius}px)`;

    document.documentElement.classList.toggle('tv-hide-nav', f.hideNav && !this.seen);
  }

  destroy() {
    removeEventListener('scroll', this._onPlace);
    clearTimeout(this._placeT);
    this._unbuild();
    document.removeEventListener('click', this._onHome);
    this.mq.removeEventListener('change', this._onMq);
  }
}
