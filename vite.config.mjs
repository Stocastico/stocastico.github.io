import { defineConfig } from 'vite';
import { resolve, dirname } from 'node:path';
import { readdirSync, mkdirSync, copyFileSync, existsSync, readFileSync } from 'node:fs';

const projectsDir = resolve(import.meta.dirname, 'projects');
const projectPages = Object.fromEntries(
  readdirSync(projectsDir)
    .filter((f) => f.endsWith('.html'))
    .map((f) => [`projects/${f.replace(/\.html$/, '')}`, resolve(projectsDir, f)]),
);

/* Copy only PDFs referenced by built pages or the command palette. Missing referenced files fail the build. */
function copyDocsPdfs() {
  return {
    name: 'copy-docs-pdfs',
    apply: 'build',
    closeBundle() {
      const srcDir = resolve(import.meta.dirname, 'docs');
      const outDir = resolve(import.meta.dirname, 'dist', 'docs');
      const distRoot = resolve(import.meta.dirname, 'dist');
      if (!existsSync(srcDir)) return;

      const htmlFiles = [];
      const collectHtml = (dir) => {
        for (const ent of readdirSync(dir, { withFileTypes: true })) {
          const p = resolve(dir, ent.name);
          if (ent.isDirectory()) collectHtml(p);
          else if (ent.name.endsWith('.html')) htmlFiles.push(p);
        }
      };
      collectHtml(distRoot);

      /* The JS bundle carries the palette's "Open CV PDF" action, so scan the
         built assets too — otherwise a PDF linked only from ⌘K would ship
         broken. */
      const assetsDir = resolve(distRoot, 'assets');
      const jsFiles = existsSync(assetsDir)
        ? readdirSync(assetsDir).filter((f) => f.endsWith('.js')).map((f) => resolve(assetsDir, f))
        : [];

      const wanted = new Set();
      for (const file of [...htmlFiles, ...jsFiles]) {
        const text = readFileSync(file, 'utf8');
        for (const m of text.matchAll(/["'(](?:https?:\/\/[^"'()]*?)?\/?docs\/([^"'()\s]+\.pdf)/gi)) {
          wanted.add(decodeURIComponent(m[1]));
        }
      }

      mkdirSync(outDir, { recursive: true });
      let copied = 0;
      for (const rel of wanted) {
        const from = resolve(srcDir, rel);
        if (!existsSync(from)) {
          throw new Error(
            `copy-docs-pdfs: the build links to docs/${rel} but that file does not exist. `
            + 'Add it to docs/ or fix the link — shipping the reference without the file '
            + 'is a 404 nobody would notice until someone clicked it.',
          );
        }
        copyFileSync(from, resolve(outDir, rel));
        copied += 1;
      }
      this.info?.(`copied ${copied} referenced PDF(s) to dist/docs/`);
    },
  };
}

/* Runtime fetches are outside Vite’s static import graph. Keep this allowlist explicit. */
const RUNTIME_DATA_JSON = ['world-110m.json'];

function copyDataJson() {
  return {
    name: 'copy-data-json',
    apply: 'build',
    closeBundle() {
      const srcDir = resolve(import.meta.dirname, 'data');
      const outDir = resolve(import.meta.dirname, 'dist', 'data');
      mkdirSync(outDir, { recursive: true });
      for (const f of RUNTIME_DATA_JSON) {
        copyFileSync(resolve(srcDir, f), resolve(outDir, f));
      }
    },
  };
}

/* Copy absolute image references (including social cards) left untouched by Vite; keep all theme cards available. */
function copyReferencedImages() {
  return {
    name: 'copy-referenced-images',
    apply: 'build',
    closeBundle() {
      const srcRoot = resolve(import.meta.dirname, 'img');
      const outRoot = resolve(import.meta.dirname, 'dist', 'img');
      const distRoot = resolve(import.meta.dirname, 'dist');
      if (!existsSync(srcRoot)) return;

      const wanted = new Set();

      /* Every palette's social card — see the note above. */
      const ogDir = resolve(srcRoot, 'og');
      if (existsSync(ogDir)) {
        for (const f of readdirSync(ogDir)) wanted.add(`og/${f}`);
      }

      /* Anything the shipped HTML names with an absolute or root-relative
         /img/ URL. Those are the references Vite leaves alone. */
      const htmlFiles = [];
      const collectHtml = (dir) => {
        for (const ent of readdirSync(dir, { withFileTypes: true })) {
          const p = resolve(dir, ent.name);
          if (ent.isDirectory()) collectHtml(p);
          else if (ent.name.endsWith('.html')) htmlFiles.push(p);
        }
      };
      collectHtml(distRoot);
      for (const file of htmlFiles) {
        const html = readFileSync(file, 'utf8');
        for (const m of html.matchAll(/["'(](?:https?:\/\/[^"'()]*?)?\/img\/([^"'()\s]+)/g)) {
          wanted.add(m[1]);
        }
      }

      let copied = 0;
      for (const rel of wanted) {
        const from = resolve(srcRoot, rel);
        if (!existsSync(from)) continue;
        const dest = resolve(outRoot, rel);
        mkdirSync(dirname(dest), { recursive: true });
        copyFileSync(from, dest);
        copied += 1;
      }
      this.info?.(`copied ${copied} referenced image(s) to dist/img/`);
    },
  };
}

/* sitemap.xml and robots.txt live in public/ — Vite copies anything under
   public/ to dist/ verbatim. This is the standard mechanism; no plugin
   needed. The custom plugins above remain because data/*.json, docs/*.pdf
   and img/* live alongside non-static siblings (ESM modules, markdown
   notes), and splitting those directories would harm clarity. */

export default defineConfig({
  base: '/',
  appType: 'mpa',
  plugins: [copyDocsPdfs(), copyDataJson(), copyReferencedImages()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    /* The Three.js runtime is one ~520 KB (130 KB gzip) chunk by design — it is
       lazy-loaded behind the first user interaction and the globe canvas, so it
       never sits on the initial critical path. Raise the warning ceiling above
       it so a routine build stays quiet. */
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        projects: resolve(import.meta.dirname, 'projects.html'),
        publications: resolve(import.meta.dirname, 'publications.html'),
        travel: resolve(import.meta.dirname, 'travel.html'),
        links: resolve(import.meta.dirname, 'links.html'),
        now: resolve(import.meta.dirname, 'now.html'),
        cv: resolve(import.meta.dirname, 'cv.html'),
        '404': resolve(import.meta.dirname, '404.html'),
        ...projectPages,
      },
    },
  },
  server: {
    open: false,
  },
});
