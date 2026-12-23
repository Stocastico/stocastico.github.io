/* C4: the clapperboard strip, the viewer and previous/next on a project page. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { OPENINGS, ciakRows, roleFor, neighbours, projectViewerLines, projectNavLines, viewerSrc } from '../scripts/lib/project-chrome.mjs';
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

test('the opening decides the picture; it is decorative, and viewer: false has none', () => {
  const lines = (extra) => projectViewerLines(p(extra), []).join('\n');
  assert.match(lines({ opening: 'wide' }), /<figure class="project-viewer project-viewer--wide">\s*<img src="\/img\/projects\/x\.webp" alt=""/);
  assert.match(lines({ opening: 'wide', bgAlt: 'A "globe"' }), /alt="A &quot;globe&quot;"/, 'a picture the text does not repeat says what it shows');
  assert.match(lines({ opening: 'rail' }), /<dl class="project-ciak project-ciak--rail">/);
  assert.doesNotMatch(lines({ opening: 'slate' }), /<figure/);
  assert.match(lines({ opening: 'slate' }), /<dt>Year<\/dt><dd>2024</);
  assert.deepEqual(projectViewerLines(p({ viewer: false }), []), []);
  assert.match(lines({ opening: 'wide', kind: 'personal' }), /project-viewer--wide is-personal/);
  assert.throws(() => projectViewerLines(p({}), []), /opening/);
});

test('the project pages do not all open the same way', () => {
  const used = Map.groupBy(PROJECTS.filter((q) => q.opening), (q) => q.opening);
  assert.deepEqual([...used.keys()].sort(), [...OPENINGS].sort());
  for (const [k, ps] of used) assert.ok(ps.length <= 5, `${ps.length} pages open "${k}"`);
});

test('a sheet carries its real proportion', () => {
  const html = projectViewerLines(PROJECTS.find((q) => q.id === 'inevent'), []).join('');
  assert.match(html, /width="1153" height="682"/);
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

test('no project page shows the same picture twice', () => {
  const dir = new URL('../projects/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.html'))) {
    const srcs = [...fs.readFileSync(new URL(f, dir), 'utf8').matchAll(/<img[^>]*src="(?:\.\.)?(\/img\/projects\/[^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(srcs, [...new Set(srcs)], f);
  }
});
