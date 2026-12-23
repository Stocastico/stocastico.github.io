# Data Formats Reference

Field-by-field reference for the files you edit by hand. Each YAML source has a generator that
validates it and writes the `data/*.js` module the site imports; `generate-cards` then bakes the
result into the static HTML. Generated files are never edited directly, and every one has a drift
test that fails with the command that fixes it.

| Source | Generator | Then |
|---|---|---|
| [`data/cv.yaml`](#datacvyaml) | `generate-cv` | `generate-cards`, and `generate-sea-chart` if `places:` or a career entry changed |
| [`data/locations.yaml`](#datalocationsyaml) | `generate-locations` | `generate-sea-chart`; if countries changed, `generate-countries --refresh` + `generate-world-map` |
| [`data/countries.yaml`](#datacountriesyaml) | `generate-countries` | `generate-world-map` |
| [`data/unesco.yaml`](#dataunescoyaml) | `generate-unesco` | `generate-cards` |
| [`data/links.yaml`](#datalinksyaml) | `generate-links` | `generate-cards` |
| [`data/projects.js`](#dataprojectsjs) / [`data/publications.js`](#datapublicationsjs) | (edited directly) | `generate-cards`, and for projects `generate-llms`, `generate-feed` |
| `data/palettes.yaml` | `generate-theme` | see the Colour palette row in the README |

Every generator supports `--help` and `--dry-run`.

## YAML parser limitations

The YAML files use a small built-in parser (`scripts/lib/yaml.js`), not a full one.

| Feature | Supported |
|---|---|
| Plain and quoted (`'…'`, `"…"`) strings | Yes |
| Folded (`>`) and literal (`\|`) block scalars | Yes |
| Block sequences, nested mappings, sequences of mappings | Yes |
| Inline flow sequences, e.g. `categories: [ai, visual-explanation]` | Yes |
| Comments (`# …`), null / booleans / numbers | Yes |
| Flow mappings (`{ a: 1 }`) | **No** |
| Anchors and aliases (`&` / `*`), tags, multi-document | **No** |

Use a folded scalar (`>`) for long prose so the source can wrap without adding line breaks to the
output.

---

## `data/cv.yaml`

**Generator:** `npm run generate-cv` → `data/cv.js` (`node scripts/generate-cv.js --validate` checks without writing).

```yaml
career:             # required
education:          # required
places:             # optional — where you lived (the timeline's places lane)
timeline_projects:  # optional — real work with no project page yet
skills:             # optional
```

### `career`

| Field | Required | Notes |
|---|---|---|
| `year` | yes | Displayed verbatim: `"2024 – present"`. The timeline parses the years from it |
| `role` | yes | Job title |
| `company` | yes | Employer |
| `short` | no | Name shown on the homepage timeline clip; the full name stays in its tooltip. Set it where a clip would otherwise end in "…". Never use the employer's name for a *project* clip |
| `location` | no | `"San Sebastián, ES"` |
| `description` | no | Prose, folded scalar |
| `links` | no | List of `{ label, url }` — the "Related work" row that connects a role to its project pages. `url` must be root-relative (`/projects/x.html`) |
| `tags` | no | Short keywords shown as badges |

### `education`

Same shape as career, with `degree` and `institution` instead of `role` and `company`, plus:

| Field | Notes |
|---|---|
| `short` | `"Ph.D."`, `"M.Sc."`, `"B.Sc."` — what the timeline clip shows |
| `concurrent_with` | List of employer names the degree overlapped with; rendered "Alongside NTT DATA and Vicomtech" on the CV |
| `links` | As in career |

### `places`

Where you lived — **not** where the employer sat, which is why it is explicit data. Feeds the
timeline's places lane and the route on the travel chart (`generate-sea-chart` matches each move
to the career role starting in that city that year, and fails if one is missing).

```yaml
places:
  - year: "2018 – present"   # required
    city: "San Sebastián"    # required
```

### `timeline_projects`

Work that is real but has no write-up yet, so it must not go in `data/projects.js` (which would put
it on cards, the sitemap, the feed and `llms.txt`). It is drawn as a link-less clip on the
projects lane. Move it to `data/projects.js` when its page exists.

```yaml
timeline_projects:
  - year: "2026 – present"
    title: AI Production Studio
```

### `skills`

```yaml
skills:
  technical:                 # and `leadership:`, same shape
    - name: "Python · PyTorch"
      tier: Expert           # Expert | Advanced | Proficient
  languages:
    - name: English
      proficiency: "C2: Proficient"   # free-form
```

`tier` is a closed set — a percentage on a skill is fake precision, and the generator rejects
numeric levels.

---

## `data/locations.yaml`

**Generator:** `npm run generate-locations` → `data/locations.js` (`scripts/update-locations.sh` is a thin wrapper).

Drives the travel page's globe and the pins on the nautical chart. The generator geocodes any
entry without `lat`/`lon` through OpenStreetMap Nominatim, at one request per ~1.1 s, and caches
the answers in `.cache/` — check geocoding results before committing a cache change.

**Geocoding happens here and only here.** The browser never looks anything up (that code and the
CSP origin it needed are gone). An entry that reaches `data/locations.js` without coordinates is
skipped by the globe, and `test/main.node.test.mjs` fails if one does — re-run the generator
rather than typing coordinates in.

### `pins`

| `type` | Meaning | Colour token |
|---|---|---|
| `lived` | A city you lived in | `--pin-lived` (green) |
| `current` | Where you live now | `--pin-current` (red) |
| `worktrip` | Work trips, conferences, project meetings | `--pin-worktrip` (blue) |
| `holiday` | Holidays | `--pin-holiday` (magenta) |

An unknown `type` is coerced to `lived`, so check the output.

```yaml
pins:
  - type: worktrip
    name: Dublin, Ireland      # geocoded from this string
    info: TRACTION meeting     # tooltip text (optional)
  - type: holiday
    name: Hidden Gem
    lat: 44.4949               # optional pair: skips geocoding
    lon: 11.3426
```

Pins inside `CHART_BOUNDS` (`js/utils.js`, roughly Europe) are drawn on the chart and hidden on the
globe; the rest stay on the globe.

### `trips`

Multi-city routes. European ones are drawn on the chart as thin routes; a trip that leaves the
frame stays on the globe only.

```yaml
trips:
  - name: Cuba 2012
    cycleSec: 20            # optional, seconds per loop (default 28)
    color: "#ff6b6b"        # optional hex; otherwise rotates through a built-in list
    cities:
      - Havana, Cuba
      - Viñales, Cuba
      - Havana, Cuba        # repeat the first city to close the loop
```

### `regions` (optional)

Highlighted discs: `name` (geocoded), `radius` (degrees, default 1), `info`, `color` (hex, default
`#ff8c42`). The file currently has none.

---

## `data/countries.yaml`

**Generator:** `npm run generate-countries` → `data/countries.js`, then `npm run generate-world-map`
(rewrites the inline SVG between the `world-map:start`/`end` markers in `index.html`).

Derived from `locations.yaml` on first run, then **hand-editable**; your edits survive later runs
(`--refresh` re-derives). One entry per country:

```yaml
countries:
  - name: Germany      # must match a name in data/countries-110m.json to be drawn
    status: lived      # lived | visited
```

Micro-states absent from the 110m atlas stay listed but do not render at world scale.

## `data/unesco.yaml`

**Generator:** `npm run generate-unesco` → `data/unesco.js`; then `generate-cards`.

`continents → countries → sites`, each site `{ name, url }` with an `https://whc.unesco.org/en/list/<id>`
link (`year` optional). The grouping rules (a site is filed by its own geography, appears exactly
once, and is ordered by list ID) are written in the file's header — read them before adding a
transboundary site. The visited total on the travel page is computed from this file.

## `data/links.yaml`

**Generator:** `npm run generate-links` → `data/links.js`; then `generate-cards`.

A flat list; an entry can sit in several categories without being repeated, and the generator
de-duplicates by URL.

```yaml
links:
  - name: "Distill"                 # required
    url: "https://distill.pub"      # required, https only
    description: "One line."        # optional
    categories: [ai, visual-explanation]   # drive the filter chips
    tags: [neural-nets]             # kept in the data
```

Valid categories are listed in the file header and in `CATEGORY_LABELS` in
`scripts/generate-links.js` (unknown slugs are tolerated and humanised). Keep the list curated.

## `data/projects.js`

Edited directly; the shape and its rules are documented in the file's own header. The short version:

- `kind` is **required**: `'work'` or `'personal'`. Both are listed everywhere; a personal project
  is badged. There is no default, so a forgotten `kind` fails `generate-cards`.
- `tags`: one or two labels from the closed vocabulary in `js/project-tags.js`, each used by at
  least two projects.
- `summary` (1–3 sentences, the card's text — vary the lengths) and `description` (the fuller
  paragraph: meta description, feed, `llms.txt`) are both required.
- `bg` feeds the detail page's picture and `og:image`; the card picture is a generated thumbnail
  (`generate-thumbs` → `public/img/thumbs/`). `thumbCrop` anchors the crop, `thumb` supplies an
  image for entries with no `bg`, `short` is the timeline clip name.
- `opening`: how the detail page starts. `wide` (a photograph, edge to edge), `rail` (a picture with
  the slate beside the text), `sheet` (a drawing, whole) or `slate` (no picture).
  Required unless `viewer: false`.
- `client`, `role`, `team`, `stack`, `outcome`: optional lines of the slate, at most 140 characters.
- An off-site entry (`url` outside `projects/`, `lang: 'es'`) omits `bg`.
- Newest first. Add a page with `npm run new-project -- file.md` (see [`project-template.md`](project-template.md)).

## `data/publications.js`

Edited directly; newest first. Each entry has `year`, `title`, `authors`, `venue` and an optional
`url` (canonical publisher page, DOI where there is one). The whole
list is rendered on `publications.html` and drawn as the waveform of the timeline's papers lane.
The list is a closed record: the research career ended, and the About figure is this array's length.
