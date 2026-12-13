/* ═══════════════════════════════════════════════════════════
   PAGE SECTIONS — the renderers and the filter wiring for the sections
   generate-cards bakes into the HTML: the project grid, the publication list,
   the CV, the UNESCO accordion, the blogroll, and the globe's accessible list.

   Not part of js/main.js on purpose. The client adopts a section that
   arrives server-rendered (test/e2e/ssr-adopt.e2e.mjs), so the builders run
   on no page in production; imported statically they were ~4 KB gzip, a third
   of the chunk all 21 pages download. main.js reaches this module through a
   dynamic import() at the gates of the pages that have one of these sections
   (test/main.node.test.mjs: "imports no section builder statically").
   ═══════════════════════════════════════════════════════════ */
import { escapeHtml } from './utils.js';
import { projectCardHtml, publicationsListLines } from './render-cards.js';
import {
  cvTimelineLines, cvSkillsLines, unescoAccordionLines, linksGridLines, linksCountLabel,
  projectsCountLabel,
} from './render-page.js';

/* Publication items — data source: PUBLICATIONS (data/publications.js).
   Tests pass a mock array as the first argument. */
export function renderPublications(publications) {
  const list = document.getElementById('publications-list');
  if (!list) return;

  /* Only publications.html has the list now (the homepage's "On paper"
     section became the timeline's waveform), and it lists every paper. */
  list.innerHTML = publicationsListLines(publications, { grouped: true }).join('');
}

/* Project cards — data source: PROJECTS (data/projects.js). Used by
   projects.html, which lists every project; the homepage has a carousel
   instead (initProjectCarousel below). */

/* Thin wrapper around the shared builder (kept for the public test surface). */
export function renderProjectCard(project, i, opts) {
  return projectCardHtml(project, i, opts);
}

export function renderProjects(projects) {
  var grid = document.getElementById('projects-grid');
  if (!grid) return;

  if (!projects || !projects.length) {
    grid.innerHTML = '<div class="projects-coming-soon" data-animate>Coming soon — projects will appear here.</div>';
    return;
  }
  /* Heading rank matches what generate-cards baked into projects.html: the
     page goes <h1> Portfolio → cards, so they are h2. Passing a different one
     here would make the re-render disagree with the served HTML. */
  grid.innerHTML = projects.map(function (p, i) {
    return renderProjectCard(p, i, { level: 2 });
  }).join('');
}

/* True when a project (its list of facet slugs) should be shown under the
   active filter. 'all' matches everything. Pure + exported so the show/hide
   rule can be unit-tested without a DOM — same contract as linkMatchesFilter
   further down, deliberately. */
export function projectMatchesFilter(slugs, filter) {
  if (filter === 'all' || !filter) return true;
  return Array.isArray(slugs) && slugs.indexOf(filter) !== -1;
}

/* Wire the facet chips above the project grid. Single-select, aria-pressed
   maintained, a polite live count, and cards hidden with the `hidden`
   attribute — never removed.

   Removal would be the easier implementation and the wrong one: this page is
   the target of the CV's role -> project cross-links, and a grid that empties
   itself is a page whose content depends on which chip was last clicked. The
   [hidden] cards stay in the DOM, in order, findable by Ctrl+F's "all matches"
   and by anything anchored here.

   Deliberately a sibling of wireLinksFilter() rather than a generalisation of
   it. The two share a shape, not a data model — links match slugs they carry
   directly, projects match slugs derived from labels — and the links page
   works. Merging them would put the working one at risk to save nine lines. */
export function wireProjectFilter(root) {
  if (!root || typeof root.querySelector !== 'function') return;
  const toolbar = root.querySelector('.projects-toolbar');
  const grid = root.querySelector('#projects-grid');
  if (!toolbar || !grid) return;
  const countEl = root.querySelector('.projects-count');
  const chips = Array.from(toolbar.querySelectorAll('.project-chip'));

  const apply = (filter, label) => {
    const cards = Array.from(grid.querySelectorAll('.project-card'));
    let shown = 0;
    for (const card of cards) {
      const slugs = (card.getAttribute('data-tags') || '').split(' ').filter(Boolean);
      const match = projectMatchesFilter(slugs, filter);
      card.hidden = !match;
      if (match) shown += 1;
    }
    for (const chip of chips) {
      const active = chip.getAttribute('data-filter') === filter;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    if (countEl) {
      countEl.textContent = projectsCountLabel(
        shown, cards.length, filter === 'all' ? '' : label);
    }
  };

  toolbar.addEventListener('click', (e) => {
    const chip = e.target.closest && e.target.closest('.project-chip');
    if (!chip || !toolbar.contains(chip)) return;
    apply(chip.getAttribute('data-filter'),
      chip.getAttribute('data-label') || chip.textContent.trim());
  });
}

/* Wire the server-rendered chips. Gated on the toolbar existing, so it is a
   no-op on the homepage, which shows three shuffled cards and has nothing
   worth filtering.

   Unlike renderLinks(), this does NOT re-render the toolbar first. It does not
   need to: generate-cards bakes the chips from projectFilterLines() and
   test/generate-cards.test.mjs fails on drift, so the served markup already is
   what the builder produces. renderLinks() re-renders because wireLinksFilter()
   assumes a DOM it built; here the only DOM the wiring assumes is the chips'
   own attributes, and it reads the cards fresh on every click, so it does not
   care that renderProjects() replaces the grid underneath it on load. */
export function initProjectFilter() {
  if (typeof document === 'undefined') return;
  wireProjectFilter(document);
}

/* ═══════════════════════════════════════════════════════════
   CURRICULUM VITAE — TIMELINE RENDERING
   Tests pass mocked career/education arrays as arguments.

   The markup itself lives in js/render-page.js, which generate-cards also
   imports — cv.html now ships the timeline server-rendered, and re-rendering
   it here from the same builder is what keeps the two from drifting.
   ═══════════════════════════════════════════════════════════ */
export function renderCV(career, education) {
  if (typeof document === 'undefined') return;
  const timeline = document.getElementById('cv-timeline');
  if (!timeline) return;
  timeline.innerHTML = cvTimelineLines(career, education).join('\n');
}

/* ═══════════════════════════════════════════════════════════
   CURRICULUM VITAE — SKILLS PANELS
   Tests pass a mocked CV_SKILLS object as the first argument.
   ═══════════════════════════════════════════════════════════ */
export function renderSkills(skills) {
  if (typeof document === 'undefined') return;
  const container = document.getElementById('cv-skills');
  if (!container) return;
  container.innerHTML = cvSkillsLines(skills).join('\n');
}

/* Renders a screen-reader / keyboard-accessible alternative to the 3D
   globe. The canvas itself is unreachable for non-pointer users; this
   list exposes the same data (lived/current/worktrip/holiday pins,
   regions, and multi-city trips) in plain semantic HTML. The container
   is visually-hidden but discoverable by assistive tech via the
   aria-describedby on the canvas.

   The group headings are <h2>, not <h4>. They used to be h4 under a page whose
   deepest heading is the <h1> "Travel & Places" — a two-level skip, and
   heading navigation is the whole reason a screen-reader user would come here
   rather than to the canvas. Nothing catches it automatically: axe classes
   heading-order as best-practice and test/e2e/a11y.e2e.mjs excludes those on
   purpose. The list is visually hidden, so the rank has no visual consequence
   to weigh against the semantic one. */
export function renderGlobeA11yList(container, locations) {
  if (!container || !locations) return;
  const TYPE_LABEL = {
    lived:    'Lived',
    current:  'Current',
    worktrip: 'Worktrip',
    holiday:  'Holiday',
  };

  /* Group pins by type so screen-reader users hear them in a
     predictable order: Lived → Current → Worktrip → Holiday. */
  const grouped = { lived: [], current: [], worktrip: [], holiday: [] };
  for (const p of (locations.pins || [])) {
    if (grouped[p.type]) grouped[p.type].push(p);
  }

  const sections = [];
  for (const [type, items] of Object.entries(grouped)) {
    if (!items.length) continue;
    const lis = items.map(p => {
      const info = p.info ? ` &mdash; ${escapeHtml(p.info)}` : '';
      return `<li>${escapeHtml(p.name)}${info}</li>`;
    }).join('');
    sections.push(
      `<h2>${TYPE_LABEL[type]} (${items.length})</h2>` +
      `<ul>${lis}</ul>`
    );
  }
  if ((locations.regions || []).length) {
    const lis = locations.regions.map(r => {
      const info = r.info ? ` &mdash; ${escapeHtml(r.info)}` : '';
      return `<li>${escapeHtml(r.name)}${info}</li>`;
    }).join('');
    sections.push(`<h2>Regions (${locations.regions.length})</h2><ul>${lis}</ul>`);
  }
  if ((locations.trips || []).length) {
    const lis = locations.trips.map(t => {
      const cities = (t.cities || []).map(c => escapeHtml(c.name)).join(', ');
      return `<li>${escapeHtml(t.name)}${cities ? ': ' + cities : ''}</li>`;
    }).join('');
    sections.push(`<h2>Trips (${locations.trips.length})</h2><ul>${lis}</ul>`);
  }
  container.innerHTML = sections.join('');
}

/* Renders the UNESCO World Heritage accordion on the travel page. Gated on
   #unesco-accordion; markup and its rationale live in js/render-page.js, which
   generate-cards uses to bake the same tree into travel.html. */
export function renderUnescoAccordion(container, data) {
  if (!container) return;
  container.innerHTML = unescoAccordionLines(data).join('\n');
}

/* True when a link (its list of category slugs) should be shown under the
   active filter. 'all' matches everything. Pure + exported so the show/hide
   rule can be unit-tested without a DOM. */
export function linkMatchesFilter(categories, filter) {
  if (filter === 'all' || !filter) return true;
  return Array.isArray(categories) && categories.indexOf(filter) !== -1;
}

/* linksCountLabel() lives in js/render-page.js — the server-rendered count and
   the one this file rewrites on every filter click must read identically. */

/* Wire up the category filter chips: clicking a chip shows only the cards in
   that category (or all). Single-select, accessible (aria-pressed + a polite
   live count). No-op when handed a non-DOM container (unit tests). */
export function wireLinksFilter(container) {
  if (!container || typeof container.querySelector !== 'function') return;
  const toolbar = container.querySelector('.links-toolbar');
  const countEl = container.querySelector('.links-count');
  if (!toolbar) return;
  const chips = Array.from(toolbar.querySelectorAll('.link-chip'));
  const items = Array.from(container.querySelectorAll('.link-card-item'));
  const total = items.length;

  const apply = (filter, label) => {
    let shown = 0;
    for (const item of items) {
      const cats = (item.getAttribute('data-categories') || '').split(' ').filter(Boolean);
      const match = linkMatchesFilter(cats, filter);
      item.hidden = !match;
      if (match) shown += 1;
    }
    for (const chip of chips) {
      const active = chip.getAttribute('data-filter') === filter;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    if (countEl) countEl.textContent = linksCountLabel(shown, total, filter === 'all' ? '' : label);
  };

  toolbar.addEventListener('click', (e) => {
    const chip = e.target.closest && e.target.closest('.link-chip');
    if (!chip || !toolbar.contains(chip)) return;
    apply(chip.getAttribute('data-filter'), chip.getAttribute('data-label') || chip.textContent.trim());
  });
}

/* Renders the curated blogroll on the links page and wires its filter chips.
   Gated on #links-grid; markup lives in js/render-page.js, which generate-cards
   uses to bake the same grid into links.html. The re-render is what lets the
   chips assume a DOM they built themselves. */
export function renderLinks(container, data) {
  if (!container) return;
  container.innerHTML = linksGridLines(data).join('\n');
  wireLinksFilter(container);
}
