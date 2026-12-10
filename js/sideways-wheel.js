/* Sideways wheel → vertical scroll, over the homepage screens that move
   sideways (the pinned timeline and the pans).

   They are driven by the vertical scroll, but what the visitor sees is a
   picture moving left, so a trackpad user swipes sideways — and on a Mac a
   two-finger sideways swipe the page does not take is "back a page". Over
   those screens a wheel event that is mostly horizontal is taken
   (preventDefault, which is also what keeps the browser's history swipe
   from starting) and turned into the vertical scroll it stands for:
   swiping left (deltaX > 0) moves forward, i.e. down.

   Only where a screen is actually pinned — its stage is `position: sticky`,
   which the CSS makes true only on a wide, tall-enough desktop with motion
   allowed and scroll timelines supported, and not while focus has pulled
   the timeline back to its static layout. The carousel takes sideways
   wheels itself, so it is left alone, and so is everything else on the
   page: the history swipe still works there. */

const PINS = '.edit-pin, .slide-pin, .pan-pin';
const STAGES = ':scope > .edit-stage, :scope > .slide-stage, :scope > .pan-stage';
const LINE = 16;

export function sidewaysScroll(e) {
  if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return 0; // pinch-zoom, or a vertical scroll
  const target = e.target instanceof Element ? e.target : null;
  if (!target || target.closest('#projects-carousel')) return 0;
  const pin = target.closest(PINS);
  const stage = pin?.querySelector(STAGES);
  if (!stage || getComputedStyle(stage).position !== 'sticky') return 0;
  const unit = e.deltaMode === 1 ? LINE : e.deltaMode === 2 ? innerHeight : 1;
  return e.deltaX * unit;
}

export function initSidewaysWheel(root = document) {
  const onWheel = (e) => {
    const dy = sidewaysScroll(e);
    if (!dy) return;
    e.preventDefault();
    window.scrollBy({ top: dy, behavior: 'instant' });
  };
  root.addEventListener('wheel', onWheel, { passive: false });
  return () => root.removeEventListener('wheel', onWheel, { passive: false });
}
