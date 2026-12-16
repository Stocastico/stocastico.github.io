/* Tests for the homepage career timeline (scripts/lib/career-edit.mjs, #191).

   The timeline is the CV drawn as an editing suite's timeline: lanes for work,
   study, projects, places and papers, clips positioned by year. It is baked
   into index.html by generate-cards, so the drift guard in
   test/generate-cards.test.mjs already covers "the committed markup matches
   the data". What it cannot cover is whether the builder tells the truth, so
   that is what these check: the year parser, the row packer that keeps
   overlapping clips apart, and — against the real data — that nothing in the
   CV, the project list or the publication list fell off the edit. */
import test from 'node:test';
import assert from 'node:assert/strict';

import { spanOf, packRows, careerEditLines, timelineBounds } from '../scripts/lib/career-edit.mjs';
import { CV_CAREER, CV_EDUCATION, CV_PLACES, CV_TIMELINE_PROJECTS } from '../data/cv.js';
import { PROJECTS } from '../data/projects.js';
import { PUBLICATIONS } from '../data/publications.js';
import { escapeHtml } from '../js/utils.js';

const DATA = { career: CV_CAREER, education: CV_EDUCATION, places: CV_PLACES, projects: PROJECTS, timelineProjects: CV_TIMELINE_PROJECTS, publications: PUBLICATIONS };

test('spanOf: ranges, single years and "present"', () => {
  assert.deepEqual(spanOf('2018 – 2022', 2027), { from: 2018, to: 2022 });
  assert.deepEqual(spanOf('2018-2022', 2027), { from: 2018, to: 2022 }, 'a plain hyphen works too');
  assert.deepEqual(spanOf('2025', 2027), { from: 2025, to: 2026 }, 'a single year fills that year');
  assert.deepEqual(spanOf('2024 – present', 2027), { from: 2024, to: 2027 });
  assert.deepEqual(spanOf('2015 – 2015', 2027), { from: 2015, to: 2016 }, 'a zero-length range still shows');
  assert.equal(spanOf('soon', 2027), null);
});

test('packRows: overlapping clips go to separate rows, touching ones share', () => {
  const rows = packRows([
    { from: 2009, to: 2014 }, { from: 2011, to: 2014 }, { from: 2014, to: 2016 }, { from: 2012, to: 2013 },
  ]);
  for (const row of rows) {
    const sorted = [...row].sort((a, b) => a.from - b.from);
    for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i].from >= sorted[i - 1].to, 'clips overlap in a row');
  }
  assert.equal(rows.length, 3, 'three overlap at 2012–2013, so three rows and no more');
  assert.equal(rows.flat().length, 4, 'every clip is placed');
});

test('timelineBounds: starts at the earliest year and ends after the latest', () => {
  const { start, end } = timelineBounds(DATA);
  assert.equal(start, 2000);
  /* "present" is drawn to the end of the latest year in the data, not to
     today: a date-dependent edge would make the committed HTML go stale on
     its own and red the drift guard for a timeline nobody changed. */
  const latest = Math.max(...PROJECTS.map((p) => parseInt(String(p.year).slice(-4), 10)));
  assert.equal(end, latest + 1);
});

const html = careerEditLines(DATA).join('\n');

test('careerEditLines: every role, degree, place and project is on the edit', () => {
  for (const e of CV_CAREER) assert.ok(html.includes(e.company.replace(/&/g, '&amp;')), `missing role at ${e.company}`);
  for (const e of CV_EDUCATION) assert.ok(html.includes(e.degree), `missing ${e.degree}`);
  for (const p of CV_PLACES) assert.ok(html.includes(p.city), `missing ${p.city}`);
  for (const p of PROJECTS.filter((x) => x.kind === 'work')) {
    const href = p.url.startsWith('/') ? p.url : `/${p.url}`;
    assert.ok(html.includes(`href="${href}"`), `missing project link ${href}`);
  }
});

test('careerEditLines: work only — personal projects stay off the timeline', () => {
  /* The timeline is the career; side projects live on projects.html. */
  for (const p of PROJECTS.filter((x) => x.kind === 'personal')) {
    const href = p.url.startsWith('/') ? p.url : `/${p.url}`;
    assert.ok(!html.includes(`href="${href}"`), `personal project ${p.title} is on the timeline`);
  }
  assert.doesNotMatch(html, /is-personal/);
});

test('careerEditLines: timeline-only projects (no page yet) are clips without a link', () => {
  assert.ok(CV_TIMELINE_PROJECTS.some((p) => p.title === 'AI Production Studio'), 'AI Production Studio is missing from data/cv.yaml');
  for (const p of CV_TIMELINE_PROJECTS) {
    const m = html.match(new RegExp(`<li class="edit-clip"[^>]*><(a|span) class="edit-clip-body"[^>]*><span class="edit-clip-title">${p.title}</span>`));
    assert.ok(m, `${p.title} is not on the projects lane`);
    assert.equal(m[1], 'span', `${p.title} has a link, but has no page yet`);
  }
});

test('careerEditLines: the papers lane names every publication, inside its year', () => {
  /* The lane is an audio track: a waveform loud where the papers are and
     silent where there are none. The picture is aria-hidden; what carries the
     papers is one list item each, with its year, title and venue (the hover
     tooltip reads the same attributes). */
  const items = [...html.matchAll(/<li class="edit-paper[^"]*" style="--clip-at: ([\d.]+); --clip-len: ([\d.]+)" data-year="(\d{4})" data-title="([^"]*)" data-venue="([^"]*)">/g)];
  assert.equal(items.length, PUBLICATIONS.length, 'one item per paper');
  const { start, end } = timelineBounds(DATA);
  const span = end - start + 1; // the ruler runs one empty year past the present
  for (const p of PUBLICATIONS) {
    const m = items.find((it) => it[4] === escapeHtml(p.title));
    assert.ok(m, `${p.title} is not on the papers lane`);
    assert.equal(m[3], String(p.year));
    const at = Number(m[1]), len = Number(m[2]);
    const yearAt = ((Number(p.year) - start) / span) * 100;
    assert.ok(at >= yearAt - 0.001 && at + len <= yearAt + 100 / span + 0.001, `${p.title} sits outside ${p.year}`);
  }
});

/* Read one half of the waveform back from its path: "M0 50" then one
   "l<dx> <dy>" step per sample, the y measured up from the zero line. */
function readHalf(d) {
  const m = d.match(/^M0 50((?:l\d+ ?-?\d+)+)V50Z$/);
  assert.ok(m, `not a closed half-waveform: ${d.slice(0, 40)}…`);
  let x = 0, y = 50;
  return [...m[1].matchAll(/l(\d+) ?(-?\d+)/g)].map((s) => {
    x += Number(s[1]); y += Number(s[2]);
    return { x, a: 50 - y };
  });
}

test('careerEditLines: the papers lane is drawn like an audio track', () => {
  /* Filled, mirrored round a zero line, an RMS core inside the peaks: the
     picture of a sound file every editor draws, not a row of bars. */
  const svg = html.match(/<svg class="edit-wave-svg"[^>]*viewBox="0 0 (\d+) 100"[^>]*>([\s\S]*?)<\/svg>/);
  assert.ok(svg, 'no waveform on the papers lane');
  assert.match(html, /<li class="edit-wave" aria-hidden="true">/, 'the waveform is decoration: aria-hidden');
  assert.doesNotMatch(svg[2], /fill=|stroke=|#[0-9a-f]{3,6}\b/i, 'paint belongs in css/styles.css');
  const body = svg[2];
  assert.match(body, /<path class="edit-wave-zero" d="M0 50H\d+"\/>/, 'no zero line');
  for (const layer of ['peak', 'rms']) {
    assert.match(body, new RegExp(`<path class="edit-wave-${layer}" id="edit-wave-${layer}" d="[^"]+"/>`), `no ${layer} layer`);
    assert.match(body, new RegExp(`<use class="edit-wave-${layer}" href="#edit-wave-${layer}" transform="matrix\\(1 0 0 -1 0 100\\)"/>`), `the ${layer} layer is not mirrored`);
  }
});

test('careerEditLines: the papers waveform is loud where papers are and silent where none are', () => {
  const svg = html.match(/<svg class="edit-wave-svg"[^>]*viewBox="0 0 (\d+) 100"[^>]*>([\s\S]*?)<\/svg>/);
  const W = Number(svg[1]);
  const peak = readHalf(svg[2].match(/class="edit-wave-peak" id="edit-wave-peak" d="([^"]+)"/)[1]);
  const rms = readHalf(svg[2].match(/class="edit-wave-rms" id="edit-wave-rms" d="([^"]+)"/)[1]);
  assert.ok(peak.length >= 800, `only ${peak.length} samples: a waveform is dense`);
  assert.equal(rms.length, peak.length);
  rms.forEach((r, i) => assert.ok(r.a <= peak[i].a && r.a >= 0, `RMS outside the peaks at x=${r.x}`));
  const { start, end } = timelineBounds(DATA);
  const span = end - start + 1;
  const samples = peak.map((s) => ({ year: start + (s.x / W) * span, a: s.a }));
  const loudest = (y) => Math.max(0, ...samples.filter((s) => Math.floor(s.year) === y).map((s) => s.a));
  const years = new Set(PUBLICATIONS.map((p) => Number(p.year)));
  for (const y of years) assert.ok(loudest(y) >= 25, `${y} has papers but peaks at ${loudest(y)}`);
  for (let y = start; y < end; y++) {
    if (years.has(y) || years.has(y - 1) || years.has(y + 1)) continue;
    assert.ok(loudest(y) <= 3, `${y} has no papers near it but peaks at ${loudest(y)}`);
  }
  /* A busy year reads as more signal than a single paper. */
  const energy = (y) => samples.filter((s) => Math.floor(s.year) === y).reduce((a, s) => a + s.a, 0);
  const counts = {}; for (const p of PUBLICATIONS) counts[p.year] = (counts[p.year] || 0) + 1;
  const busiest = Number(Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]);
  const single = Number(Object.entries(counts).find(([, n]) => n === 1)[0]);
  assert.ok(energy(busiest) > 1.5 * energy(single), `${busiest} (${counts[busiest]} papers) is not louder than ${single} (1 paper)`);
});

test('careerEditLines: every clip sits inside the ruler', () => {
  const pos = [...html.matchAll(/--clip-at:\s*([\d.]+);\s*--clip-len:\s*([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.ok(pos.length > 20, `only ${pos.length} positioned clips`);
  for (const [s, w] of pos) {
    assert.ok(s >= 0 && w > 0 && s + w <= 100.001, `clip at ${s}% + ${w}% leaves the ruler`);
  }
});

test('careerEditLines: lanes are labelled headings, clips are list items', () => {
  /* Read by a screen reader, the edit is five short lists under five
     headings; a year ruler and colour carry nothing that the text does not
     also say. */
  const lanes = [...html.matchAll(/<h3 class="edit-lane-name"[^>]*>([\s\S]*?)<\/h3>/g)]
    .map((m) => m[1].replace(/<[^>]+>/g, ''));
  assert.deepEqual(lanes, ['Work', 'Study', 'Projects', 'Places', 'Papers']);
  assert.ok(/class="edit-scroll"[^>]*tabindex="0"/.test(html), 'the scroller must be focusable');
  assert.ok(/class="edit-scroll"[^>]*role="region"[^>]*aria-label="[^"]+"/.test(html), 'and named');
});

test('careerEditLines: the edit carries its total row count, for the full-screen layout', () => {
  /* The pinned desktop layout divides the screen height by this number to
     size a row, so it must be the real sum of every lane's rows — a guessed
     constant overflows the screen the day projects pack into a fourth row. */
  const total = [...html.matchAll(/--track-rows: (\d+)/g)].reduce((a, m) => a + Number(m[1]), 0);
  const m = html.match(/<div class="edit" style="--edit-rows: (\d+);/);
  assert.ok(m, 'the .edit element has no --edit-rows');
  assert.equal(Number(m[1]), total);
});

test('careerEditLines: a `short` name is what the clip shows; the full name stays in its label', () => {
  /* Clips are ~140px wide on the full-screen edit, so the long names ended
     as "Multi-mo…". `short` (data/cv.yaml, data/projects.js) is the visible
     text; the full name is still the tooltip and what a screen reader hears. */
  const shorts = [...CV_CAREER, ...CV_EDUCATION, ...PROJECTS].filter((e) => e.short);
  /* Two lines fit on the full-screen edit, so the names were lengthened
     again in the review of #191. Degrees are the abbreviation alone: the
     institution is the clip's second line, and on a phone "PhD in
     Computer…" was cut before it said anything. */
  for (const want of ['AGT', 'UFC fighter tracking', 'MLOps on GCP', 'RAG for banking', 'Audience engagement',
    'Ph.D.', 'M.Sc.', 'B.Sc.', 'Gaussian Splatting', 'AR Geography', 'BrandIA', 'Software for neuroscience']) {
    assert.ok(shorts.some((e) => e.short === want), `no entry is shortened to "${want}"`);
  }
  for (const e of shorts) {
    const full = e.company || e.degree || e.title;
    const m = html.match(new RegExp(`title="([^"]*)"><span class="edit-clip-title">${e.short.replace(/[.]/g, '\\.')}</span>`));
    assert.ok(m, `the clip for ${full} does not show "${e.short}"`);
    assert.ok(m[1].includes(full.replace(/&/g, '&amp;')), `the clip for "${e.short}" lost its full name`);
  }
});

test('no project clip repeats the name of the job above it', () => {
  /* The MPI project's clip read "MPI for Brain Research", the same words as
     the work clip over it (review of #191): a label has to say what the
     project was, not where. */
  const html = careerEditLines(DATA).join('\n');
  const titles = (lane) => {
    const block = html.split(`data-lane="${lane}"`)[1].split('data-lane=')[0];
    return [...block.matchAll(/<span class="edit-clip-title">([^<]+)<\/span>/g)].map((m) => m[1].trim());
  };
  const work = new Set(titles('work'));
  for (const t of titles('projects')) assert.ok(!work.has(t), `the project clip "${t}" says the same as a work clip`);
});

test('the edit ends in a short empty stretch after the present, with the playhead on the present', () => {
  /* The edit used to end flush with the present and the playhead sat on the
     window's edge, so the scrub stopped and the page dropped away with no
     sign the timeline had ended (review of #191). Now the ruler runs a year
     past the present, empty, and the red line marks where the clips stop. */
  const html = careerEditLines(DATA).join('\n');
  const now = Number(html.match(/class="edit" style="[^"]*--now-at: ([\d.]+)/)[1]);
  assert.ok(now < 98 && now > 90, `the present is at ${now}% of the ruler`);
  for (const m of html.matchAll(/--clip-at: ([\d.]+); --clip-len: ([\d.]+)/g)) {
    assert.ok(Number(m[1]) + Number(m[2]) <= now + 0.01, `a clip runs past the present (${m[1]} + ${m[2]})`);
  }
  assert.doesNotMatch(html, /edit-playhead/, 'the fixed playhead at the window edge is back');
});

/* Company, role, dates: the three things a reader scans a work clip for. The
   years used to be screen-reader only, so the dates had to be read off the
   ruler; they are a line of their own now (shown where a clip has room, see
   css/styles.css), and the screen-reader sentence is unchanged — ", 2018 – 2022". */
test('careerEditLines: every clip carries its years as a line of its own', () => {
  const html = careerEditLines(DATA).join('\n');
  const clips = html.match(/<li class="edit-clip[^"]*"[\s\S]*?<\/li>/g);
  assert.ok(clips.length > 10);
  for (const c of clips) {
    const m = c.match(/<span class="edit-clip-years"><span class="visually-hidden">, <\/span>([^<]+)<\/span>/);
    assert.ok(m, `no .edit-clip-years in ${c.slice(0, 160)}`);
    assert.match(m[1], /^\d{4}( – (\d{4}|present))?$/, `odd years "${m[1]}"`);
  }
  const vicomtech = clips.find((c) => c.includes('>Vicomtech<'));
  assert.ok(vicomtech.includes('>2018 – 2022</span>'), 'Vicomtech should read 2018 – 2022');
});
