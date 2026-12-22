/* The papers lane of the homepage timeline, as the opening of
   publications.html: the same waveform over the years that have papers, and
   under it the years themselves, each a jump to its papers. Build time only
   (scripts/generate-cards.mjs), like the lane it comes from. */
import { WAVE_W, halfPath, papersWave } from './career-edit.mjs';

const pct = (n) => +(n * 100).toFixed(3);

export function pubWaveLines(publications) {
  const count = new Map();
  for (const p of publications) count.set(Number(p.year), (count.get(Number(p.year)) || 0) + 1);
  const start = Math.min(...count.keys());
  const span = Math.max(...count.keys()) + 1 - start;
  const { peak, rms } = papersWave(publications, { start, span, now: start + span });
  const layer = (name, amps) => [
    `    <path class="edit-wave-${name}" id="pub-wave-${name}" d="${halfPath(amps)}"/>`,
    `    <use class="edit-wave-${name}" href="#pub-wave-${name}" transform="matrix(1 0 0 -1 0 100)"/>`,
  ];
  return [
    '<nav class="pub-wave" aria-label="Papers by year">',
    `  <svg viewBox="0 0 ${WAVE_W} 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">`,
    `    <path class="edit-wave-zero" d="M0 50H${WAVE_W}"/>`,
    ...layer('peak', peak),
    ...layer('rms', rms),
    '  </svg>',
    '  <ol>',
    ...[...count].sort(([a], [b]) => a - b).map(([y, n]) =>
      `    <li style="--clip-at: ${pct((y - start) / span)}; --clip-len: ${pct(1 / span)}"><a href="#papers-${y}" aria-label="${y}: ${n} ${n === 1 ? 'paper' : 'papers'}">${y}</a></li>`),
    '  </ol>',
    '</nav>',
  ];
}
