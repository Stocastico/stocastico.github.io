/* C4: the clapperboard strip, the viewer and previous/next on a project page. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ciakRows, roleFor, neighbours, projectViewerLines, projectNavLines, viewerSrc } from '../scripts/lib/project-chrome.mjs';
import { carouselItems } from '../js/render-cards.js';
import { PROJECTS } from '../data/projects.js';
import { CV_CAREER } from '../data/cv.js';

const p = (extra) => ({ id: 'x', kind: 'work', title: 'X', year: '2024', url: 'projects/x.html', bg: 'img/projects/x.webp', ...extra });

test('ciakRows: only what is known, in slate order', () => {
  assert.deepEqual(ciakRows(p({}), []), [['Year', '2024']]);
  const rows = ciakRows(p({ client: 'C', role: 'R', team: 'T', stack: 'S', outcome: 'O' }), []).map((r) => r[0]);
  assert.deepEqual(rows, ['Client', 'Role', 'Team', 'Year', 'Stack', 'Result']);
});

test('roleFor: read from the CV entry whose related work links to the page', () => {
  const career = [{ role: 'Researcher', company: 'Lab', links: [{ label: 'x', url: '/projects/x.html' }] }];
  assert.equal(roleFor(p({}), career), 'Researcher, Lab');
  assert.equal(roleFor(p({ url: 'projects/y.html' }), career), null);
  assert.ok(roleFor(PROJECTS.find((q) => q.id === 'rag-document-qa'), CV_CAREER).includes('NTT DATA'));
});

test('the viewer is 16:9, decorative, shows the year and honours viewer: false', () => {
  const lines = projectViewerLines(p({}), []).join('\n');
  assert.match(lines, /<figure class="project-viewer">/);
  assert.match(lines, /<img src="\/img\/projects\/x\.webp" alt="" width="1600" height="900"/);
  assert.match(lines, /project-viewer__year">2024</);
  assert.deepEqual(projectViewerLines(p({ viewer: false }), []), []);
  assert.match(projectViewerLines(p({ kind: 'personal' }), []).join(''), /project-viewer is-personal/);
});

test('viewerSrc: a stencil SVG falls back to the card frame', () => {
  assert.equal(viewerSrc(p({ bg: 'img/projects/x.svg' })), '/img/thumbs/x.webp');
});

test('neighbours: the carousel order, looping at both ends', () => {
  const items = carouselItems(PROJECTS);
  const first = PROJECTS.find((q) => q.id === items[0].id);
  const last = PROJECTS.find((q) => q.id === items.at(-1).id);
  assert.equal(neighbours(first, PROJECTS).prev.id, items.at(-1).id);
  assert.equal(neighbours(first, PROJECTS).next.id, items[1].id);
  assert.equal(neighbours(last, PROJECTS).next.id, items[0].id);
});

test('every project page links its neighbours, with a thumbnail, and nothing else', () => {
  const lines = projectNavLines(PROJECTS.find((q) => q.id === 'gaussian-nerf'), PROJECTS).join('\n');
  assert.equal((lines.match(/<a /g) || []).length, 2);
  assert.match(lines, /rel="prev"/);
  assert.match(lines, /rel="next"/);
  assert.match(lines, /aria-label="More projects"/);
});
