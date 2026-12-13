/* Regression tests for the static card/publication generator.

   The point of server-rendering these grids is that crawlers and no-JS
   visitors see real content, and that the committed HTML never drifts from
   data/projects.js + data/publications.js. These tests assert both. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createRequire } from 'node:module';

import { renderAll, TARGETS } from '../scripts/generate-cards.mjs';
import { PROJECT_KINDS, assertProjectKinds } from '../js/render-cards.js';
import { PROJECTS } from '../data/projects.js';
import { PUBLICATIONS } from '../data/publications.js';
import { CV_CAREER, CV_EDUCATION, CV_SKILLS } from '../data/cv.js';
import { UNESCO } from '../data/unesco.js';
import { LINKS } from '../data/links.js';
import { escapeHtml } from '../js/utils.js';
import { COUNTRIES } from '../data/countries.js';
import { careerStartYear } from '../js/render-page.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/* The one generated number on the site that moves without anyone editing
   anything: `Years Exp.` is (this year - 2008), so on 1 January the committed
   HTML goes a year stale on its own. Comparing bytes would red the build that
   morning over a figure that is still true, and this test gates the deploy.

   So the years figure is blanked on both sides before the byte comparison and
   checked separately below with a one-year tolerance. The tolerance is the
   whole design: an exact check fails every January, and a looser "never
   overstates" check would have happily passed the hand-typed "15+" this
   replaced, which was three years light. One year is the largest gap that can
   open without anyone touching the repository. */
const YEARS_STAT = /(<span class="stat-number" data-count=")\d+(">)\d+(<\/span><span class="stat-suffix">\+<\/span><span class="stat-label">Years Exp\.)/;
const blankYears = (html) => html.replace(YEARS_STAT, '$1N$2N$3');

test('generate-cards: committed HTML is in sync with the data (no drift)', () => {
  const rendered = renderAll();
  for (const rel of Object.keys(TARGETS)) {
    assert.equal(blankYears(rendered[rel]), blankYears(read(rel)),
      `${rel} is stale — run \`npm run generate-cards\` and commit the result`);
  }
});

test('generate-cards: the About stats match the data they are drawn from', () => {
  const html = read('index.html');
  const num = (label) => {
    const m = new RegExp(`data-count="(\\d+)"[^<]*>\\d+</span>(?:<span class="stat-suffix">[^<]*</span>)?<span class="stat-label">${label}`).exec(html);
    assert.ok(m, `index.html has no "${label}" stat — run \`npm run generate-cards\``);
    return Number(m[1]);
  };

  /* Exact: neither of these moves unless the data does. The homepage said
     "30+ Publications" against 37 for long enough that public/llms.txt carried
     both numbers at once — the generated line said 37, the line lifted from
     cv.html's hand-written description said 30+. */
  assert.equal(num('Publications'), PUBLICATIONS.length,
    'the Publications stat disagrees with data/publications.js');
  assert.equal(num('Countries'), COUNTRIES.lived.length,
    'the Countries stat disagrees with data/countries.js (lived-in countries)');

  const expected = new Date().getUTCFullYear() - careerStartYear(CV_CAREER);
  const committed = num('Years Exp\\.');
  assert.ok(committed <= expected && expected - committed <= 1,
    `the Years Exp. stat is ${committed} but the career starts in `
    + `${careerStartYear(CV_CAREER)}, so it should be ${expected} (a one-year lag is `
    + 'tolerated for the January rollover). Run `npm run generate-cards`.');
});

test('generate-cards: the homepage ships every project statically, as the carousel\'s no-JS fallback', () => {
  const html = read('index.html');
  for (const p of PROJECTS) {
    assert.ok(html.includes(`href="${p.url}"`), `index.html missing static project card: ${p.id}`);
  }
});

/* ── kind ─────────────────────────────────────────────────────────────────
   The invariant below is the kind that is invisible once it breaks: a
   forgotten kind renders a perfectly good-looking page with a project quietly
   unbadged (or wrongly badged). Nothing errors, nothing looks broken. */

test('every project declares a valid kind', () => {
  assert.doesNotThrow(() => assertProjectKinds(PROJECTS));
});

test('generate-cards: personal projects reach the homepage too, and only they are badged', () => {
  const personal = PROJECTS.filter((p) => p.kind === 'personal');
  assert.ok(personal.length >= 1, 'expected at least one personal project to guard against');
  const html = read('index.html');
  const start = html.indexOf('<!-- generated:project-cards -->');
  const end = html.indexOf('<!-- /generated:project-cards -->');
  assert.ok(start !== -1 && end > start, 'index.html: project-cards markers missing');
  const block = html.slice(start, end);
  for (const p of personal) {
    assert.ok(block.includes(`href="${p.url}"`), `index.html does not show personal project "${p.id}"`);
  }
  assert.equal((block.match(/class="project-card__kind"/g) || []).length, personal.length,
    'the homepage should badge exactly the personal projects');
});

test('generate-cards: projects.html badges the personal projects and only those', () => {
  const html = read('projects.html');
  const badges = (html.match(/class="project-card__kind"/g) || []).length;
  const personal = PROJECTS.filter((p) => p.kind === 'personal').length;
  assert.equal(badges, personal,
    'projects.html badge count should equal the number of personal projects');
});

/* Off-site entries. One project (the Donostia dataviz) links out of the Vite
   build to a page served from the same domain by another repo, in another
   language. Two things have to hold for that to be honest: the anchor declares
   the language it is sending you to, and every sitemap entry is a page the
   domain actually serves. Both are cheap to get wrong silently.

   The second rule used to read "this build never produces it", which barred
   the off-site page outright — and so left the strongest piece of the
   portfolio as the only page never declared to a search engine. The honest
   line is the domain, not the build: GitHub Pages serves a project repo at
   /<repo>/ under this same custom domain, so /donostia-dataviz/ is as real a
   page of this site as /cv.html. What the rule still has to catch is an entry
   backed by nothing at all — a typo, or a page since deleted — so the check
   below now runs the stronger direction: every <loc> must be either a file
   this build produces or an off-site page declared in data/projects.js.
   (Liveness of the sibling repo is not asserted here: no unit test in this
   repo reaches the network, and check-links.mjs covers the curated outbound
   links only.) */
test('generate-cards: an entry with `lang` renders hreflang on its card', () => {
  const tagged = PROJECTS.filter((p) => p.lang);
  assert.ok(tagged.length >= 1, 'expected at least one off-site entry to guard against');
  const html = read('projects.html');
  for (const p of tagged) {
    assert.match(html, new RegExp(`href="${p.url}" hreflang="${p.lang}"`),
      `projects.html card for "${p.id}" must carry hreflang="${p.lang}"`);
  }
});

test('sitemap: every entry is a page this domain serves', () => {
  const sitemap = read('public/sitemap.xml');
  const paths = [...sitemap.matchAll(/<loc>https?:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1]);
  assert.ok(paths.length >= 12, `expected >=12 <loc> entries, got ${paths.length}`);
  const offSite = new Set(
    PROJECTS.filter((p) => p.url && p.url.startsWith('/')).map((p) => p.url),
  );
  for (const p of paths) {
    if (offSite.has(p)) continue; // sibling repo, same domain — declared in data/projects.js
    const rel = p === '/' ? 'index.html' : p.replace(/^\//, '');
    assert.ok(fs.existsSync(path.join(ROOT, rel)),
      `sitemap.xml lists "${p}", which is neither built here nor a declared off-site project`);
  }
});

test('generate-cards: the generator refuses a project with no kind', () => {
  assert.throws(
    () => assertProjectKinds([{ id: 'forgot-it', title: 'X' }]),
    /forgot-it/,
    'a missing kind must fail the build, not default to work',
  );
});

/* new-project.js is CJS and cannot import the ESM module, so it keeps its own
   copy of the list. This is what stops the copy drifting. */
test('new-project.js and render-cards.js agree on the valid kinds', () => {
  const require = createRequire(import.meta.url);
  const { PROJECT_KINDS: SCRIPT_KINDS } = require('../scripts/new-project.js');
  assert.deepEqual(SCRIPT_KINDS, PROJECT_KINDS);
});

/* "On paper" left the homepage: the papers are the timeline's waveform now,
   and the full list is publications.html. Nothing may bake them back in. */
test('generate-cards: the homepage no longer carries a publications section', () => {
  const html = read('index.html');
  assert.ok(!html.includes('id="publications"'), 'index.html still has #publications');
  assert.ok(!html.includes('generated:publication-items'), 'index.html still has a publication-items block');
  assert.match(html, /href="\/?publications\.html"/, 'the homepage must still link the full list');
});

test('generate-cards: projects.html lists every project statically', () => {
  const html = read('projects.html');
  for (const p of PROJECTS) {
    assert.ok(html.includes(p.title), `projects.html missing project: ${p.title}`);
  }
});

test('generate-cards: publications.html lists every paper statically', () => {
  const html = read('publications.html');
  assert.ok(PUBLICATIONS.length >= 30, 'expected the full (30+) publication list');
  for (const pub of PUBLICATIONS) {
    assert.ok(html.includes(pub.title), `publications.html missing paper: ${pub.title}`);
  }
});

/* ── the three pages that used to ship empty ──────────────────────────────
   cv.html, links.html and travel.html rendered their content only in the
   browser, so the built HTML carried a navbar, a footer, meta tags and
   nothing else. That is invisible in every way that matters day to day —
   the pages look perfect to anyone running JS — which is exactly why it
   survived so long, and why the check has to read the committed markup
   rather than call the builder and compare it to itself. */

test('cv.html ships the full career and education history statically', () => {
  const html = read('cv.html');
  assert.ok(CV_CAREER.length >= 3, 'expected a career history to guard');
  for (const job of CV_CAREER) {
    assert.ok(html.includes(escapeHtml(job.company)), `cv.html missing employer: ${job.company}`);
    assert.ok(html.includes(escapeHtml(job.role)), `cv.html missing role: ${job.role}`);
  }
  for (const deg of CV_EDUCATION) {
    assert.ok(html.includes(escapeHtml(deg.institution)), `cv.html missing institution: ${deg.institution}`);
  }
});

test('cv.html ships the skills panels statically', () => {
  const html = read('cv.html');
  for (const skill of (CV_SKILLS.technical || [])) {
    assert.ok(html.includes(escapeHtml(skill.name)), `cv.html missing technical skill: ${skill.name}`);
  }
  for (const lang of (CV_SKILLS.languages || [])) {
    assert.ok(html.includes(escapeHtml(lang.name)), `cv.html missing language: ${lang.name}`);
  }
});

test('links.html ships every link statically', () => {
  const html = read('links.html');
  assert.ok(LINKS.links.length >= 20, 'expected the full blogroll');
  for (const link of LINKS.links) {
    assert.ok(html.includes(escapeHtml(link.url)), `links.html missing link: ${link.url}`);
  }
});

test('travel.html ships every UNESCO site statically', () => {
  const html = read('travel.html');
  let sites = 0;
  for (const cont of UNESCO.continents) {
    for (const country of (cont.countries || [])) {
      for (const site of (country.sites || [])) {
        sites += 1;
        assert.ok(html.includes(escapeHtml(site.url)), `travel.html missing UNESCO site: ${site.name}`);
      }
    }
  }
  assert.ok(sites >= 10, `expected a populated UNESCO list, found ${sites}`);
});

/* The failure this guards is a container that renders but stays empty — the
   markers present, the block between them blank. Byte count is a blunt but
   honest proxy: an empty shell cannot reach these sizes.

   The floor is per-block rather than one global number because the blocks are
   not one kind of thing. Every original block was a list — cards, papers,
   accordion rows — where 200 chars is comfortably below a single entry.
   `unesco-total` is one sentence, and a single number is the whole point of
   it; it renders at ~139 chars and always will. Lowering the global floor to
   fit it would have quietly halved the protection on the six list blocks,
   which is the opposite of what this test is for. */
const MIN_BLOCK_CHARS = { 'generated:unesco-total': 60 };

test('no page ships an empty generated block', () => {
  for (const [rel, blocks] of Object.entries(TARGETS)) {
    const html = read(rel);
    for (const name of Object.keys(blocks)) {
      const start = html.indexOf(`<!-- ${name} -->`);
      const end = html.indexOf(`<!-- /${name} -->`);
      assert.ok(start !== -1 && end > start, `${rel}: ${name} markers missing`);
      const body = html.slice(start + name.length + 8, end).trim();
      const floor = MIN_BLOCK_CHARS[name] ?? 200;
      assert.ok(body.length > floor,
        `${rel}: ${name} is empty or near-empty (${body.length} chars, floor ${floor}) — run \`npm run generate-cards\``);
    }
  }
});

/* The total is the one number the travel page exists to report, so it gets a
   check of its own rather than riding on a byte count: it must equal the
   number of sites actually in the data. A hand-typed 100 sat on that page
   through the whole period the United States was filed under Europe. */
test('travel.html reports the true visited-site total', () => {
  const html = read('travel.html');
  const sites = UNESCO.continents.reduce(
    (n, cont) => n + (cont.countries || []).reduce(
      (m, country) => m + (country.sites || []).length, 0,
    ), 0,
  );
  assert.match(html, new RegExp(`<strong class="unesco-total-num">${sites}</strong>`),
    `travel.html should report ${sites} visited sites — run \`npm run generate-cards\``);
});

/* The ItemList JSON-LD in projects.html is hand-maintained — deliberately, since
   it is a list of *projects* rather than of pages this build ships, so the
   sitemap's rules do not apply to it. Hand-maintained and unguarded is a
   different thing, though: the entry that drifts is always the newest one,
   because adding a project means editing data/projects.js and projects.html is
   somewhere else. This asserts the two agree on both membership and titles. */
test('projects.html ItemList JSON-LD lists every project in data/projects.js', () => {
  const html = read('projects.html');
  const block = html.match(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
  ) || [];
  const collection = block
    .map((b) => JSON.parse(b.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '')))
    .find((j) => j && j['@type'] === 'CollectionPage');
  assert.ok(collection, 'projects.html must ship a CollectionPage JSON-LD');

  const items = collection.mainEntity.itemListElement;
  assert.equal(items.length, PROJECTS.length,
    'the ItemList must hold exactly one entry per project in data/projects.js');

  const SITE = 'https://stefanomasneri.com';
  const byUrl = new Map(items.map((it) => [it.url, it]));
  for (const p of PROJECTS) {
    /* A root-relative url is already absolute from the site root; a
       "projects/foo.html" one needs the separator. */
    const abs = p.url.startsWith('/') ? `${SITE}${p.url}` : `${SITE}/${p.url}`;
    const item = byUrl.get(abs);
    assert.ok(item, `ItemList is missing "${p.id}" (${abs})`);
    assert.equal(item.name, p.title,
      `ItemList name for "${p.id}" disagrees with data/projects.js`);
  }

  /* Positions must be 1..n with no gaps — a duplicated or skipped number is
     invalid structured data and the kind of thing a hand edit produces. */
  const positions = items.map((it) => it.position).sort((a, b) => a - b);
  assert.deepEqual(positions, PROJECTS.map((_, i) => i + 1),
    'ItemList positions must run 1..n with no gaps or duplicates');
});

/* A card is a preview, not the page: each project carries a short `summary`
   that its card shows, and the full `description` stays for the detail page,
   the feed and llms.txt. The lengths differ on purpose — the masonry on
   projects.html only shows when the cards have different heights. */
test('cards: every project has a summary, shorter than its description, and the committed cards show it', () => {
  const html = read('projects.html');
  for (const p of PROJECTS) {
    assert.equal(typeof p.summary, 'string', `${p.id} has no summary`);
    assert.ok(p.summary.length >= 40 && p.summary.length < p.description.length,
      `${p.id}: summary should be 40+ chars and shorter than the description`);
    assert.ok(html.includes('<p class="project-card__desc">' + escapeHtml(p.summary) + '</p>'),
      `${p.id}: projects.html does not show its summary — run \`npm run generate-cards\``);
  }
  const lengths = PROJECTS.map((p) => p.summary.length);
  assert.ok(Math.max(...lengths) - Math.min(...lengths) >= 80,
    'summaries are all about the same length — the masonry needs cards of different heights');
});
