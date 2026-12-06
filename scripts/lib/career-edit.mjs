/* ═══════════════════════════════════════════════════════════
   career-edit.mjs — the CV drawn as an edit (#191)

   The homepage's career section, laid out like the timeline of a video
   editor: a year ruler, and one lane per kind of thing — work, study,
   projects, places, papers — with each item a clip whose position and length
   are its years. It is the Montaggio redesign's second signature after the
   hero, and the one that carries information: eighteen years read at a
   glance, overlaps and all (the PhD runs under two jobs; two Berlin projects
   run under one).

   Build time only. generate-cards bakes the result into index.html between
   `generated:career-edit` markers; nothing re-renders it in the browser, so
   this lives in scripts/lib rather than js/ and never reaches the bundle.
   The drift guard in test/generate-cards.test.mjs covers the committed
   markup; test/career-edit.test.mjs covers whether the builder tells the
   truth about the data.

   Positions are percentages of the ruler written as custom properties
   (--clip-at start, --clip-len width, --clip-row row), so the stylesheet owns every pixel and the
   same markup works at any width. The edit's right edge is the end of the
   latest year anywhere in the data, not today: "present" is drawn to there.
   A date-dependent edge would make the committed HTML go stale on its own,
   and the drift guard would red the build for a timeline nobody changed.
   ═══════════════════════════════════════════════════════════ */

import { escapeHtml } from '../../js/utils.js';

const YEARS_RE = /(\d{4})(?:\s*[–—-]\s*(\d{4}|present))?/i;

/* '2018 – 2022' → [2018, 2022); '2025' → [2025, 2026); '… – present' → […, end). */
export function spanOf(yearStr, end) {
  const m = YEARS_RE.exec(String(yearStr ?? ''));
  if (!m) return null;
  const from = Number(m[1]);
  if (!m[2]) return { from, to: from + 1 };
  if (/present/i.test(m[2])) return { from, to: end };
  const to = Number(m[2]);
  return { from, to: to > from ? to : from + 1 };
}

/* Greedy interval packing: each clip goes in the first row whose last clip
   has ended. Sorted by start, this uses the minimum number of rows. */
export function packRows(items) {
  const rows = [];
  for (const it of items.toSorted((a, b) => a.from - b.from || a.to - b.to)) {
    const row = rows.find((r) => r[r.length - 1].to <= it.from);
    if (row) row.push(it);
    else rows.push([it]);
  }
  return rows;
}

function latestYear(str) {
  const all = String(str ?? '').match(/\d{4}/g);
  return all ? Math.max(...all.map(Number)) : -Infinity;
}

export function timelineBounds({ career, education, places, projects, timelineProjects = [], publications }) {
  /* Every year in the data counts, including personal projects the lane does
     not draw: they are what tells the ruler that "present" reaches 2026 —
     without them the edit would end in 2025 while the current role runs on. */
  const strs = [
    ...career.map((e) => e.year), ...education.map((e) => e.year),
    ...places.map((e) => e.year), ...projects.map((p) => p.year),
    ...timelineProjects.map((p) => p.year),
    ...publications.map((p) => String(p.year)),
  ];
  const start = Math.min(...strs.map((s) => Number((String(s).match(/\d{4}/) || [Infinity])[0])));
  const end = Math.max(...strs.map(latestYear)) + 1;
  return { start, end };
}

const pct = (n) => Number(n.toFixed(3));

/* A project's card title is a full sentence; a clip has room for its name.
   Take what precedes the colon when there is one and it is short. */
function shortTitle(title) {
  const head = String(title).split(':')[0].trim();
  return head.length <= 28 ? head : title;
}

function rootUrl(url) {
  return /^(https?:)?\//.test(url) ? url : `/${url}`;
}


/* Deterministic noise: the same data draws the same waveform on every build,
   or the drift guard would red a timeline nobody changed. */
function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s) {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return h >>> 0;
}

export const WAVE_W = 2000; // viewBox width; the height is 100
const WAVE_BARS = 720;

/* One burst of signal per paper, centred in its slice of the year; the bars
   are the bursts summed, with a little jitter, and a faint floor of room
   noise where there is nothing — up to the present, not past it. */
export function papersWave(publications, { start, span, now }) {
  const byYear = new Map();
  for (const p of publications) {
    const y = Number(p.year);
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(p);
  }
  const bursts = [];
  for (const [y, ps] of byYear) {
    ps.forEach((p, k) => bursts.push({
      at: y + (k + 1) / (ps.length + 1),
      width: Math.max(0.09, 1 / (ps.length + 1) / 1.7),
      gain: 0.78 + (hashString(p.title) % 23) / 100,
    }));
  }
  const rand = mulberry32(hashString(publications.map((p) => p.title).join('|')));
  const bars = [];
  for (let i = 0; i < WAVE_BARS; i++) {
    const x = Math.round(((i + 0.5) / WAVE_BARS) * WAVE_W);
    const year = start + (x / WAVE_W) * span;
    if (year > now) break;
    let a = 0;
    for (const b of bursts) a += b.gain * Math.exp(-(((year - b.at) / b.width) ** 2));
    const loud = Math.min(1, a);
    const h = loud > 0.05
      ? Math.max(4, Math.round(loud * (0.4 + 0.6 * rand()) * 88))
      : Math.round(1 + rand() * 3);
    bars.push(`M${x} ${50 - Math.ceil(h / 2)}v${h}`);
  }
  return bars.join('');
}

function papersLane(publications, { start, end, span, pct }) {
  const byYear = new Map();
  for (const p of publications) {
    const y = Number(p.year);
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(p);
  }
  const items = [];
  for (const [y, ps] of [...byYear].sort((a, b) => a[0] - b[0])) {
    ps.forEach((p, k) => {
      const at = pct(((y - start + k / ps.length) / span) * 100);
      const len = pct((1 / ps.length / span) * 100);
      /* Tooltips near either end of the edit open inwards. */
      const edge = at < 6 ? ' is-start' : at > 88 ? ' is-end' : '';
      items.push(`<li class="edit-paper${edge}" style="--clip-at: ${at}; --clip-len: ${len}" data-year="${y}" data-title="${escapeHtml(p.title)}" data-venue="${escapeHtml(p.venue || '')}">`
        + `<span class="visually-hidden">${y}: ${escapeHtml(p.title)}${p.venue ? `, ${escapeHtml(p.venue)}` : ''}</span></li>`);
    });
  }
  const d = papersWave(publications, { start, span, now: end });
  items.push(`<li class="edit-wave" aria-hidden="true"><svg class="edit-wave" viewBox="0 0 ${WAVE_W} 100" preserveAspectRatio="none" focusable="false"><path d="${d}"/></svg></li>`);
  return items;
}

export function careerEditLines({ career, education, places, projects, timelineProjects = [], publications }) {
  const { start, end } = timelineBounds({ career, education, places, projects, timelineProjects, publications });
  /* The ruler runs TAIL years past the present, empty: when the scrub stops
     there, the clips visibly end before the window does, at the red line,
     instead of the page simply dropping away at the last clip's edge. */
  const TAIL = 1;
  const span = end - start + TAIL;
  const nowAt = pct(((end - start) / span) * 100);
  const pos = ({ from, to }) => `--clip-at: ${pct(((from - start) / span) * 100)}; --clip-len: ${pct(((to - from) / span) * 100)}`;

  /* One clip per item; `body` is its visible content, `label` the full
     sentence it stands for (title tooltip + what a screen reader hears). */
  const clip = (item, row, { href, extra = '' } = {}) => {
    const style = `${pos(item)}; --clip-row: ${row}`;
    const inner = `<span class="edit-clip-title">${escapeHtml(item.title)}</span>`
      + (item.meta ? `<span class="edit-clip-meta">${escapeHtml(item.meta)}</span>` : '')
      + `<span class="visually-hidden">, ${escapeHtml(item.years)}</span>`;
    const body = href
      ? `<a class="edit-clip-body" href="${escapeHtml(href)}" title="${escapeHtml(item.label)}">${inner}</a>`
      : `<span class="edit-clip-body" title="${escapeHtml(item.label)}">${inner}</span>`;
    return `<li class="edit-clip${extra}" style="${style}">${body}</li>`;
  };

  /* Every lane's row count, summed: the full-screen layout divides the
     screen height by it (--edit-rows on .edit). */
  let totalRows = 1; // the papers lane, which is always one row
  const lane = (key, name, items, opts = {}) => {
    const rows = packRows(items);
    totalRows += rows.length;
    const lines = [
      `<div class="edit-lane" data-lane="${key}">`,
      `  <h3 class="edit-lane-name" id="edit-lane-${key}">${name}</h3>`,
      `  <ol class="edit-track" aria-labelledby="edit-lane-${key}" style="--track-rows: ${rows.length}">`,
    ];
    rows.forEach((row, r) => row.forEach((it) => lines.push(`    ${clip(it, r, opts.clip ? opts.clip(it) : {})}`)));
    lines.push('  </ol>', '</div>');
    return lines;
  };

  const withSpan = (yearStr, fields) => {
    const s = spanOf(yearStr, end);
    return s ? { ...s, years: yearStr, ...fields } : null;
  };

  const work = career.map((e) => withSpan(e.year, {
    title: e.short || e.company, meta: e.role, label: `${e.role}, ${e.company}, ${e.year}`,
  })).filter(Boolean);

  const study = education.map((e) => withSpan(e.year, {
    title: e.short || e.degree, meta: e.institution, label: `${e.degree}, ${e.institution}, ${e.year}`,
  })).filter(Boolean);

  /* Work only: the timeline is the career, and side projects have their own
     page. Timeline-only projects (data/cv.yaml) are real work with no page
     yet, so they are clips without a link. */
  const work_projects = [
    ...projects.filter((p) => p.kind === 'work').map((p) => withSpan(p.year, {
      title: p.short || shortTitle(p.title), meta: '', label: `${p.title}, ${p.year}`,
      href: rootUrl(p.url),
    })),
    ...timelineProjects.map((p) => withSpan(p.year, {
      title: p.title, meta: '', label: `${p.title}, ${p.year}`,
    })),
  ].filter(Boolean).sort((a, b) => a.from - b.from);

  const lived = places.map((e) => withSpan(e.year, {
    title: e.city, meta: '', label: `${e.city}, ${e.year}`,
  })).filter(Boolean);

  /* Papers are the edit's audio track: a waveform loud in the years with
     many papers and silent in the years with none. The picture is
     aria-hidden; each paper is also a list item of its own — a slice of its
     year that the pointer finds and the tooltip reads (data-year/-title/
     -venue), and a sentence a screen reader hears. */
  const paperItems = papersLane(publications, { start, end, span, pct });

  const ruler = [];
  for (let y = start; y < end; y += 2) {
    ruler.push(`    <span style="--clip-at: ${pct(((y - start) / span) * 100)}">${y}</span>`);
  }

  const lanes = [
    ...lane('work', 'Work', work, { clip: () => ({ href: '/cv.html' }) }).map((l) => `  ${l}`),
    ...lane('study', 'Study', study, { clip: () => ({ href: '/cv.html' }) }).map((l) => `  ${l}`),
    ...lane('projects', 'Projects', work_projects, {
      clip: (it) => ({ href: it.href }),
    }).map((l) => `  ${l}`),
    ...lane('places', 'Places', lived).map((l) => `  ${l}`),
  ];

  return [
    `<div class="edit-scroll" role="region" aria-label="Career timeline, ${start} to ${end - 1}" tabindex="0">`,
    `  <div class="edit" style="--edit-rows: ${totalRows}; --now-at: ${nowAt}">`,
    `  <div class="edit-ruler" aria-hidden="true">`,
    ...ruler,
    '  </div>',
    ...lanes,
    '  <div class="edit-lane" data-lane="papers">',
    '    <h3 class="edit-lane-name" id="edit-lane-papers"><a href="/publications.html">Papers</a></h3>',
    '    <ol class="edit-track" aria-labelledby="edit-lane-papers" style="--track-rows: 1">',
    ...paperItems.map((l) => `      ${l}`),
    '    </ol>',
    '  </div>',
    '  </div>',
    '</div>',
  ];
}
