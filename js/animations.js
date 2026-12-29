/* ═══════════════════════════════════════════════════════════
   ANIMATIONS — scroll-driven effects,
   skill bars, timeline entrance.

   Pure DOM / Canvas API — no Three.js dependency.
   ═══════════════════════════════════════════════════════════ */
import { prefersReducedMotion, rafThrottle } from './utils.js';

/* ═══════════════════════════════════════════════════════════
   SCROLL-TRIGGERED REVEAL
   ═══════════════════════════════════════════════════════════ */
/* Only nodes registered with the observer are hidden. The sweep covers
   deep links, restored positions and unusually tall sections. */
/* Set by initScrollReveal() so content injected *after* it ran can still be
   revealed — see revealNewContent() below. */
let _reveal = null;

export function initScrollReveal() {
  const targets = Array.from(document.querySelectorAll('[data-animate]'));
  if (!targets.length) return;

  const showNow = (el) => { el.classList.add('visible'); el.classList.remove('reveal-pending'); };

  /* `data-delay` is baked per index by generate-cards (i * 70), which is a
     pleasant stagger for the three cards on the homepage and a pathology on
     publications.html, where the 37th paper carries delay="2520". Scroll to
     the bottom there and the last rows are blank for two and a half seconds
     after they are already on screen — indistinguishable from content that
     failed to load. The stagger only ever needs to read as "these arrived
     together", so cap it. */
  const MAX_DELAY = 320;
  const delayOf = (el) => Math.min(parseInt(el.dataset.delay || '0', 10) || 0, MAX_DELAY);

  /* No observer support, or the visitor asked for less motion: the entrance
     is the expendable part, the content is not. Show everything at once. */
  if (typeof IntersectionObserver !== 'function' || prefersReducedMotion()) {
    targets.forEach(showNow);
    _reveal = null;   /* revealNewContent() will show new nodes outright */
    return;
  }

  const pending = new Set();
  const delayed = new Map();

  const reveal = (el, delay) => {
    if (!pending.delete(el)) return;
    observer.unobserve(el);
    if (delay > 0) delayed.set(el, setTimeout(() => { delayed.delete(el); showNow(el); }, delay));
    else showNow(el);
  };

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      reveal(entry.target, delayOf(entry.target));
    });
  }, { threshold: 0, rootMargin: '0px 0px -60px 0px' });

  const register = (el) => {
    try {
      observer.observe(el);
      pending.add(el);
      el.classList.add('reveal-pending');
    } catch (_) { showNow(el); }
  };
  targets.forEach(register);

  /* The safety net. Reveal anything whose top has reached the viewport
     bottom, regardless of what the observer did or did not report. Elements
     already above the viewport get no delay — they are scrolled past, so
     staggering them in would only be a flicker. */
  const sweep = () => {
    if (!pending.size) { detach(); return; }
    const h = (typeof window !== 'undefined' && window.innerHeight) || 0;
    for (const el of Array.from(pending)) {
      /* An element with no geometry to read cannot be judged; leave it to the
         observer rather than guessing it into view. */
      if (typeof el.getBoundingClientRect !== 'function') continue;
      const rect = el.getBoundingClientRect();
      if (rect.top >= h) continue;
      reveal(el, rect.bottom <= 0 ? 0 : delayOf(el));
    }
    if (!pending.size) detach();
  };

  const onSweep = rafThrottle(sweep);
  const attached = [];
  const listen = (target, type, fn, opts) => {
    if (!target || typeof target.addEventListener !== 'function') return;
    target.addEventListener(type, fn, opts);
    attached.push([target, type, fn, opts]);
  };
  const detach = () => {
    while (attached.length) {
      const [t, type, fn, opts] = attached.pop();
      t.removeEventListener(type, fn, opts);
    }
  };

  const win = typeof window !== 'undefined' ? window : null;
  listen(win, 'scroll', onSweep, { passive: true });
  listen(win, 'resize', onSweep, { passive: true });
  /* An in-page anchor jumps without scrolling, so no scroll event follows. */
  listen(win, 'hashchange', onSweep);
  /* Late-loading images and fonts reflow the page under already-observed
     elements; `load` is the last point at which geometry settles. */
  listen(win, 'load', onSweep);

  /* Listeners are removed once nothing is pending; if new content arrives
     later there is something to sweep for again. */
  const attachSweepListeners = () => {
    if (attached.length) return;
    listen(win, 'scroll', onSweep, { passive: true });
    listen(win, 'resize', onSweep, { passive: true });
    listen(win, 'hashchange', onSweep);
    listen(win, 'load', onSweep);
  };

  _reveal = (els) => {
    let added = false;
    for (const el of els) {
      if (el.classList && el.classList.contains('visible')) continue;
      register(el);
      added = true;
    }
    if (!added) return;
    attachSweepListeners();
    sweep();
  };

  sweep();

  return () => {
    observer.disconnect(); detach(); _reveal = null;
    for (const el of pending) showNow(el);
    for (const [el, timer] of delayed) { clearTimeout(timer); showNow(el); }
    pending.clear(); delayed.clear();
  };
}

/* Register content inserted after the initial sweep, or show it directly
   when no reveal controller is active. */
export function revealNewContent(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  const els = Array.from(root.querySelectorAll('[data-animate]'));
  if (!els.length) return;
  if (typeof _reveal !== 'function') {
    els.forEach((el) => el.classList && el.classList.add('visible'));
    return;
  }
  _reveal(els);
}
