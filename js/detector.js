/* "Run detector" (D5) — an easter egg reached only from the ⌘K palette.
   Draws what an object detector would box on the screen the visitor is looking
   at: broad classes (navbar, heading, paragraph, link, button, person, map,
   clip, card, screen) and, while the TV room is on screen, tv / clock / lamp
   at the positions D3 laid them. No percentages: it does not pretend to be a
   model. Decoration only: aria-hidden, no pointer, removed by scroll, resize,
   Esc or the next run. Lazy chunk; nothing loads until the palette asks. */
import '../css/detector.css';

const CLASSES = [
  ['navbar', '#navbar'],
  ['heading', 'h1, h2, #hero canvas'],
  ['paragraph', 'main p, .post p'],
  ['link', 'main a:not(.btn):not(.project-card):not(.link-card)'],
  ['button', 'main button, main .btn'],
  ['person', '#about img, .about-photo img'],
  ['map', '.world-map-figure svg, .sea-chart, #globe-canvas'],
  ['clip', '.edit-clip'],
  ['card', '.project-card, .link-card'],
  ['screen', '.tv-screen'],
];
const MAX = 40;
const MIN_AREA = 600;
const SHOW_MS = 5000;
const SCAN_MS = 400;

let active = null;

export const objectsLabel = (n) => (n ? `detector decorativo · ${n} ${n === 1 ? 'oggetto' : 'oggetti'}` : 'nessun oggetto trovato');

/* Text hugs its words, not the width of its block. */
const hug = (el) => {
  if (el.tagName === 'CANVAS') return el.getBoundingClientRect();
  const g = document.createRange();
  g.selectNodeContents(el);
  const r = g.getBoundingClientRect();
  return r.width ? r : el.getBoundingClientRect();
};

const visibleRect = (el, text) => {
  const r = text ? hug(el) : el.getBoundingClientRect();
  const w = Math.min(r.right, innerWidth) - Math.max(r.left, 0);
  const h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
  if (w * h < MIN_AREA) return null;
  const cs = getComputedStyle(el);
  if (cs.visibility === 'hidden' || cs.display === 'none') return null;
  return { x: Math.max(r.left, 0), y: Math.max(r.top, 0), w, h };
};

/* The TV room: shown only while the set is on screen (D3's clock and lamp). */
function roomObjects() {
  const art = document.querySelector('.tv-art');
  if (!art || parseFloat(getComputedStyle(art).opacity) < 0.3) return [];
  const out = [];
  const hands = document.querySelector('.tv-hands');
  if (hands) {
    const r = hands.getBoundingClientRect();
    const rad = (r.width / 240) * 109;
    out.push(['clock', { x: r.left + r.width / 2 - rad, y: r.top + r.height / 2 - rad, w: rad * 2, h: rad * 2 }]);
  }
  const lamp = document.querySelector('.tv-lamp-btn');
  if (lamp) { const v = visibleRect(lamp); if (v) out.push(['lamp', v]); }
  const tv = document.querySelector('.tv-screen');
  if (tv) { const v = visibleRect(tv); if (v) out.push(['tv', v]); }
  return out.filter(([, b]) => b.x + b.w > 0 && b.y + b.h > 0 && b.x < innerWidth && b.y < innerHeight);
}

export function findObjects() {
  const found = [];
  for (const [name, sel] of CLASSES) {
    if (name === 'screen') continue; // the room names it "tv"
    for (const el of document.querySelectorAll(sel)) {
      if (el.closest('[aria-hidden="true"], dialog, .det-layer, .cmd-overlay') && !el.matches('#hero canvas')) continue;
      const b = visibleRect(el, name === 'heading' || name === 'paragraph');
      if (b) found.push([name, b]);
    }
  }
  return [...roomObjects(), ...found].slice(0, MAX);
}

export function stopDetector() {
  if (!active) return;
  const a = active;
  active = null;
  clearTimeout(a.t1); clearTimeout(a.t2); clearTimeout(a.t3);
  removeEventListener('scroll', a.stop, true);
  removeEventListener('resize', a.stop);
  removeEventListener('keydown', a.key, true);
  a.layer.remove();
}

export function runDetector() {
  stopDetector();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const layer = document.createElement('div');
  layer.className = 'det-layer';
  layer.setAttribute('aria-hidden', 'true');
  const stop = () => stopDetector();
  const key = (e) => { if (e.key === 'Escape') stopDetector(); };
  const a = active = { layer, stop, key };
  addEventListener('scroll', stop, { capture: true, passive: true, once: true });
  addEventListener('resize', stop, { once: true });
  addEventListener('keydown', key, true);
  document.body.appendChild(layer);
  if (!reduce) { const s = document.createElement('div'); s.className = 'det-scan'; layer.appendChild(s); }

  const reveal = () => {
    if (active !== a) return;
    const objs = findObjects();
    objs.forEach(([name, b], i) => {
      const box = document.createElement('div');
      box.className = 'det-box';
      box.dataset.c = name;
      if (b.y < 28) box.dataset.low = '';
      Object.assign(box.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
      if (!reduce) box.style.animationDelay = `${Math.round((i / Math.max(1, objs.length)) * 150)}ms`;
      const tag = document.createElement('span');
      tag.textContent = name;
      box.appendChild(tag);
      layer.appendChild(box);
    });
    const tag = document.createElement('div');
    tag.className = 'det-tag';
    tag.textContent = objectsLabel(objs.length);
    layer.appendChild(tag);
    a.t2 = setTimeout(() => { layer.classList.add('is-fading'); a.t3 = setTimeout(stopDetector, reduce ? 0 : 600); }, SHOW_MS);
  };
  if (reduce) reveal(); else a.t1 = setTimeout(reveal, SCAN_MS);
}
