---
# Duplicate this file and fill in the values below.
# Run: node scripts/new-project.js <this-file.md> [--dry-run]
# Output: projects/<id>.html (standalone detail page) + entry in data/projects.js
#
# Required:
#   id:          kebab-case identifier, becomes the HTML filename
#   kind:        work | personal. 'work' is professional or research work;
#                'personal' is a side project and gets a "Personal" badge on
#                its card. Both are listed everywhere, newest first; only the
#                exception is marked. No default: leaving it out fails the
#                script.
#   title:       Project title (quoted string)
#   year:        Project year (quoted string)
#   tags:        1–2 labels from the closed facet vocabulary (quoted string,
#                comma-separated). The six facets are:
#                  Computer Vision | AR & 3D | LLMs & MLOps |
#                  Media & Live Events | Education & Research | Data & Interactive
#                Anything else is rejected by new-project.js. Why the list is
#                closed is in the header of data/projects.js.
#   bg:          Hero banner on the detail page, and its og:image unless `og`
#                below overrides it. The card's picture is a separate 640x360
#                thumbnail made from it: after adding a project or changing a
#                `bg`, run `npm run generate-thumbs`.
#   summary:     One to three sentences: the text on the project card. Vary
#                the length from the other projects' — projects.html packs the
#                cards as masonry, and cards of one height have nothing to
#                stagger. Over five lines at desktop width it gets cut.
#   description: The fuller paragraph: the page's meta description, the Atom
#                feed and llms.txt.
#
# Then, after the script has written the page and the data entry:
#   npm run generate-thumbs && npm run generate-cards
#   npm run generate-llms && npm run generate-feed
#   npm run generate-analytics && npm run generate-speculation-rules
#   npm run generate-project-jsonld && npm run generate-project-og
#   npm run generate-csp-meta        # last: the CSP hashes the inline scripts
#   npm test
#
# Optional:
#   og:          "img/projects/my-og.png"
#                A purpose-built social card, for when the hero is the wrong
#                shape or format for one. Platforms want 1200x630; under
#                600x315 the preview degrades to a thumbnail or vanishes, and
#                an SVG hero is not rendered by scrapers at all.
#   link_paper:  "https://link.springer.com/..."
#   link_github: "https://github.com/..."
#   link_demo:   "https://..."
#   link_video:  "https://youtube.com/..."

id:          my-project-slug
kind:        work
title:       "My Project Title"
year:        "2024"
tags:        "Computer Vision, AR & 3D"
bg:          "img/projects/my-bg.webp"
summary:     "One to three sentences for the project card."
description: "A fuller paragraph for the page's meta description, the feed and llms.txt."
---

Full project description in Markdown.

Can span multiple paragraphs, include **bold**, *italic*, and [links](https://example.com).

## Technical Details

- Detail one
- Detail two

## Results

Describe outcomes, impact, or key findings.

## Images

An image on its own line becomes a `<figure>`. Width and height are read off
the file, so the page reserves the right box before it loads:

![Alt text describing what the picture shows](img/projects/my-figure.webp)

A quoted third argument adds a caption. The caption is for every reader; the
alt text is for the one who cannot see the image, so they should not be the
same sentence:

![Alt text describing what the picture shows](img/projects/my-figure.webp "What to look at in it")

An architecture diagram goes in `drafts/diagrams/` as an SVG authored with
`fill="var(--accent)"`, and is inlined with:

!svg(drafts/diagrams/my-diagram.svg)

Inline, because an external SVG is its own document and cannot read the page's
custom properties — its colours have to be baked in, and baked colours go wrong
the day the palette changes.
