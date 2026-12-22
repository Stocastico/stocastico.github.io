/* The parts of a project detail page that come from data, not from prose (C4):
   the clapperboard strip, the 16:9 viewer and the previous/next navigation.
   Baked into projects/<id>.html between generated:project-* markers by
   scripts/generate-cards.mjs, so the data/projects.js entry is the one place
   they are edited and the drift guard in test/generate-cards.test.mjs covers
   them. The article text stays free: a page standardises only metadata, the
   viewer and the way out. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { carouselItems, thumbUrl } from '../../js/render-cards.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { imageSize } = createRequire(import.meta.url)('../new-project.js');

const DIAGRAMS = new Set(fs.readdirSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'drafts', 'diagrams'))
  .map((f) => path.basename(f, path.extname(f))));

const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* Where a card-sized crop would be anchored; the viewer shows the same part. */
const POSITION = { left: 'left center', right: 'right center', top: 'center top', bottom: 'center bottom' };

/* A project's own role, read from the CV rather than typed twice: the career
   entry whose "Related work" links to its page. Absent for a project no role
   links to (the personal ones). */
export function roleFor(project, career) {
  const url = '/' + String(project.url || '').replace(/^\//, '');
  const hit = (career || []).find((c) => (c.links || []).some((l) => l.url === url));
  return hit ? `${hit.role}, ${hit.company}` : null;
}

/* Rows of the strip in the order a slate prints them. Empty ones are left
   out: MNIST and the dataviz have no client, and an empty cell would say so. */
export function ciakRows(project, career) {
  const rows = [
    ['Client', project.client],
    ['Role', project.role || roleFor(project, career)],
    ['Team', project.team],
    ['Year', project.year],
    ['Stack', project.stack],
    ['Result', project.outcome],
  ];
  return rows.filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '');
}

export function viewerSrc(project) {
  /* The two diagram pages keep their stencil artwork for the card frame; the
     viewer shows that fitted, coloured frame rather than a raw stencil. */
  const bg = String(project.bg || '');
  /* A raster that is really a diagram (cleAR's) is wallpaper in its old
     palette: the fitted card frame is the honest picture. */
  const isDiagram = DIAGRAMS.has(path.basename(bg, path.extname(bg)));
  return bg.endsWith('.svg') || !bg || isDiagram ? thumbUrl(project) : '/' + bg;
}

/* How a project page opens. The pages used to open on one 760px frame each,
   thirteen times; the picture decides now, because the pictures differ:
     wide   a photograph with the pixels for it, edge to edge
     rail   a smaller one in the column, the slate beside the text (desktop)
     sheet  a drawing, whole, on its own paper: cropped to 16:9 it lost half
     slate  no picture: the page's own diagram follows, and is sharper than
            any copy of it
   MNIST opens on the lab (`viewer: false`). */
export const OPENINGS = ['wide', 'rail', 'sheet', 'slate'];

export function projectViewerLines(project, career) {
  if (project.viewer === false) return [];
  if (!OPENINGS.includes(project.opening)) {
    throw new Error(`${project.id}: "opening" must be one of ${OPENINGS.join(', ')} (data/projects.js)`);
  }
  const rows = ciakRows(project, career);
  const crop = project.opening === 'sheet' ? null : POSITION[project.thumbCrop];
  const style = crop ? ` style="object-position: ${crop}"` : '';
  const slate = [
    `<dl class="project-ciak project-ciak--${project.opening}">`,
    ...rows.map(([k, v]) => `  <div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`),
    '</dl>',
  ];
  if (project.opening === 'slate') return slate;
  const src = project.opening === 'sheet' ? '/' + project.bg : viewerSrc(project);
  /* A sheet keeps its own proportion, so the page has to be told what it is
     before the file arrives or the text under it jumps. */
  const { width, height } = (project.opening === 'sheet' && imageSize(path.join(ROOT, project.bg))) || { width: 1600, height: 900 };
  return [
    ...slate,
    `<figure class="project-viewer project-viewer--${project.opening}${project.kind === 'personal' ? ' is-personal' : ''}">`,
    `  <img src="${esc(src)}" alt="" width="${width}" height="${height}" decoding="async"${style}>`,
    '</figure>',
  ];
}

/* Previous and next in the carousel's own order (newest first, looping). */
export function neighbours(project, all) {
  const items = carouselItems(all);
  const i = items.findIndex((it) => it.id === project.id);
  if (i === -1 || items.length < 2) return null;
  return { prev: items[(i - 1 + items.length) % items.length], next: items[(i + 1) % items.length] };
}

export function projectNavLines(project, all) {
  const n = neighbours(project, all);
  if (!n) return [];
  const link = (it, dir, label) => [
    `  <a class="project-nav__link project-nav__link--${dir}" href="${esc(it.url)}" rel="${dir}">`,
    `    <img src="${esc(it.img)}" alt="" width="160" height="90" loading="lazy" decoding="async">`,
    `    <span class="project-nav__text"><span class="project-nav__dir">${label}</span><span class="project-nav__title">${esc(it.title)}</span></span>`,
    '  </a>',
  ];
  return [
    '<nav class="project-nav" aria-label="More projects">',
    ...link(n.prev, 'prev', '&larr; Previous'),
    ...link(n.next, 'next', 'Next &rarr;'),
    '</nav>',
  ];
}
