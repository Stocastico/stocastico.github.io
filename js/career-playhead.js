/* The red playhead over the pinned career timeline (C1). A thin line
   fixed in the window, halfway across the screen, from the ruler to the last
   lane, with the year on top. The year is read off the ruler where the line actually is —
   its x in the ruler's own scale — not counted by a timer, so whatever the
   scrub has put under the line is what the chip says. The clips under it are
   marked. Desktop with motion only (js/main.js gates it); the CSS rides with
   this chunk. */
import '../css/career-playhead.css';

/* Pure: the calendar year at fraction f (0..1) of a ruler that starts at
   `start` and runs `span` years. */
export function yearAt(f, start, span) {
  return start + Math.min(span - 1, Math.max(0, Math.floor(f * span)));
}

export function initCareerPlayhead(pin) {
  const stage = pin.querySelector('.edit-stage');
  const edit = pin.querySelector('.edit');
  const ruler = pin.querySelector('.edit-ruler');
  const lastTrack = [...pin.querySelectorAll('.edit-track')].at(-1);
  if (!stage || !edit || !ruler || !lastTrack) return () => {};
  const start = parseInt(ruler.querySelector('span')?.textContent, 10);
  const span = parseFloat(getComputedStyle(edit).getPropertyValue('--years'));
  if (!start || !span) return () => {};

  const head = document.createElement('div');
  head.className = 'edit-playhead';
  head.setAttribute('aria-hidden', 'true');
  head.innerHTML = '<span class="edit-playhead-year"></span>';
  const chip = head.firstChild;
  stage.append(head);
  const clips = [...pin.querySelectorAll('.edit-clip')];

  let raf = 0;
  let visible = true;
  let lastYear = null;
  let marked = [];

  const update = () => {
    raf = 0;
    const vh = innerHeight;
    const r = pin.getBoundingClientRect();
    /* Live only while the stage is stuck: not in the whole-edit layout (a
       window narrowed since load), nor when keyboard focus has dropped the
       scrub. */
    const live = r.top <= 1 && r.bottom >= vh - 1 && getComputedStyle(stage).position === 'sticky'
      && !pin.matches(':has(:focus-visible)');
    head.classList.toggle('is-live', live);
    /* The back-to-top button would sit on the last lane. */
    document.documentElement.classList.toggle('edit-live', live);
    if (!live) {
      for (const c of marked) c.classList.remove('is-under-head');
      marked = []; lastYear = null;
      return;
    }
    const x = innerWidth / 2;
    const sr = stage.getBoundingClientRect();
    head.style.setProperty('--head-x', `${x - sr.left}px`);
    const rr = ruler.getBoundingClientRect();
    /* From the ruler, clear of the title above it, to the foot of the lanes. */
    head.style.top = `${rr.top - sr.top}px`;
    head.style.height = `${lastTrack.getBoundingClientRect().bottom - rr.top}px`;
    const year = yearAt((x - rr.left) / rr.width, start, span);
    if (year !== lastYear) { chip.textContent = year; lastYear = year; }
    const now = clips.filter((c) => { const b = c.getBoundingClientRect(); return b.left <= x && x < b.right; });
    for (const c of marked) if (!now.includes(c)) c.classList.remove('is-under-head');
    for (const c of now) c.classList.add('is-under-head');
    marked = now;
    head.dataset.year = year;
  };
  const queue = () => { if (!raf && visible) raf = requestAnimationFrame(update); };

  /* Only while the section is on screen. */
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) queue(); }, { rootMargin: '10% 0px' });
  io.observe(pin);
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  pin.addEventListener('focusin', queue);
  pin.addEventListener('focusout', queue);
  queue();

  return () => {
    io.disconnect();
    removeEventListener('scroll', queue);
    removeEventListener('resize', queue);
    pin.removeEventListener('focusin', queue);
    pin.removeEventListener('focusout', queue);
    cancelAnimationFrame(raf);
    head.remove();
    document.documentElement.classList.remove('edit-live');
    for (const c of marked) c.classList.remove('is-under-head');
  };
}
