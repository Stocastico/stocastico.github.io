/* ============================================================
   PERSONAL WEBSITE — Stefano Masneri
   main.js
   ============================================================
   This file wires the page together: it renders the dynamic
   content sections (publications, projects, CV) and, on
   DOMContentLoaded, boots every UI behaviour and visual effect.

   Behaviour and effects now live in focused modules:

     js/ui.js             — navbar, command palette, mobile menu,
                            counters, toast, back-to-top
     js/animations.js     — scroll reveals
     js/hero-grid.js      — the hero: the name as a pixel grid, with static
     js/globe.js          — 3D globe (Three.js)

   Content lives in separate, easy-to-edit files:

     index.html           — static sections (hero, about, projects,
                            publications, places, contact, navigation,
                            footer)
     data/locations.js    — 3D globe pins, trips, regions
     data/publications.js — selected papers  (PUBLICATIONS array)
     data/projects.js     — projects         (PROJECTS array)

   To change any colour on the site — including the hero canvases,
   shaders, and 3D globe — edit data/palettes.yaml and run
   `npm run generate-theme`.
   ============================================================ */

/* ─── Three.js loading strategy ─────────────────────────────────
   globe.js (and through it three-context.js → the whole `three` package) is
   loaded on demand via dynamic import() at its init site below. That keeps
   Three.js in a lazy chunk instead of the per-page bundle, so it never ships
   to pages without a 3D canvas (cv, projects, 404, project pages) and is off
   the critical path on the home page.
   Do NOT statically import three-context.js / globe.js here — that pulls all
   of Three.js back into every page. Tests import the THREE mock hook
   (__setThreeForTests) directly from ./three-context.js.

   The (since deleted) 2D Europe map taught the same rule without any Three.js
   in it: it was statically imported here, which put its chunk in the eager
   graph of all 21 pages when exactly one had a canvas for it. Any module that
   serves a single page belongs behind a dynamic import at its init site, not
   up here. */

/* Nothing is imported here. Every data module is loaded with a dynamic
   import() at the DOM gate that needs it, further down.

   These six used to be static imports, which put all of them in the single
   shared main-*.js chunk: 21.3 KB gzip of the 31.3 KB bundle — 68% of the
   shared JavaScript — downloaded by all 21 pages. A visitor landing on
   now.html (three paragraphs about a baby and Dostoevsky) fetched the complete
   UNESCO world-heritage tree, the 49-entry blogroll, every travel pin, the
   full CV, all 37 publications and all 14 projects.

   This is the same mistake CLAUDE.md records for the old 2D Europe map —
   "shipped 10 KB to the twenty pages with no #europe-canvas" — learned for
   code and never applied to data. Every renderer already gated on a DOM id, so
   the fix is only moving the import inside the gate that was there all along.

   Consequence for the renderers below: their data parameters have no
   defaults. A default would have to name the module at the top of the file,
   which is exactly what puts it back in the eager graph. */

/* Shared environment helpers + escapeHtml (shared with js/ui.js) */
import { prefersReducedMotion, hasWebGLSupport, escapeHtml, keepAnchor } from './utils.js';

/* Card / list-item markup — shared with the static generator
   (scripts/generate-cards.mjs) so SSR and client markup never drift. */
import { projectCardHtml, publicationsListLines, carouselItems } from './render-cards.js';

/* Page-section markup (CV timeline + skills, UNESCO accordion, links grid) —
   shared with the same generator, for the same reason. These three pages used
   to ship as empty shells; see the header of js/render-page.js. */
import {
  cvTimelineLines, cvSkillsLines, unescoAccordionLines, linksGridLines, linksCountLabel,
  projectFilterLines, projectsCountLabel,
} from './render-page.js';

/* No theme import here any more. THEME/rgba were read by exactly one thing in
   this file — initAnimatedFavicon(), now deleted — and every other colour-baked
   module resolves its own palette through getTheme() at construction. */

/* The hero (hero-grid.js) and globe.js (Globe3D/GlobeFallback2D) are
   dynamically imported at their init sites below — see the Three.js
   loading-strategy note at the top. The hero serves one page, so it follows
   the same rule even though it is small. */

/* DOM animations: scroll reveal (extracted) */
import {
  initScrollReveal,
  revealNewContent,
} from './animations.js';

/* UI behaviours: navbar, command palette, mobile menu, counters,
   tagline reveal, etc. (extracted to js/ui.js) */
import {
  initCounters,
  animateCounter,
  initNavbar,
  initBackToTop,
  initCommandPalette,
  initTaglineReveal,
  initMobileMenu,
  initCmdTriggerHint,
  showToast,
  initPaperTips,
} from './ui.js';

/* ═══════════════════════════════════════════════════════════
   DYNAMIC CONTENT RENDERERS
   Publications and projects are the only sections rendered
   by JS — their data lives in data/publications.js and
   data/projects.js respectively.
   ═══════════════════════════════════════════════════════════ */

/* Format YYYY-MM-DD without timezone shifts in local browsers */
function formatIsoDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return iso || '';
  const y = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const d = parseInt(m[3], 10);
  const utcDate = new Date(Date.UTC(y, mo - 1, d));
  return utcDate.toLocaleDateString('en-GB', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/* Copy the published address to the clipboard.

   The address is in the markup in plain text — there is nothing to reveal and
   no decoding step left. What remains is the convenience: one press puts it in
   the clipboard, and a mailto: link beside it opens a mail client for anyone
   who wants that instead.

   The failure path is the part worth getting right. navigator.clipboard is
   absent on insecure origins, and writeText() rejects when the document is not
   focused or permission is refused — so a toast that says "Email copied!"
   unconditionally is a toast that lies. On failure the address is SELECTED
   instead, and the toast says what the visitor now has to do themselves. That
   is a real fallback rather than a consolation prize: the text is on screen
   and selectable, so Ctrl+C finishes the job. */
function selectEmailText(button) {
  if (typeof window === 'undefined' || typeof window.getSelection !== 'function') return false;
  const text = (button.querySelector && button.querySelector('.contact-email-text')) || button;
  try {
    const range = document.createRange();
    range.selectNodeContents(text);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    return true;
  } catch (_) {
    return false;
  }
}

function copyFailed(button, email) {
  const selected = selectEmailText(button);
  showToast(selected ? 'Press Ctrl+C to copy' : 'Copy it by hand: ' + email);
  return false;
}

/* Resolves true when the clipboard really took it and false on every degraded
   path — returned rather than swallowed so a test can tell the two apart. */
export function copyContactEmail(button, email) {
  const clip = (typeof navigator !== 'undefined' && navigator.clipboard) || null;
  if (!clip || typeof clip.writeText !== 'function') {
    return Promise.resolve(copyFailed(button, email));
  }
  return Promise.resolve()
    .then(() => clip.writeText(email))
    .then(() => { showToast('Email copied!'); return true; })
    .catch(() => copyFailed(button, email));
}

/* A real <button>, so Enter and Space come from the platform rather than from
   a keydown handler — which is the reason it is a button and not an
   <a href="#">. The listener is on the element itself, so it is discarded with
   the document and needs no _pushTeardown (same as the filter chips). */
export function initContactCopy() {
  if (typeof document === 'undefined') return;
  const button = document.querySelector('.contact-copy');
  if (!button) return;
  const email = button.getAttribute('data-email') || '';
  if (!email) return;
  button.addEventListener('click', () => { copyContactEmail(button, email); });
}

/* Publication items — data source: PUBLICATIONS (data/publications.js).
   Tests pass a mock array as the first argument. */
function renderPublications(publications) {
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
function renderProjectCard(project, i, opts) {
  return projectCardHtml(project, i, opts);
}

function renderProjects(projects) {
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
function wireProjectFilter(root) {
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

/* Footer year. The HTML bakes the year current at authoring time so a no-JS
   visitor never sees an empty "©  Stefano Masneri"; this only refreshes it. */
function setFooterYear() {
  const el = document.getElementById('footer-year');
  if (el) el.textContent = new Date().getFullYear();
}

/* ═══════════════════════════════════════════════════════════
   CURRICULUM VITAE — TIMELINE RENDERING
   Tests pass mocked career/education arrays as arguments.

   The markup itself lives in js/render-page.js, which generate-cards also
   imports — cv.html now ships the timeline server-rendered, and re-rendering
   it here from the same builder is what keeps the two from drifting.
   ═══════════════════════════════════════════════════════════ */
function renderCV(career, education) {
  if (typeof document === 'undefined') return;
  const timeline = document.getElementById('cv-timeline');
  if (!timeline) return;
  timeline.innerHTML = cvTimelineLines(career, education).join('\n');
}

/* ═══════════════════════════════════════════════════════════
   CURRICULUM VITAE — SKILLS PANELS
   Tests pass a mocked CV_SKILLS object as the first argument.
   ═══════════════════════════════════════════════════════════ */
function renderSkills(skills) {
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
function wireLinksFilter(container) {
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

/* Run destroy() on every disposable when the page is being torn down.
   Wired to `pagehide` because it is the most reliable signal for a real
   unload. visibilitychange would be too aggressive — it fires on tab
   switches, where we want the canvases to resume rather than disappear.

   `event.persisted` is the part that matters, and skipping the check was a
   bug. When the browser puts the page into the back/forward cache it fires
   `pagehide` with persisted = true, and the document is then frozen *intact*:
   Back restores it as it stood, with no reload, no DOMContentLoaded and no
   re-init. Tearing down on that event meant Back returned a page whose hero
   canvas, navbar, ⌘K palette, mobile menu, back-to-top and scroll reveal had
   all been destroyed with nothing left to rebuild them — "open a link, come
   back, and it doesn't work any more". Chrome has done this for same-site
   navigations since 96, Safari far longer.

   A frozen page is not a leak. Its rAF loops are paused by the browser and
   resume on restore, its listeners are exactly what makes the restore work,
   and if the entry is evicted instead of restored the whole document is
   discarded wholesale. So on a persisted pagehide the correct action is
   nothing at all. */
export function initLifecycleCleanup(disposables) {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  let disposed = false;
  const cleanup = (event) => {
    if (event && event.persisted) return;
    if (disposed) return;
    disposed = true;
    for (const d of disposables) {
      if (!d || typeof d.destroy !== 'function') continue;
      try { d.destroy(); } catch (_) { /* swallow — page is going away */ }
    }
  };
  window.addEventListener('pagehide', cleanup);
}

/* Test surface — ES module exports.
   UI behaviours (js/ui.js) and DOM animations (js/animations.js) are
   re-exported here so the test suite can keep importing them from
   ../js/main.js.

   The Three.js-backed classes (Globe3D, GlobeFallback2D) and the hero
   (ReceptiveField) are intentionally NOT re-exported here: doing so would
   static-link them back into the main chunk of every page. Tests import them
   from their source modules instead. */
export {
  formatIsoDate,
  renderPublications,
  renderProjects,
  renderProjectCard,
  renderCV,
  renderSkills,
  setFooterYear,
  initNavbar,
  initMobileMenu,
  initBackToTop,
  initCommandPalette,
  initScrollReveal,
  initCounters,
  animateCounter,
  initCmdTriggerHint,
};

/* ═══════════════════════════════════════════════════════════
   INIT — runs when DOM is ready
   ═══════════════════════════════════════════════════════════ */
if (typeof document !== 'undefined') {
  /* Catch unhandled promise rejections (e.g. failed fetches, WebGL errors) */
  if (typeof window !== 'undefined') {
    window.addEventListener('unhandledrejection', (e) => {
      console.error('[Unhandled rejection]', e.reason);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {

  /* Every section below is server-rendered into the HTML by generate-cards,
     and test/generate-cards.test.mjs holds that markup to the same builders.
     So a section that arrives filled is adopted as it is: re-rendering it
     replaced the served nodes with identical ones at opacity 0, which on a
     slow connection was a visible blink (shown, gone, faded in again), moved
     LCP to the copy and fetched data nothing needed (test/e2e/ssr-adopt).
     The client render remains only for a section that arrives empty. */
  const served = (el) => el && el.childElementCount > 0;
  const pubList = document.getElementById('publications-list');
  if (pubList && !served(pubList)) {
    import('../data/publications.js').then(({ PUBLICATIONS }) => {
      renderPublications(PUBLICATIONS);
      revealNewContent(pubList);
    });
  }
  const projGrid = document.getElementById('projects-grid');
  if (projGrid && served(projGrid)) {
    initProjectFilter();
  } else if (projGrid) {
    import('../data/projects.js').then(({ PROJECTS }) => {
      renderProjects(PROJECTS);
      revealNewContent(projGrid);
      /* After the render, so the chips filter the cards that are actually
         on the page. */
      initProjectFilter();
    });
  }
  if (projGrid) {
    /* Pack the cards under each other (a few hundred bytes, only where
       there are cards). Observes the grid, so it follows the re-render. */
    import('./masonry.js').then(({ initMasonry }) => {
      _disposables.push(initMasonry(projGrid));
    });
  }
  /* The homepage carousel (#projects-carousel, index.html only). Both modules
     are dynamic, behind the element check, so no other page fetches the
     canvas code or the project data for it. generate-cards has already put
     every project in the element as plain cards; the carousel replaces them
     with itself, built from the same data, so a visitor without JavaScript
     keeps a working row of links. */
  const projCarousel = document.getElementById('projects-carousel');
  if (projCarousel) {
    Promise.all([import('../data/projects.js'), import('./cylinder-carousel.js')])
      .then(([{ PROJECTS }, { CylinderCarousel }]) => {
        /* The canvas is shorter than the cards it replaces, so a jump to an
           anchor below it that is still in flight would overshoot. */
        const carousel = keepAnchor(() => new CylinderCarousel(projCarousel, carouselItems(PROJECTS)));
        _disposables.push({ destroy: () => carousel.destroy() });
      });
  }
  const cvTimeline = document.getElementById('cv-timeline');
  const cvSkills = document.getElementById('cv-skills');
  if ((cvTimeline && !served(cvTimeline)) || (cvSkills && !served(cvSkills))) {
    import('../data/cv.js').then(({ CV_CAREER, CV_EDUCATION, CV_SKILLS }) => {
      renderCV(CV_CAREER, CV_EDUCATION);
      renderSkills(CV_SKILLS);
      revealNewContent(cvTimeline);
      revealNewContent(cvSkills);
    });
  }
  setFooterYear();

  /* Each disposable below is recorded so a single pagehide handler at the end
     of init can release every WebGL context, RAF loop, observer, and event
     listener in one go (avoids leaks when bfcache evicts the page or the user
     reloads). The chrome inits (navbar / mobile menu / command palette /
     back-to-top) return a teardown fn that removes their document/window-level
     listeners + observers; the pointer/parallax enhancers do too, and the
     WebGL/Canvas instances expose destroy() — initLifecycleCleanup() handles
     both shapes. */
  const _disposables = [];
  const _pushTeardown = (fn) => { if (typeof fn === 'function') _disposables.push({ destroy: fn }); };

  /* UI behaviours */
  _pushTeardown(initNavbar());
  _pushTeardown(initMobileMenu());
  initContactCopy();
  _pushTeardown(initBackToTop());
  _pushTeardown(initCommandPalette());
  _pushTeardown(initPaperTips());
  initCmdTriggerHint();
  initTaglineReveal();

  /* Scroll reveals (must come after content injection) */
  _pushTeardown(initScrollReveal());
  _pushTeardown(initCounters());

  /* The reading-progress bar used to be initialised here. It is a
     scroll-progress timeline in css/styles.css now — off the main thread, and
     with nothing to tear down on pagehide. */

  /* The favicon is static markup now — nothing to initialise.

     initAnimatedFavicon() used to run here: it drew a capital "S" in JetBrains
     Mono onto a 64px canvas, waited for document.fonts.ready, and wrote the
     PNG data URL over the first link[rel="icon"]. It was deleted because it
     could only ever disagree with the icon set the rest of the site ships.

     Every static artefact — public/favicon.svg, the inline data: URI in each
     page's theme block, favicon.ico, the four PNGs and the maskable pair —
     draws "SM" in Georgia, all of them regenerated from the active palette by
     generate-theme / generate-favicons. The canvas drew a different letter in
     a different face, so on any JS-enabled visit the tab disagreed with the
     bookmark, the PWA icon and the OS icon. Worse, it imported the dark THEME
     statically rather than resolving getTheme(), and never listened for
     theme changes: light mode kept the dark square, and switching palette left
     it on the old accent. That is why the light variant's faviconBg/faviconFg
     existed in js/theme.js with no consumer at all.

     Deleting it costs nothing visible — the SVG favicon it was overwriting is
     the correct, palette-aware icon — and removes a toDataURL PNG encode plus
     a document.fonts.ready wait from every page load. */

  /* ── Hero: the name as a pixel grid ──────────────────────────────────────
     js/hero-grid.js draws the <h1> as a grid of cells in black and white and,
     every few seconds, tears a few bands of it sideways like broadcast static.
     It replaced the receptive-field hero, which replaced three renderers (the
     CNN pipeline, the narrow-viewport kernel scan and the WebGL noise
     gradient) and the breakpoint swap between them: one scene for every
     viewport.

     Built straight away rather than at idle time: the chunk is a few KB of
     arithmetic and the box it paints into is reserved by CSS, so the sooner it
     lands the shorter the moment the plain <h1> shows in its place. Reduced
     motion still gets the picture — only the bursts are skipped. */
  const heroEl = document.getElementById('hero');
  if (heroEl && document.getElementById('field-canvas')) {
    import('./hero-grid.js').then(({ HeroGrid }) => {
      _disposables.push(new HeroGrid(heroEl, () => heroEl.classList.add('is-drawn')));
    });
  }

  /* ── The TV intro: the hero on a 1960s television, zoomed into on scroll ──
     js/tv-intro.js. Desktop and tablet with motion allowed only; the module
     (and its stylesheet and the room photograph) is never fetched elsewhere.
     The query is repeated here so a phone does not download the chunk just to
     learn it is not wanted. */
  if (heroEl && matchMedia('(min-width: 768px) and (prefers-reduced-motion: no-preference) and (forced-colors: none)').matches) {
    import('./tv-intro.js').then(({ TvIntro }) => { _disposables.push(new TvIntro(heroEl)); });
  }

  /* A sideways swipe over the timeline and the pans scrolls the page rather
     than going back a page (js/sideways-wheel.js). Desktop with motion only,
     where those screens are pinned; the module checks that per event. */
  if (document.querySelector('.edit-pin') && matchMedia('(min-width: 1100px) and (prefers-reduced-motion: no-preference)').matches) {
    import('./sideways-wheel.js').then(({ initSidewaysWheel }) => _pushTeardown(initSidewaysWheel()));
  }

  /* Lazy-init helper: build a heavy WebGL/Canvas component only when its
     canvas is about to enter the viewport. The maps live in the #places
     section near the bottom of the page — eagerly building the globe costs a
     Three.js download and a scene with stars/grids/pins the user does not
     see until they scroll there. */
  /* The observer is registered for teardown, not just disconnected on hit.
     It used to be the one observer in this file with no path to
     _pushTeardown: it disconnects itself when the canvas arrives, but a
     visitor who never scrolls that far leaves it live. That is the leak the pagehide rule exists to prevent —
     "any new init that adds a document/window listener or observer must
     return a teardown and be _pushTeardown-ed" — and this one had quietly
     opted out. Disconnecting twice is a no-op, so the self-disconnect on hit
     stays as well. */
  const _lazyOnViewport = (canvas, build) => {
    if (!canvas) return;
    if (typeof IntersectionObserver === 'undefined') { build(); return; }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          io.disconnect();
          build();
          return;
        }
      }
    }, { rootMargin: '300px 0px' });
    io.observe(canvas);
    _pushTeardown(() => io.disconnect());
  };

  /* Three.js Globe. Built through a closure so a theme switch can rebuild it
     with the active palette
     (globe.js resolves colours from getTheme() per instance). */
  let globeCanvas = document.getElementById('globe-canvas');
  let globeInstance = null;
  /* Monotonic build token: rapid theme toggles can fire several async
     buildGlobe() chains; only the latest one is allowed to construct. */
  let globeBuildToken = 0;
  const buildGlobe = () => {
    const token = ++globeBuildToken;
    /* Dynamically imported (Three.js) and only when the globe nears the
       viewport — so Three.js downloads lazily, on scroll, not on load. */
    /* data/locations.js comes down here rather than at the top of the file:
       28 KB of pins that only travel.html has a canvas for. Importing it also
       sets globalThis.LOCATIONS, which is how Globe3D reads it
       from their constructor bodies. */
    return Promise.all([
      import('./globe.js'),
      import('../data/locations.js'),
    ]).then(([{ Globe3D, GlobeFallback2D }, { LOCATIONS }]) => {
      /* A newer build superseded this one (e.g. a theme switch landed while
         the Three.js chunk was in flight). Bail before constructing so we
         never overwrite the fresh globe with a stale one or leak an orphaned
         WebGL context. */
      if (token !== globeBuildToken) return;
      globeInstance = (prefersReducedMotion() || !hasWebGLSupport())
        ? new GlobeFallback2D(globeCanvas)
        : new Globe3D(globeCanvas);
      _disposables.push(globeInstance);
      /* The SR-accessible alternative to the canvas. It used to wait on a
         geocoding round-trip; coordinates are baked into data/locations.js at
         build time now, so the data is final the moment the module resolves. */
      const a11yList = document.getElementById('globe-a11y-list');
      if (a11yList) renderGlobeA11yList(a11yList, LOCATIONS);
    }).catch((err) => {
      /* The Three.js chunk failed to load — leave the globe unbuilt rather
         than throwing into the global unhandledrejection handler. The static
         a11y list still describes the locations for non-visual users. */
      if (typeof console !== 'undefined') console.warn('Globe build skipped:', err);
    });
  };
  if (globeCanvas) {
    _lazyOnViewport(globeCanvas, buildGlobe);
  }

  /* Travel chart tooltips (travel page only): a few hundred bytes the other
     pages never fetch. */
  const seaChart = document.querySelector('.sea-chart-svg');
  if (seaChart) {
    import('./sea-chart.js').then(({ initSeaChartTips }) => {
      _disposables.push(initSeaChartTips(seaChart));
    });
  }

  /* UNESCO World Heritage accordion (travel page only) — 20 KB of tree that
     the other 20 pages have no use for. */
  const unescoAccordion = document.getElementById('unesco-accordion');
  if (unescoAccordion && !served(unescoAccordion)) {
    import('../data/unesco.js').then(({ UNESCO }) => {
      renderUnescoAccordion(unescoAccordion, UNESCO);
      revealNewContent(unescoAccordion);
    });
  }

  /* Curated blogroll (links page only) */
  const linksGrid = document.getElementById('links-grid');
  if (linksGrid && served(linksGrid)) {
    wireLinksFilter(linksGrid);
  } else if (linksGrid) {
    import('../data/links.js').then(({ LINKS }) => {
      renderLinks(linksGrid, LINKS);
      revealNewContent(linksGrid);
    });
  }

  /* Interactive MNIST lab (projects/mnist-lenet.html only).
     Dynamically imported behind the element check, so the int8 weights
     (data/lenet-weights.js, ~44 KB gzip) and the forward pass never reach
     any other page. */
  const mnistLab = document.getElementById('mnist-lab');
  if (mnistLab) {
    import('./mnist-lab.js')
      .then(({ initMnistLab }) => initMnistLab(mnistLab))
      .then((lab) => { if (lab) _disposables.push(lab); })
      .catch((err) => {
        if (typeof console !== 'undefined') console.warn('MNIST lab failed to load:', err);
      });
  }

  initLifecycleCleanup(_disposables);

  });
}
