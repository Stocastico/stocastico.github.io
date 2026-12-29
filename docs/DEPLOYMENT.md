# Deployment

The site is a Vite multi-page build published to GitHub Pages. **Pushing to `main` is the
release**: `.github/workflows/deploy.yml` tests, builds and publishes, and there is no manual step.

## Previewing locally

```bash
npm install
npm run dev                  # http://localhost:5173 — source served unbundled, HMR
npm run build && npm run preview   # http://localhost:4173 — the built dist/, as Pages serves it
```

Add `-- --host` to either command to open it from a phone on the same Wi-Fi. Do not serve the
repository root with `python -m http.server`: the pages load `/js/main.js` as an ES module that
imports bare `three`, which only Vite resolves.

Requires Node `^20.19 || >=22.12` (Vite 8's range). CI uses 24.

## What the workflow does

In order, and a failure at any step stops the deploy:

1. `npm ci`
2. `npm test` — the fast suite (unit, static, contrast, drift guards)
3. Installs Chromium, builds, then `npm run test:e2e:ci` — the browser suite against `dist/`
4. Refreshes the files whose dates come from git: `generate-sitemap`, `generate-feed`,
   `generate-project-jsonld`
5. `npm run build` again, so the refreshed files are in `dist/`
6. Uploads `dist/` and deploys it with the official Pages actions

The same two test layers also run on every pull request (`.github/workflows/e2e.yml`, the check
named **Browser tests**), so a red drift guard shows up before the merge, not after it.
Other workflows: `archive-now.yml` (commits `now-archive/` after `now.html` changes),
`link-check.yml` (monthly, opens an issue for dead links, never gates anything).

## One-time Pages setup

**Settings → Pages → Source → GitHub Actions.** That is the whole configuration; the workflow
needs no secrets.

## What ends up in `dist/`

- Every `*.html` page, with JS and CSS hashed into `dist/assets/`.
- `public/` verbatim: `sitemap.xml`, `robots.txt`, `llms.txt`, `feed.xml`, `CNAME`, the icon set,
  `manifest.webmanifest`.
- Only the images the built HTML references (`copyReferencedImages()` in `vite.config.mjs`), plus
  `img/og/`; only the PDFs from `docs/` that a page links to (`copyDocsPdfs()`); only the
  `data/*.json` files something `fetch()`es (`RUNTIME_DATA_JSON`). Source material such as
  `drafts/`, `data/land-50m.json` and `now-archive/` is never deployed.

`npm run build` minifies and hashes; there is nothing to minify by hand and no build output is
committed.

## Custom domain

The site is served from **stefanomasneri.com** (apex). `public/CNAME` holds the domain and ships
with every build. Moving to another domain is one command, which updates the single source of
truth (`scripts/lib/site.json`), every hard-coded origin in the HTML, `robots.txt`, the sitemap
and `CNAME`:

```bash
npm run set-domain -- example.com
npm run generate-sitemap
npm run generate-project-jsonld
npm test
```

Then, at the registrar and on GitHub:

| Setup | DNS |
|---|---|
| Apex (`example.com`) | four `A` records → `185.199.108.153`, `.109.153`, `.110.153`, `.111.153`; optionally four `AAAA` → `2606:50c0:8000::153` … `8003::153` |
| Subdomain (`www.example.com`) | `CNAME` → `<user>.github.io` |
| `www` next to an apex | `CNAME` `www` → the apex |

Set the domain under **Settings → Pages → Custom domain**, wait for verification, and enable
**Enforce HTTPS**. `test/cname.test.js` and the build-output e2e test fail if the binding is lost.

Two project pieces are separate repositories served from this same origin by GitHub Pages
(`/donostia-dataviz/`, `/brescia-dataviz/`); they keep working through a domain change because
the cards link to them with root-relative paths.

## Other hosts

Nothing here is GitHub-specific except the workflow. Any static host works if it runs
`npm ci && npm run build` and publishes `dist/` (Netlify, Vercel and Cloudflare Pages all detect
this; set the output directory to `dist`). You would lose the CI gate unless you keep the
workflows, and `CNAME` is Pages-only. A plain nginx or Caddy needs only `root dist;` and
`try_files $uri $uri/ =404;` (the site has its own `404.html`). The CSP is a `<meta>` in every
page, so no response headers are required.

## Analytics

Cookieless GoatCounter through a no-JS `<img>` pixel baked into every page by
`generate-analytics`; stats are at `https://stocastico.goatcounter.com`. Nothing else is
loaded from a third party. See `CLAUDE.md` for why it is a pixel and not a script.
