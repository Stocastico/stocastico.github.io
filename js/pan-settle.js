/* A pan always arrives. The homepage's sideways steps (css/styles.css "Pans")
   follow the scroll, so a wheel that stopped half-way left half of one screen
   and half of the next on show until the visitor scrolled again. When a scroll
   the visitor made ends inside a pan, this carries it on to the end it was
   heading for: one notch turns the page, and nothing ever turns it back.

   Only after wheel, touch or keys: an anchor jump and a reload already land
   where they mean to. Only where the stage is really pinned and panning, which
   the CSS decides (desktop, motion allowed, scroll timelines, focus not
   inside). `scrollend` is Baseline; without it pans rest where they stop. */

const PINS = '#career .slide-pin--title, .pan-pin--work, .pan-pin--contact';
const STAGE = ':scope > .slide-stage, :scope > .pan-stage';

/* Pure: where a scroll that stopped at y, last moving in `dir`, should go;
   null when it is not inside a pan. */
export function settleTarget(y, dir, pans) {
  const p = pans.find(({ start, end }) => y > start + 1 && y < end - 1);
  if (!p) return null;
  if (dir) return dir > 0 ? p.end : p.start;
  return y - p.start < p.end - y ? p.start : p.end;
}

export function initPanSettle() {
  const main = document.querySelector('main');
  const pins = [...document.querySelectorAll(PINS)];
  if (!main || !pins.length || !('onscrollend' in window)) return () => {};
  let byHand = false;
  let last = scrollY;
  let dir = 0;

  const pans = () => {
    const run = (parseFloat(getComputedStyle(main).getPropertyValue('--pan-run')) / 100) * innerHeight;
    if (!(run > 0)) return [];
    return pins
      .filter((pin) => getComputedStyle(pin.querySelector(STAGE)).animationName === 'pan-in')
      .map((pin) => { const start = pin.getBoundingClientRect().top + scrollY; return { start, end: start + run }; });
  };
  const onHand = () => { byHand = true; };
  const onScroll = () => { if (scrollY !== last) { dir = Math.sign(scrollY - last); last = scrollY; } };
  const onEnd = () => {
    if (!byHand) return;
    byHand = false;
    const to = settleTarget(scrollY, dir, pans());
    if (to !== null) window.scrollTo({ top: to, behavior: 'smooth' });
  };
  const opts = { passive: true };
  const hand = ['wheel', 'touchstart', 'keydown'];
  for (const t of hand) addEventListener(t, onHand, opts);
  addEventListener('scroll', onScroll, opts);
  addEventListener('scrollend', onEnd, opts);
  return () => {
    for (const t of hand) removeEventListener(t, onHand, opts);
    removeEventListener('scroll', onScroll, opts);
    removeEventListener('scrollend', onEnd, opts);
  };
}
