# stocastico.github.io

Personal website of **Stefano Masneri** — Senior AI Engineer in San Sebastián, Spain.
Live at **[stefanomasneri.com](https://stefanomasneri.com/)**, served by GitHub Pages from this repository.

No framework. Vanilla HTML, CSS and ES modules, bundled by Vite as a multi-page app. Every page is
server-rendered static HTML that reads without JavaScript; the JS is enhancement.

```bash
npm install
npm run dev      # Vite dev server with HMR
npm run build    # → dist/
npm test         # static suite, ~3s
```

Requires Node `^20.19 || >=22.12` (the range Vite 8 needs). CI runs 24.

---

## How it works

Three ideas explain most of the repository.

**Content lives in data files, not markup.** The CV, travel pins, blogroll, UNESCO list, projects and
publications are YAML or ESM data. A generator turns each into a `data/*.js` module and, where it
matters, bakes the result straight into the HTML — so crawlers and no-JS visitors get real content,
not an empty `<div>`. Every generated artefact has a drift test that fails if you edit the source and
forget to re-run its generator.

**One palette drives every colour.** `data/palettes.yaml` has one `active:` key. `npm run generate-theme`
rewrites the CSS custom properties, `js/theme.js`, the `<meta theme-color>` on every page, the inline
favicon and the manifest. CSS reads `var(--*)`; the globe's shaders and the Canvas modules import `THEME`.
There is one palette and one theme (dark): no picker, no light/dark toggle — see CLAUDE.md for why.

**Push to `main` deploys.** `.github/workflows/deploy.yml` runs both test suites, builds, and publishes
to Pages. There is no release step — the deploy is the release. Pull requests run both suites too.

The homepage ships no framework and no ML runtime: the hero is Canvas2D, and Three.js (the globe)
loads only on the travel page.

## Layout

```text
├── *.html              8 top-level pages (home, cv, projects, publications, travel, links, now, 404)
├── projects/           13 project detail pages (two more projects live in their own repos)
├── css/                styles.css (@layer, nesting, oklch), tv-intro.css, self-hosted fonts.css
├── js/                 ESM. main.js is the small shared entry; page-sections.js, ui.js,
│                       animations.js and the heavier behaviours (hero-grid, tv-intro,
│                       cylinder-carousel, globe, sea-chart, mnist-lab, masonry)
│                       load lazily, only on the pages that use them
├── data/               YAML sources of truth + their generated .js modules
├── scripts/            the generators (all support --help and --dry-run)
├── test/               static suite; test/e2e/ is the Playwright suite
├── drafts/             Markdown and diagram sources for project pages (not deployed)
├── now-archive/        one Markdown file per version of /now (not deployed)
├── public/             copied verbatim to dist/ (sitemap, robots, llms.txt, feed.xml, CNAME, icons)
└── docs/               deeper reference + the CV and thesis PDFs
```

## Editing content

Edit the source on the left, run the command on the right. The drift tests will tell you if you forget.

| To change | Edit | Then run |
|---|---|---|
| Career, education, skills, places lived, timeline clip names (`short:`) and work with no page yet (`timeline_projects:`) | `data/cv.yaml` | `generate-cv`, then `generate-cards` and `generate-sea-chart` |
| Projects | `data/projects.js` | `generate-thumbs` (if a `bg` changed), `generate-cards`, `generate-llms`, `generate-feed` |
| Publications | `data/publications.js` | `generate-cards` |
| Globe pins and trips | `data/locations.yaml` | `generate-locations`, then `generate-sea-chart` |
| Homepage world map | `data/countries.yaml` | `generate-countries`, then `generate-world-map` |
| UNESCO accordion | `data/unesco.yaml` | `generate-unesco`, then `generate-cards` |
| Blogroll | `data/links.yaml` | `generate-links`, then `generate-cards` |
| Colour palette | `data/palettes.yaml` | `generate-theme`, `generate-favicons`, `generate-thumbs`, then the social cards: `generate-og`, `generate-project-og`, `generate-mnist-og` |
| The trained LeNet-5 | `npm run train-cnn` (slow) | `generate-lenet-weights`, `generate-mnist-og` |
| Contact address | `js/contact.js` | `generate-cards` |
| The `/now` page | `now.html` — **bump its "Last updated" date** (`npm run test:now` fails after 90 days) | `generate-feed`, `generate-llms`; CI archives the old version |
| A new project page | a Markdown file | `npm run new-project -- file.md` |
| Adding any HTML page | — | `generate-analytics`, `generate-speculation-rules`, then `generate-csp-meta` **last** |

Two of those rows have a rule attached, and both fail `npm test` rather than failing quietly.
**Project tags are a closed vocabulary** — the six facets in `js/project-tags.js`, one or two per
project, each used by at least two projects; they drive the filter chips on `projects.html`, and a
facet with one member is a filter that returns one card. **The contact address lives in exactly one
place**, because the point of it is that it is a disposable alias: `js/contact.js` is the line to
edit, and `generate-cards` rewrites all four places it appears in the markup.

`generate-csp-meta` goes last whenever inline `<script>` content changed: the CSP hashes each inline
script, so a rewritten JSON-LD or speculation-rules block invalidates the hash.

Field-by-field reference for the YAML formats: **[`docs/DATA-FORMATS.md`](docs/DATA-FORMATS.md)**.
Project frontmatter and supported Markdown: **[`docs/project-template.md`](docs/project-template.md)**.

## Scripts

70+ npm scripts, but they fall into a few groups. **Every generator supports `--help` and `--dry-run`**,
which is the authoritative reference for flags — this table is only a map.

| Group | Scripts |
|---|---|
| Build | `dev`, `build`, `preview` |
| Content | `generate-thumbs`, `generate-cv`, `generate-locations`, `generate-countries`, `generate-world-map`, `generate-sea-chart`, `generate-unesco`, `generate-links`, `generate-cards`, `new-project` |
| Theme | `generate-theme`, `generate-favicons`, `generate-og`, `generate-project-og`, `generate-mnist-og` (the cards render in headless Chromium) |
| SEO / metadata | `generate-sitemap`, `generate-llms`, `generate-feed`, `generate-project-jsonld`, `generate-csp-meta`, `generate-analytics`, `generate-speculation-rules` |
| ML pipeline | `train-cnn`, `generate-lenet-weights` |
| Maintenance | `check-links`, `screenshots`, `set-domain`, `archive-now` |
| Tests | `test`, `test:e2e`, `test:e2e:a11y`, `test:e2e:budget`, `test:contrast`, and a `test:*` shorthand per suite |

A note that has bitten this repo twice: **a generator must never run when it is imported.** Two of them
did, which made their own test suites unable to fail and let `npm test` write to the working tree. They
all sit behind a main guard now, and `test/generator-main-guard.test.mjs` enforces it.

## Testing

```bash
npm test           # 1,200+ assertions, ~3s, no browser
npm run test:e2e   # builds dist/, then drives real Chromium (~2-4 min)
```

Two layers, deliberately. The fast one answers anything you can learn by reading a file — pure
functions, generator round-trips, drift checks, static analysis. The browser one answers what only a
rendered page can: what painted, what colour it was, where it landed, what the browser's own lifecycle
did. Both gate every pull request and the deploy.

**A CSS change needs a picture, not just a green suite.** Run `npm run screenshots` and look at 390,
768 and 1440 before opening a PR — the last two bugs to reach visitors were both visual and passed
every assertion in the repo.

Full rationale, the layer boundaries, and how to decide where a new test belongs:
**[`docs/TESTING.md`](docs/TESTING.md)**.

## Previewing without publishing

Nothing reaches the live site until it is merged into `main`, so you can look at any branch on
your own machine first:

```bash
git fetch origin
git checkout <branch>
npm install                    # first time, or after package.json changes

npm run dev                    # http://localhost:5173 — live reload as you edit
```

`npm run dev` serves the source files as they are and refreshes on every save, which is best for
editing. To see **exactly what would be deployed**, build it and serve the result:

```bash
npm run build && npm run preview   # http://localhost:4173 — the built dist/, as GitHub Pages will serve it
```

**On your phone:** add `-- --host` to either command (`npm run dev -- --host`). Vite then prints a
`Network:` address such as `http://192.168.1.20:5173`; open it on a phone connected to the same Wi-Fi.

**Several pages at once:** after `npm run build`, `npm run screenshots` captures the main pages at
1440, 768 and 390px into `screenshots/` (gitignored), which is quicker than clicking through them.

On a pull request, CI also runs both test suites against the branch (the **Browser tests** check)
before anything can be merged.

## Deploying

Push to `main`. `deploy.yml` runs both suites, refreshes the sitemap, feed and project JSON-LD, builds
and publishes. `public/CNAME` binds the custom domain; `npm run set-domain -- example.com` migrates it
everywhere at once.

Hosting alternatives and the manual path: **[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)**.

## Further reading

- **[`CLAUDE.md`](CLAUDE.md)** — the working notes. Every non-obvious decision, the invariants that are
  load-bearing, and the traps that have already been fallen into once. If you are about to change
  something and want to know why it is the way it is, it is in there.
- **[`docs/TESTING.md`](docs/TESTING.md)** — the test layers and their blind spots.
- **[`docs/DATA-FORMATS.md`](docs/DATA-FORMATS.md)** — YAML schemas, field by field.
- **[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)** — Pages setup, custom domains, other hosts.

This file is the map; `CLAUDE.md` is the reasoning. It used to be both, at 52 KB, and the duplication
was not free — the same incorrect claim about a test once sat in both files and was corrected in
neither for weeks. One fact, one home.

## Licence

Two licences, because a website is two things.

- **Code** — MIT, see [`LICENSE`](LICENSE). The scripts, the generators, the
  tests, the stylesheet, the markup.
- **Content** — [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), see
  [`LICENSE-CONTENT.md`](LICENSE-CONTENT.md). The prose, the project write-ups
  and the hand-curated data: reuse it anywhere, commercially or not, as long as
  you credit me and link back.

The photo, the CV and the thesis PDFs are © Stefano Masneri and reserved; the
fonts and the map data carry their own licences. `LICENSE-CONTENT.md` lists
each one.
