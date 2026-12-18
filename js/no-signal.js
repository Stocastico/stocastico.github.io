/* The 404's colour bars answer to the keyboard, the way a set does when you
   change channel: press 1–7 (or click a bar) and the seven columns tear for
   ~300 ms — each jumps up or down by a random amount, wrapping round — then
   settle, and the slate reads "CH n" for a moment before going back to 404.
   Decorative: the bars are aria-hidden, nothing here is announced, nothing
   depends on it. Under reduced motion the columns do not move; only the slate
   changes. Lazy: main.js imports it only where `.error-bars` exists. */

export const FRAMES = 5;
export const FRAME_MS = 60;
export const SLATE_MS = 1600;

/* One frame of the tear: a vertical offset in % of the bars' height for each
   column, 0 for columns left alone. Pure, random source injected, so the
   invariants (in range, never all still) are testable. */
export function tearOffsets(columns, rand = Math.random) {
  const out = Array.from({ length: columns }, () => 0);
  const hit = 2 + Math.floor(rand() * (columns - 2)); // 2..columns-1 columns move
  let moved = 0;
  while (moved < hit) {
    const i = Math.floor(rand() * columns);
    if (out[i] !== 0) continue;
    const mag = 15 + Math.floor(rand() * 70); // 15..84 %
    out[i] = rand() < 0.5 ? -mag : mag;
    moved++;
  }
  return out;
}

export function initNoSignal(bars, { reduced = false, rand = Math.random } = {}) {
  const cols = [...bars.querySelectorAll('.error-col')];
  const slate = bars.querySelector('.error-code');
  if (!cols.length || !slate) return () => {};
  const home = slate.textContent;
  let timers = [];

  const clear = () => { timers.forEach(clearTimeout); timers = []; };
  const rest = () => cols.forEach((c) => { c.style.translate = ''; });

  function change(n) {
    clear();
    slate.textContent = `CH ${String(n).padStart(2, '0')}`;
    if (!reduced) {
      for (let f = 0; f < FRAMES; f++) {
        timers.push(setTimeout(() => {
          tearOffsets(cols.length, rand).forEach((y, i) => { cols[i].style.translate = `0 ${y}%`; });
        }, f * FRAME_MS));
      }
      timers.push(setTimeout(rest, FRAMES * FRAME_MS));
    }
    timers.push(setTimeout(() => { slate.textContent = home; }, SLATE_MS));
  }

  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[1-7]$/.test(e.key)) change(Number(e.key));
  };
  const onClick = (e) => {
    const i = cols.indexOf(e.target.closest('.error-col'));
    if (i >= 0) change(i + 1);
  };
  document.addEventListener('keydown', onKey);
  bars.addEventListener('click', onClick);
  return () => {
    clear(); rest(); slate.textContent = home;
    document.removeEventListener('keydown', onKey);
    bars.removeEventListener('click', onClick);
  };
}
