# CLAUDE.md

Personal website of Stefano Masneri, `stefanomasneri.com`: vanilla ES modules bundled by Vite,
no framework, deployed to GitHub Pages from `main`.

This file holds what the code cannot say by itself: the rules, the order of the generators, and the
traps that have already cost a bug. **Say what is true now, in the present tense, in as few words as
possible. No history: that is what `git log` is for** (`git log --follow -p CLAUDE.md` has the old
long version). When a fact here changes, edit the line; do not append another. README is the map,
`docs/` the reference (`DATA-FORMATS`, `TESTING`, `DEPLOYMENT`, `project-template`).

## The idea, and what it asks of a change

The site is an **editing suite**: SMPTE colour bars, a career drawn as a timeline, papers as its
audio track, projects as clips, pages that cut to one another. A new thing should come from that
material or be plain.

- **Not every page the same.** A project page opens by what its picture is (`opening`), Publications
  opens on the papers waveform, Links is a listing. Do not fall back to a grid of identical cards.
- **One grid.** Same left edge, same title size per kind of page, no text cut off, at every width:
  `test/e2e/consistency.e2e.mjs`.
- **One showpiece per screen.** No ornament that needs explaining. Hidden switches on the TV were
  tried and removed.
- **Page text is English**, sentence case. The two dataviz pieces are in other languages and say so.
- One palette, one dark theme, no picker.

## Commands

```bash
npm run dev            # source, unbundled
npm run build          # dist/
npm test               # static + unit, ~8 s, no browser. Must leave `git status` unchanged
npm run test:e2e       # builds, then Chromium over dist/ (several minutes)
npm run screenshots    # main pages at 1440, 768, 390 → screenshots/ (gitignored)
npm run <generator> -- --help
```

The browser suite reads `dist/`: build first, and never rebuild while it runs. For one area,
`node --test --test-name-pattern="pans" test/e2e/content.e2e.mjs`.

## Workflow

1. Red test first, then the change, then `npm test`.
2. **A CSS or layout change needs a picture**: look at 390, 768 and 1440. Several shipped bugs were
   visible in a screenshot while every assertion passed.
3. Never hand-edit a generated file or a `<!-- generated:… -->` / `theme:` / `world-map:` block.
   A drift test fails and names the command.
4. **A new generator comes with a drift guard in the same commit**, seen red once. It must do
   nothing when imported (`if (… import.meta.url …) main()`): tests import it.
5. `npm test` globs `test/*.test.{js,mjs}`; do not list files. Never `skip` on a missing artefact:
   what needs `dist/` goes in `test/e2e/build-output.e2e.mjs`.

| After editing | Run |
|---|---|
| `data/cv.yaml` | `generate-cv`, `generate-cards`; `generate-sea-chart` if `places:` or a job changed |
| `data/locations.yaml` | `generate-locations`, `generate-sea-chart`; for a new country also `generate-countries --refresh`, `generate-world-map` |
| `data/countries.yaml` | `generate-countries`, `generate-world-map`, `generate-cards` |
| `data/unesco.yaml`, `data/links.yaml` | its own generator, then `generate-cards` |
| `data/projects.js` | `generate-thumbs`, `generate-cards`, `generate-project-og`, `generate-llms`, `generate-feed`, `generate-sitemap`; and the `ItemList` in `projects.html` by hand |
| `data/publications.js` | `generate-cards`, `generate-llms` |
| `data/palettes.yaml` | `generate-theme`, `generate-favicons`, `generate-thumbs`, `generate-project-og`, `generate-og`, `generate-mnist-og` |
| `now.html` | change its "Last updated" date (the archive is keyed on it), `archive-now`, `generate-feed` |
| a page added or removed | `generate-analytics`, `generate-speculation-rules`, `generate-sitemap`, `generate-llms`; projects also `generate-project-jsonld` |
| after `train-cnn` (slow, by hand) | `generate-lenet-weights`, `generate-mnist-og` |
| **always last** if an inline script changed | `generate-csp-meta` (the CSP hashes each one) |

## Where things are

```
*.html, projects/*.html   pages; the lists in them are baked by generate-cards
js/main.js                entry of every page: shared behaviour, then one dynamic import per gate
js/ui.js, animations.js   navbar, ⌘K, toast · scroll reveal
js/render-*.js            pure HTML builders, shared by generate-cards and the client fallback
js/hero-grid.js           the hero · tv-intro.js + tv-scene.js, tv-frame.js the TV around it
js/cylinder-carousel.js   projects carousel · cylinder.js its maths
js/career-playhead.js     timeline playhead · sideways-wheel.js, pan-settle.js the pans
js/globe.js, sea-chart.js travel page · mnist-lab.js, lenet.js, mnist-preprocess.js the MNIST page
scripts/lib/              build-only builders: career-edit, pub-wave, project-chrome
css/styles.css            shared · css/{project,links,publications,tv-intro,career-playhead}.css per page
data/*.yaml → data/*.js   source → generated. projects.js and publications.js are edited directly
drafts/                   sources that are not deployed (project Markdown, diagrams)
```

`js/` and `data/` are ESM; older scripts and their tests are CJS.

## Rules that hold everywhere

**Weight.** `main-*.js` ≤ 10 KB and `main-*.css` ≤ 18 KB gzip (`budget.e2e.mjs`); the CSS is close to
its ceiling. What serves one page is a dynamic `import()` behind an element check in `main.js`, never
a static import; the same for every `data/*.js`, so renderers take data as a required argument. Its
styles go in that page's own CSS file (unlayered, so it wins over `styles.css`).

**Served HTML is the page.** Lists are in the HTML for crawlers and no-JS visitors, and the client
adopts them; it renders only a section that arrives empty. Re-rendering makes them blink.

**Reveal.** `[data-animate]` is `opacity: 0` until `initScrollReveal()` sees it, so anything missed is
invisible with no error. Content injected later must call `revealNewContent(container)`. Never use
`content-visibility: auto` on these sections. What waits on an animation needs a print reset too.

**Teardown.** An init that adds a document or window listener, or an observer, returns a teardown and
is registered with `_pushTeardown`. Nothing is destroyed on a `pagehide` with `persisted: true`: Back
restores that page as it stood.

**Height above an anchor.** Anything that changes it after load goes through `keepAnchor()`
(`js/utils.js`), or a jump lands in the wrong place.

**Fallbacks.** Every effect has a still version under `prefers-reduced-motion`, without JavaScript, in
forced colours and in print. The print and forced-colours blocks sit outside `@layer` because the
palette does. Baseline target is 2026; anything newer degrades to a working page.

**Colour.** Only from `data/palettes.yaml`, as `var(--*)` or `THEME`. Text under 24px uses
`--accent-text` / `--accent2-text`, never `--accent` (3:1 only); on an accent fill, `--on-accent`.
Never fade text with `opacity`: the contrast test cannot see it.

**Type.** Archivo is display (62% wide, 800) and UI; JetBrains Mono only for data (years, numbers,
keys, code); Source Serif 4 for prose. The body is serif, so new chrome must ask for `--font-ui`. No
uppercase labels, no gradient text. No external fonts.

**Shape.** `--container` is the content width and the gutter sits outside it. Corners: `--r-sm`
controls, `--r-md` surfaces, `--r-lg` the ⌘K dialog. No pills, no lift, no glow.

**Overflow.** `html` clips, so `scrollWidth` never shows an overflow. Ask each element whether it is
inside the viewport. The navbar holds eight links and turns into a burger at 1024px (paired with a
`min-width: 1025px`): adding one means measuring again.

**Headings.** One `h1`, no skipped rank (`html-quality.test.mjs`; axe does not check it).

**Privacy.** No cookies, no third-party script. The one external request is the GoatCounter image.
`prerender` stays limited to `/projects/*`, because it loads that image; the rest is `prefetch`.

## The homepage

TV → hero → About → **right** → "The story so far" → timeline → "Selected work" → **right** →
carousel → Places → **right** → Contact → sign-off. Everything else is down. All of it needs
≥1100px, 600px of height, motion and scroll timelines; otherwise it is a normal page.

- **Hero.** The `<h1>` is painted first and the canvas replaces it at the same size and baseline. The
  size is `100cqw / K`, K being the line's advance in em: another face, weight or stretch changes K,
  and the alignment test says so. Bursts are timers, none under reduced motion.
- **TV** (≥768px). It shows the real `#hero`, moved and scaled, not a picture. `tvFrame()` is pure.
  The room is one photograph (plus a sharper close-up of the set, for the zoom), and the hero is laid on its set's glass by a homography that
  straightens with the zoom; `js/tv-scene.js` says how to replace it. It is preloaded and the snow waits for it (`data-hold="tv"`). It plays
  once a visit (`sessionStorage.intro`): after that there is no snow, and Home and back-to-top go to the
  hero, with the TV above for whoever scrolls up (`data-home-top`). A reload stays where it was.
- **Pans.** Pure CSS. The outgoing stage is sticky; the incoming pin is pulled up over its hold, and
  one view timeline on the incoming pin drives both. The run is `--pan-run` (50svh), and
  `pan-settle.js` carries a scroll that stops inside one to its end.
  - The inset (`block 0`) is written inside the `view-timeline` shorthand, or `scroll-padding` starts
    the move early.
  - The outgoing stage is `z-index: 1`, the incoming 2, or the held screen cannot be clicked.
    `.tv-pin` is 0 and `#about` has none: a z-index there buries the next title card.
  - Focus inside a stage stops its translate, never its pin.
  - `#career` and `#contact` have no top padding and are `flow-root`.
  - The holds are `--tv-hold` (hero), `--about-hold` and `--story-hold`: shorter and a quick scroll goes
    past, longer and the page reads as stuck. A held screen must fit from 600px of height up.
- **Timeline** (`scripts/lib/career-edit.mjs`). "Now" is the end of the last year in the data, not
  today, so the HTML does not go stale. `--edit-rows` is generated. Work projects only; one with no
  page goes in `timeline_projects:` in the CV. `places:` is where he lived, not where the employer
  was. A long name takes a `short:`. Under 1100px it is swiped, starts at the present (the scroller
  is `rtl`) and is wide enough that every clip shows its name.
- **Carousel.** The bend depends on screen x only, and the centre card is flat. The link over the
  centre card needs `draggable="false"`. It fits its own height into the held screen and re-fits when
  the caption changes. Autoplay stays off (WCAG 2.2.2). Every project: `LEAD_PROJECT`
  (`js/render-cards.js`) opens it, the rest newest first.
- **World map** is the one full-bleed figure. Its paths are relative and simplified to 0.1°; coarser
  shows against the full-detail countries.

## The other pages

- **Projects.** `opening` in `data/projects.js` is required for a page with a viewer: `wide`, `rail`,
  `sheet` or `slate` (`scripts/lib/project-chrome.mjs` says when). `client`, `team`, `stack` and
  `outcome` appear on the slate once filled with real facts; never invent them. `kind` is required
  too, and only `personal` is marked. The two dataviz entries live in other repositories: no `bg`,
  a `thumb`, a root-relative `url`.
- **Diagrams** are inline SVG drawn with `var(--*)`, from `drafts/diagrams/`. Never `<img>`, never a
  raster export.
- **MNIST.** `js/lenet.js` is the only forward pass, shared by training and page. Digits are centred
  by mass on 14.5, not 14. `test/fixtures/real-digits.json` is held out: never train on it. Its title
  is small on purpose, so the canvas is on the first screen.
- **Travel.** The chart is a static SVG with no colours in it. `CHART_BOUNDS` (`js/utils.js`) is the
  frame both the chart and the globe use: what is inside is hidden on the globe. Places only, no
  employers. The route draws itself once on opening, never with the scroll: on a phone that takes the
  chart off the screen. The globe's key names the homes only.
- **Now.** What changes goes in `.now-update`, which is what `archive-now` copies.
- **Contact.** The address lives in `js/contact.js` alone. A toast says "copied" only if it was.
- **Card thumbnails** stay in `public/img/thumbs/`: under `img/` the build renames them and the client
  cannot find them. `img/` is deployed only where a page names it.
- **Titles.** ` — Stefano Masneri` on project pages, ` | Stefano Masneri` elsewhere.
- **Every page** carries the ⌘K overlay (root-absolute links), the feed link, the `theme:start` block,
  the CSP, the pixel and the footer licence line.

## Licences and automation

Code is MIT (`LICENSE`, kept to the exact text). Prose and curated data are CC BY 4.0
(`LICENSE-CONTENT.md`), except the fonts, map data, publication metadata, photo and PDFs.
Every pull request runs both suites; pushing to `main` runs them again and deploys. `check-links`
runs monthly and opens an issue: never make it a gate.
