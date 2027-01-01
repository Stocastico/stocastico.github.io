/* Keep page-specific modules and data behind dynamic imports (see budget.e2e.mjs). */

import { prefersReducedMotion, hasWebGLSupport, fragmentTarget, keepAnchor } from './utils.js';

import {
  initScrollReveal,
  revealNewContent,
} from './animations.js';

import {
  initNavbar,
  initBackToTop,
  initCommandPalette,
  initTaglineReveal,
  initMobileMenu,
  initCmdTriggerHint,
  showToast,
  initPaperTips,
} from './ui.js';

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

/* Select the address for manual copying when clipboard access fails. */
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

export function initContactCopy() {
  if (typeof document === 'undefined') return;
  const button = document.querySelector('.contact-copy');
  if (!button) return;
  const email = button.getAttribute('data-email') || '';
  if (!email) return;
  const path = button.querySelector('.contact-copy-icon path');
  const original = path?.getAttribute('d');
  let reset;
  function showCopied(copied) {
    button.classList.toggle('is-copied', copied);
    if (original) path.setAttribute('d', copied ? 'M4 12 10 18 21 6' : original);
  }
  button.addEventListener('click', async () => {
    const copied = await copyContactEmail(button, email);
    clearTimeout(reset);
    showCopied(copied);
    if (copied) reset = setTimeout(() => showCopied(false), 1600);
  });
}

function setFooterYear() {
  const el = document.getElementById('footer-year');
  if (el) el.textContent = new Date().getFullYear();
}

/* Release everything when the page is unloaded, but not when it is frozen into
   the back/forward cache (`event.persisted`): Back restores that document as
   it stood, with no DOMContentLoaded, so what was destroyed would stay dead. */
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

/* Re-exported for the tests. The canvas classes are not: naming them here would
   link them into every page. */
export {
  formatIsoDate,
  setFooterYear,
  initNavbar,
  initMobileMenu,
  initBackToTop,
  initCommandPalette,
  initScrollReveal,
  initCmdTriggerHint,
};

if (typeof document !== 'undefined') {

  if (typeof window !== 'undefined') {
    window.addEventListener('unhandledrejection', (e) => {
      console.error('[Unhandled rejection]', e.reason);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {

  /* What initLifecycleCleanup() destroys. Anything that adds a document or
     window listener, or an observer, registers here. */
  const _disposables = [];
  const _pushTeardown = (fn) => { if (typeof fn === 'function') _disposables.push({ destroy: fn }); };

  /* Build something heavy only when its canvas is about to come into view. */
  const _lazyOnViewport = (canvas, build, margin = '300px 0px') => {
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
    }, { rootMargin: margin });
    io.observe(canvas);
    _pushTeardown(() => io.disconnect());
  };

  // Initial fragment navigation must settle after the intro and fonts have
  // changed the layout, not while the browser is still scrolling to it.
  const initialHash = location.hash;
  const initialTarget = fragmentTarget();
  const initialLoads = [];
  let restoreAnchor = !!document.getElementById('hero') && !!initialTarget &&
    initialTarget.id !== 'hero' && performance.getEntriesByType('navigation')[0]?.type === 'navigate';
  const interrupt = () => { restoreAnchor = false; };
  const gestures = ['pointerdown', 'wheel', 'touchstart', 'keydown'];
  let anchorHold;
  if (restoreAnchor) {
    for (const type of gestures) addEventListener(type, interrupt, { passive: true });
    /* As it changes, not only at the end: `load` can be seconds away, and a
       touch before it would leave the page on the wrong place. */
    if (typeof ResizeObserver === 'function') {
      anchorHold = new ResizeObserver(() => {
        if (restoreAnchor && location.hash === initialHash) keepAnchor(() => {});
      });
      anchorHold.observe(document.body);
    }
    _pushTeardown(() => {
      anchorHold?.disconnect();
      interrupt();
      for (const type of gestures) removeEventListener(type, interrupt);
    });
  }

  /* Reuse server-rendered nodes to avoid fetching data twice and restarting reveal animations. */
  const served = (el) => el && el.childElementCount > 0;
  const pubList = document.getElementById('publications-list');
  if (pubList && !served(pubList)) {
    Promise.all([import('../data/publications.js'), import('./page-sections.js')]).then(([{ PUBLICATIONS }, { renderPublications }]) => {
      renderPublications(PUBLICATIONS);
      revealNewContent(pubList);
    });
  }
  const projGrid = document.getElementById('projects-grid');
  if (projGrid && served(projGrid)) {
    import('./page-sections.js').then(({ initProjectFilter }) => initProjectFilter());
  } else if (projGrid) {
    Promise.all([import('../data/projects.js'), import('./page-sections.js')]).then(([{ PROJECTS }, { renderProjects, initProjectFilter }]) => {
      renderProjects(PROJECTS);
      revealNewContent(projGrid);

      initProjectFilter();
    });
  }
  if (projGrid) {

    import('./masonry.js').then(({ initMasonry }) => {
      _disposables.push(initMasonry(projGrid));
    });
  }
  /* Keep the scrollable server-rendered cards until the visitor approaches. */
  const projCarousel = document.getElementById('projects-carousel');
  const buildCarousel = () => {
    if (typeof ResizeObserver !== 'function' || typeof IntersectionObserver !== 'function') return;
    if (!document.createElement('canvas').getContext('2d')) return;
    return Promise.all([import('../data/projects.js'), import('./cylinder-carousel.js'), import('./render-cards.js')])
      .then(([{ PROJECTS }, { CylinderCarousel, holdPlace }, { carouselItems, homeProjects }]) => {
        // Never replace a row the visitor has already begun to use.
        if (projCarousel.contains(document.activeElement) || Math.abs(projCarousel.scrollLeft) > 1) return;
        const build = () => {
          projCarousel.classList.add('cyl-replacing');
          void projCarousel.offsetWidth; // commit the scroller's final overflow before the swap
          try { return new CylinderCarousel(projCarousel, carouselItems(homeProjects(PROJECTS))); }
          finally { projCarousel.classList.remove('cyl-replacing'); }
        };
        _pushTeardown(holdPlace(projCarousel));
        const target = fragmentTarget();
        const rect = target && target.getBoundingClientRect();
        // Preserve an active anchor, not a stale hash the reader has left behind.
        const carousel = rect && rect.top < innerHeight && rect.bottom > 0 ? keepAnchor(build) : build();
        _disposables.push(carousel);
      }).catch((err) => console.warn('Project carousel skipped:', err));
  };
  if (projCarousel && restoreAnchor && initialTarget.id === 'projects') initialLoads.push(buildCarousel());
  else _lazyOnViewport(projCarousel, buildCarousel, '600px 0px');
  const cvTimeline = document.getElementById('cv-timeline');
  const cvSkills = document.getElementById('cv-skills');
  if ((cvTimeline && !served(cvTimeline)) || (cvSkills && !served(cvSkills))) {
    Promise.all([import('../data/cv.js'), import('./page-sections.js')]).then(([{ CV_CAREER, CV_EDUCATION, CV_SKILLS }, { renderCV, renderSkills }]) => {
      renderCV(CV_CAREER, CV_EDUCATION);
      renderSkills(CV_SKILLS);
      revealNewContent(cvTimeline);
      revealNewContent(cvSkills);
    });
  }
  setFooterYear();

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

  const heroEl = document.getElementById('hero');
  const tvWanted = !!heroEl && matchMedia('(min-width: 768px) and (prefers-reduced-motion: no-preference) and (forced-colors: none)').matches;
  /* The intro plays once a visit. Coming back to the homepage in the same tab,
     the name is there at once and so is the navbar; a link home lands on the
     hero with the TV above it, while a reload or Back stays where it was. */
  if (heroEl) {
    try {
      if (sessionStorage.getItem('intro') === 'seen') {
        heroEl.dataset.intro = 'seen';
        document.documentElement.classList.add('intro-seen');
        const nav = performance.getEntriesByType('navigation')[0]?.type;
        if (nav === 'navigate' && /^(#hero)?$/.test(location.hash)) document.documentElement.classList.add('intro-land');
      }
      sessionStorage.setItem('intro', 'seen');
    } catch (_) { /* storage blocked: the full intro every time */ }
  }
  /* On the TV the name's snow waits for the room to be on screen. */
  if (tvWanted) heroEl.dataset.hold = 'tv';
  // Rotating a phone can trigger the desktop wait styles without loading the TV.
  else if (heroEl) document.documentElement.classList.add('tv-fallback');
  if (heroEl && document.getElementById('field-canvas')) {
    initialLoads.push(import('./hero-grid.js').then(({ HeroGrid }) => {
      _disposables.push(new HeroGrid(heroEl, () => heroEl.classList.add('is-drawn')));
    }));
  }

  if (tvWanted) {
    initialLoads.push(import('./tv-intro.js').then(({ TvIntro }) => { _disposables.push(new TvIntro(heroEl)); }).catch(() => {
      document.documentElement.classList.add('tv-fallback');
      heroEl.dataset.tvReady = '1';
      heroEl.dispatchEvent(new Event('tv:ready'));
    }));
  }

  /* A sideways swipe over the timeline scrolls the page rather
     than going back a page (js/sideways-wheel.js). Desktop with motion only,
     where that screen is pinned; the module checks that per event. */
  if (document.querySelector('.edit-pin') && matchMedia('(min-width: 1100px) and (prefers-reduced-motion: no-preference)').matches) {
    import('./sideways-wheel.js').then(({ initSidewaysWheel }) => _pushTeardown(initSidewaysWheel()));
  }

  const editPin = document.querySelector('.edit-pin');
  if (editPin && matchMedia('(min-width: 1100px) and (prefers-reduced-motion: no-preference)').matches
      && typeof CSS !== 'undefined' && CSS.supports?.('animation-timeline: view()')) {
    initialLoads.push(import('./career-playhead.js').then(({ initCareerPlayhead }) => _pushTeardown(initCareerPlayhead(editPin))));
  }

  if (restoreAnchor) {
    const loaded = document.readyState === 'complete' ? Promise.resolve() :
      new Promise(resolve => addEventListener('load', resolve, { once: true }));
    Promise.allSettled([...initialLoads, loaded, document.fonts?.ready]).then(() => {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (restoreAnchor && location.hash === initialHash) keepAnchor(() => {});
        for (const type of gestures) removeEventListener(type, interrupt);
        anchorHold?.disconnect();
        restoreAnchor = false;
      }));
    });
  }

  /* Use the 2D globe for reduced motion or when WebGL is unavailable. */
  const globeCanvas = document.getElementById('globe-canvas');
  const buildGlobe = () => Promise.all([
    import('./globe.js'),
    import('../data/locations.js'),
    import('./page-sections.js'),
  ]).then(([{ Globe3D, GlobeFallback2D }, { LOCATIONS }, { renderGlobeA11yList }]) => {
    const Globe = prefersReducedMotion() || !hasWebGLSupport() ? GlobeFallback2D : Globe3D;
    _disposables.push(new Globe(globeCanvas));
    const a11yList = document.getElementById('globe-a11y-list');
    if (a11yList) renderGlobeA11yList(a11yList, LOCATIONS);
  }).catch((err) => { console.warn('Globe build skipped:', err); });
  if (globeCanvas) {
    globeCanvas.addEventListener('pointerdown', () => globeCanvas.classList.add('globe-explored'), { once: true });
    _lazyOnViewport(globeCanvas, buildGlobe);
  }

  const seaChart = document.querySelector('.sea-chart-svg');
  if (seaChart) {
    import('./sea-chart.js').then(({ initSeaChartTips }) => {
      _disposables.push(initSeaChartTips(seaChart));
    });
  }

  const unescoAccordion = document.getElementById('unesco-accordion');
  if (unescoAccordion && !served(unescoAccordion)) {
    Promise.all([import('../data/unesco.js'), import('./page-sections.js')]).then(([{ UNESCO }, { renderUnescoAccordion }]) => {
      renderUnescoAccordion(unescoAccordion, UNESCO);
      revealNewContent(unescoAccordion);
    });
  }

  const linksGrid = document.getElementById('links-grid');
  if (linksGrid && served(linksGrid)) {
    import('./page-sections.js').then(({ wireLinksFilter }) => wireLinksFilter(linksGrid));
  } else if (linksGrid) {
    Promise.all([import('../data/links.js'), import('./page-sections.js')]).then(([{ LINKS }, { renderLinks }]) => {
      renderLinks(linksGrid, LINKS);
      revealNewContent(linksGrid);
    });
  }

  const mnistLab = document.getElementById('mnist-lab');
  if (mnistLab) {
    import('./mnist-lab.js')
      .then(({ initMnistLab }) => initMnistLab(mnistLab))
      .then((lab) => { if (lab) _disposables.push(lab); })
      .catch((err) => {
        if (typeof console !== 'undefined') console.warn('MNIST lab failed to load:', err);
      });
  }

  /* 404 only: the colour bars change channel on 1-7 (js/no-signal.js). */
  const errorBars = document.querySelector('.error-bars');
  if (errorBars) {
    import('./no-signal.js').then(({ initNoSignal }) => {
      _pushTeardown(initNoSignal(errorBars, { reduced: prefersReducedMotion() }));
    });
  }

  initLifecycleCleanup(_disposables);

  });
}
