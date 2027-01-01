/* The travel chart's tooltips (#193 review).

   Every mark on the chart carries its name in data-tip. It used to be a
   native SVG <title>, which the browser shows only after a second's
   stillness — so hovering a port showed the help cursor and nothing else,
   which read as "a question mark instead of the place". This shows the name
   the moment the pointer is on a mark, beside it, and hides it on leave.

   The chart is role="img" with a full <desc>, so a screen reader already
   gets the route, the counts and the tours; the tooltip is for the pointer.
   destroy() removes every listener. */
export function initSeaChartTips(svg) {
  const frame = svg.parentElement;
  const tip = document.createElement('div');
  tip.className = 'sea-chart-tip';
  tip.setAttribute('aria-hidden', 'true');
  tip.hidden = true;
  frame.appendChild(tip);

  let current = null;
  const place = (e) => {
    const box = frame.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    const [w, h] = [tip.offsetWidth, tip.offsetHeight];
    /* Beside the pointer, towards the middle of the chart; above it (or below,
       at the top) when there is no room beside, as on a phone. */
    const beside = x > box.width / 2 ? x - 14 - w : x + 14;
    const fits = beside >= 4 && beside + w <= box.width - 4;
    const left = fits ? beside : Math.max(4, Math.min(x - w / 2, box.width - w - 4));
    const top = fits ? y - h / 2 : y - h - 18 < 0 ? y + 18 : y - h - 18;
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  };
  const over = (e) => {
    const mark = e.target.closest('[data-tip]');
    if (!mark || !svg.contains(mark)) return;
    current = mark;
    tip.textContent = mark.getAttribute('data-tip');
    tip.hidden = false;
    place(e);
  };
  const move = (e) => { if (current) place(e); };
  const hide = () => { current = null; tip.hidden = true; };
  const out = (e) => {
    /* A finger leaves as soon as it has tapped: its name stays until the next tap. */
    if (!current || e.pointerType === 'touch') return;
    const to = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest('[data-tip]') : null;
    if (to === current) return;
    hide();
  };
  const elsewhere = (e) => { if (current && !e.target.closest?.('[data-tip]')) hide(); };

  document.addEventListener('pointerdown', elsewhere);
  svg.addEventListener('pointerover', over);
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerout', out);
  return {
    destroy() {
      document.removeEventListener('pointerdown', elsewhere);
      svg.removeEventListener('pointerover', over);
      svg.removeEventListener('pointermove', move);
      svg.removeEventListener('pointerout', out);
      tip.remove();
    },
  };
}
