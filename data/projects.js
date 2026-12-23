/* ============================================================
   PROJECTS  —  edit this file to add or update project cards
   ============================================================

   Each entry shape:
   {
     id:          'my-project',               // kebab-case, used as HTML anchor
     opening:     'rail',                     // detail pages: 'wide' | 'rail' | 'sheet' | 'slate' (scripts/lib/project-chrome.mjs)
     kind:        'work',                     // REQUIRED — 'work' | 'personal'
     title:       'My Project Title',         // short title (one line)
     short:       'Project',                  // optional — the name on the homepage timeline
     year:        '2024',                     // project year (string)
     tags:        ['Computer Vision'],        // 1–2 labels from PROJECT_TAGS below
     bg:          'img/projects/my-bg.jpg',    // detail-page hero + og:image
     summary:     'One to three sentences for the card.', // vary the length:
                                              // projects.html's masonry needs
                                              // cards of different heights
     description: 'The fuller paragraph: detail page meta, feed, llms.txt.',
     url:         'projects/my-project.html', // the detail page (not an
                                              // anchor — no card carries an id,
                                              // and projects.html's cards are
                                              // filterable, so an anchor into
                                              // one could be hidden)
     lang:        'es',                       // OPTIONAL — only for a url that
                                              // leaves the English site; becomes
                                              // hreflang on the card anchor
     client:      'A Spanish media group',    // OPTIONAL — the clapperboard strip on the
     role:        'Tech lead',                // detail page (C4): any of client, role,
     team:        '4 engineers',              // team, stack, outcome. A missing one is
     stack:       'Python, GCP, Vertex AI',   // not shown. `role` defaults to the CV
     outcome:     'In production since 2024', // entry that links to the page.
     viewer:      false,                      // OPTIONAL — no 16:9 picture (MNIST: the lab is it)
     updated:     '2026-03-14',               // OPTIONAL — YYYY-MM-DD, the Atom
                                              // feed's <updated>; defaults to
                                              // Jan 1 of `year`
   }

   `updated` is an editorial date, not a file date. It used to be the page's
   last git commit, which meant a CSP-hash refresh or a typo fix republished
   the project to every feed subscriber — eight of fourteen entries once
   carried the dates of two audits that changed no prose. Set it when the
   write-up meaningfully changes; leave it alone otherwise. Re-run
   `npm run generate-feed` after editing.

   `bg` is only read by a `projects/*.html` detail page (hero + og:image), so an
   entry whose url points elsewhere omits it rather than shipping an image
   nothing renders.

   `kind` has no default on purpose. 'work' is professional or research work;
   'personal' is a side project, which gets a badge on its card. Both kinds are
   listed everywhere, newest first; only the exception is marked. Omitting the field fails `npm run generate-cards`
   rather than silently defaulting — see js/render-cards.js.

   `tags` is a **closed vocabulary** — the six facets in PROJECT_TAGS below,
   spelled by their `label`, one or two per project. It used to be free text,
   and free text is what it became: 14 projects carrying 32 distinct tags, 28 of
   them used exactly once. As badges that was only noisy; as the filter
   vocabulary on projects.html it was useless, since almost every facet would
   have returned a single card. Three rules keep it a vocabulary rather than a
   list, all asserted by test/project-tags.test.mjs: a tag must be in
   PROJECT_TAGS, a project may carry at most two, and a facet must be used by at
   least two projects. That last one is the load-bearing rule — it means adding a
   seventh facet costs two projects, so the singleton drift cannot restart one
   entry at a time.

   The newest project should appear first.
   The homepage carousel and projects.html both show every project.
   ============================================================ */

/* The six facets themselves live in js/project-tags.js — js/render-cards.js
   needs them to put slugs on a card, and it is imported statically by
   js/main.js, so anything it reaches lands in the eager bundle of all 21
   pages. Re-exported here so the vocabulary still reads next to the data it
   describes, and so `import { PROJECTS, PROJECT_TAGS }` works from one place. */
export { PROJECT_TAGS, PROJECT_TAG_SLUGS, tagSlugsFor } from '../js/project-tags.js';

export const PROJECTS = [
    {
            id: "brescia-dataviz",
            kind: "personal",
            title: "How Brescia is changing, one comune at a time",
            year: "2026",
            tags: ["Data & Interactive"],
            summary: "Ten data stories about the province of Brescia, one comune at a time: who is leaving, what people earn, twenty years of air and climate, house prices. Every figure is recomputed from public tables at build time. In Italian.",
            description: "Ten data stories about the province of Brescia through its 205 municipalities: who is emptying out, incomes that converge while places do not, an industrial collapse that never happened, twenty years of air and climate, and twenty-one years of house prices. Every figure is recomputed from a public table by a public script when the page is built \u2014 none of them is typed by hand. Written in Italian.",
            /* Same arrangement as the Donostia piece below: its own repo, served
               from this domain by GitHub Pages, so a root-relative path reaches
               it and no English detail page sits in between. */
            url: "/brescia-dataviz/",
            lang: "it",
            /* The card frame only (no detail page reads it): one of the
               piece's own maps, captured by tools/capture-dataviz-thumbs.mjs. */
            thumb: "drafts/thumbs/brescia-dataviz.png",
            updated: "2026-09-17",
        },
    {
            id: "donostia-dataviz",
            kind: "personal",
            title: "Is tourism raising the rent? Donostia, in open data",
            year: "2026",
            tags: ["Data & Interactive"],
            summary: "Does tourism raise the rent in San Sebastián? Seven data stories from six open sources, and an uncomfortable answer. In Spanish.",
            description: "Seven data stories about how San Sebastián is changing: housing, barrios, people, climate, and the gap between the tourist city and the lived one. Built from six open sources with a reproducible pipeline; the question that started it turned out to have an uncomfortable answer. Written in Spanish.",
            /* No detail page: the piece introduces itself — title, subtitle,
               sources and methodology are all on its own first screen — so a
               write-up here would only delay the reader by a click. It lives in
               its own repo, served from this same domain by GitHub Pages, which
               is why a root-relative path reaches it. `lang` puts hreflang on
               the card, and generate-sitemap skips any url outside projects/. */
            url: "/donostia-dataviz/",
            lang: "es",
            thumb: "drafts/thumbs/donostia-dataviz.png",
        },
    {
            id: "mnist-lenet",
            kind: "personal",
            title: "Draw a digit, watch a LeNet-5 read it",
            year: "2026",
            tags: ["Data & Interactive"],
            bg: "img/projects/mnist-lenet.svg",
            summary: "Draw a digit and watch a LeNet-5 read it, layer by layer, live in your browser.",
            description: "A LeNet-5 trained on MNIST, running live in the browser. Draw a digit with the mouse and watch every layer's activations light up as the signal propagates to a verdict.",
            url: "projects/mnist-lenet.html",
            viewer: false, // the lab itself is the picture
        },
    {
            id: "gaussian-nerf",
            opening: "rail",
            kind: "work",
            title: "3D reconstruction using Gaussian Splatting and NeRF",
            short: "Gaussian Splatting",
            year: "2025",
            tags: ["Computer Vision","AR & 3D"],
            bg: "img/projects/gaussian-splat.webp",
            summary: "Real locations captured as photorealistic assets for LED-volume virtual production. Gaussian Splatting and NeRF benchmarked against commercial tools, then shipped as a desktop app that reconstructs locally or on Azure.",
            description: "Capturing real locations as photorealistic assets for LED-volume virtual production. Benchmarked nerfacto, splatfacto and MCMC against RealityCapture and Postshot, and shipped a desktop app that runs COLMAP pose estimation and reconstructs either locally or on Azure.",
            url: "projects/gaussian-nerf.html",
        },
    {
            id: "brand-stadium",
            opening: "rail",
            kind: "work",
            title: "Brand recognition in football matches",
            short: "BrandIA",
            year: "2025",
            tags: ["Computer Vision","Media & Live Events"],
            bg: "img/projects/annotated-stadium.webp",
            summary: "How long is each sponsor on screen during a football match? A detector and a 52-brand classifier, working through motion blur and LED boards that change every week. In production on Azure.",
            description: "Measures how much screen time each brand gets in a football broadcast. A YOLO detector finds the boards, a DenseNet201 sorts them into 52 brands, despite motion blur, a 40× class imbalance, and LED ads that change weekly. In production on Azure.",
            url: "projects/brand-stadium.html",
        },
    {
            id: "aroundtheworld",
            opening: "sheet",
            kind: "work",
            title: "ARoundTheWorld: Collaborative AR for Education",
            short: "AR Geography",
            year: "2024",
            tags: ["AR & 3D","Education & Research"],
            bg: "img/projects/ARound_the_world_1.webp",
            bgAlt: "Teacher-facing web dashboard, titled ARETE Teacher. A 3D Earth fills the left half; the right half is a live table of connected students listing, per row, the question asked, its difficulty, the answer given, the score and the time used; rows show \"Locate Ciudad del Vaticano\" scored 7.72 in 24/40 and \"Locate Andorra\" still unanswered. Underneath, the current student and question are named above a row of continent silhouettes.",
            summary: "A collaborative AR geography app built on cleAR, tested with 44 students in three schools. The last paper of my PhD.",
            description: "ARoundTheWorld is a multiplatform collaborative AR geography application built on the cleAR architecture. It was evaluated with 44 students across three schools and represents the final paper of my PhD, validating that the architecture can produce applications that integrate seamlessly into existing school curricula.",
            url: "projects/aroundtheworld.html",
        },
    {
            id: "clear-architecture",
            opening: "slate",
            kind: "work",
            title: "cleAR: Interoperable Architecture for Multi-User AR",
            year: "2023",
            tags: ["AR & 3D","Education & Research"],
            bg: "img/projects/clear-architecture.webp",
            summary: "A modular architecture for multi-user AR in the classroom, and the core of my PhD.",
            description: "cleAR is a modular, interoperable architecture for building multi-user augmented reality applications in education. Designed from the ground up to bridge the gap between AR's potential and its limited classroom adoption, it was the core contribution of my PhD research.",
            url: "projects/clear-architecture.html",
        },
    {
            id: "rag-document-qa",
            opening: "slate",
            kind: "work",
            title: "RAG Document Assistant for Financial Services",
            short: "RAG for banking",
            year: "2023",
            tags: ["LLMs & MLOps"],
            bg: "img/projects/rag-query.svg",
            summary: "A conversational assistant for a large European bank that replaced SharePoint search. Every answer cites the document and page it came from.",
            description: "A retrieval-augmented generation system built for a large European bank, replacing manual SharePoint search with a conversational assistant that answers questions and cites the exact document and page where each answer was found.",
            url: "projects/rag-document-qa.html",
        },
    {
            id: "mlops-vertex-media",
            opening: "slate",
            kind: "work",
            title: "MLOps Platform on GCP for a Spanish Media Group",
            short: "MLOps on GCP",
            year: "2022 – 2023",
            tags: ["LLMs & MLOps"],
            bg: "img/projects/mlops-architecture.svg",
            summary: "Churn, recommendation and other models for one of Spain's largest media groups, rebuilt as Vertex AI pipelines with versioning, monitoring and drift detection.",
            description: "An MLOps platform on Google Cloud for one of Spain's largest media groups. Took a portfolio of disconnected models (churn prediction, article recommendation and more) and rebuilt them as Vertex AI pipelines with versioning, monitoring and drift detection.",
            url: "projects/mlops-vertex-media.html",
        },
    {
            id: "traction",
            opening: "rail",
            kind: "work",
            title: "TRACTION: Opera Co-creation for Social Transformation",
            year: "2020 – 2022",
            tags: ["Media & Live Events","Education & Research"],
            bg: "img/projects/traction-bg.webp",
            summary: "A Horizon 2020 project that used opera for social inclusion. I built the Co-creation Stage, a tool for real-time distributed performance, and worked with artists and communities in Barcelona, Leiria and Ireland to shape and evaluate it.",
            description: "TRACTION was a Horizon 2020 project, coordinated by Vicomtech, that used opera as a vehicle for social inclusion. My work centred on the Co-creation Stage, the real-time distributed performance tool, spanning development, user-requirements gathering, evaluation, and direct engagement with artistic and community partners across Barcelona, Leiria and Ireland.",
            url: "projects/traction.html",
        },
    {
            id: "audience-engagement",
            opening: "wide",
            kind: "work",
            title: "Multi-modal Audience Engagement Measurement System",
            short: "Audience engagement",
            year: "2020",
            tags: ["Computer Vision","Media & Live Events"],
            bg: "img/projects/audience-engagement-bg.webp",
            summary: "Measuring engagement at live events by combining cameras with WiFi and Bluetooth signals. Released as open source.",
            description: "A multi-modal system that measures audience engagement at live events by fusing computer vision with WiFi/Bluetooth signal analysis. Designed, implemented, and validated at Vicomtech in 2020, and released as open-source software.",
            url: "projects/audience-engagement.html",
        },
    {
            id: "ufc-fighter-tracking",
            opening: "wide",
            kind: "work",
            title: "UFC Fighter Tracking: Multi-Modal Sensing in the Octagon",
            short: "UFC fighter tracking",
            year: "2017",
            tags: ["Computer Vision","Media & Live Events"],
            bg: "img/projects/ufc-octagon-bg.webp",
            summary: "Stereo cameras above the octagon, sensors in the gloves, GPU inference at the venue. Shown live in the AWS re:Invent 2017 keynote.",
            description: "Real-time analytics for live UFC events: stereo vision in the truss above the octagon, accelerometers in the gloves, GPU inference at the venue. Demoed live during Werner Vogels' keynote at AWS re:Invent 2017.",
            url: "projects/ufc-fighter-tracking.html",
        },
    {
            id: "mpi-brain-research",
            opening: "wide",
            kind: "work",
            title: "MPI for Brain Research: Software for Reptilian Neuroscience",
            short: "Software for neuroscience",
            year: "2015 – 2017",
            tags: ["Education & Research"],
            bg: "img/projects/mpi-brain-bg.webp",
            // The dragon's head is at the photo's left end; the attention
            // crop kept the tail.
            thumbCrop: "left",
            summary: "Analysis pipelines and web apps for neuroscientists at the Max Planck Institute studying sleep in bearded dragons and vision in turtle brains.",
            description: "Two years as a scientific software developer in Gilles Laurent's department at the Max Planck Institute for Brain Research in Frankfurt, building MATLAB analysis pipelines and R/Shiny web apps for electrophysiologists studying sleep in bearded dragons and visual processing in ex-vivo turtle brains.",
            url: "projects/mpi-brain-research.html",
        },
    {
            id: "inevent",
            opening: "sheet",
            kind: "work",
            title: "inEvent: Structuring and Linking Multimedia Archives of Lectures and Meetings",
            year: "2011 – 2014",
            tags: ["Computer Vision","Media & Live Events"],
            bg: "img/projects/inevent-bg.webp",
            summary: "An EU project that linked archives of lectures and meetings into a navigable web. At Fraunhofer HHI I led the video analysis: segmentation, slide transitions, speaker faces.",
            description: "An EU FP7 project treating archives of lectures and meetings as interconnected hyper-events. At Fraunhofer HHI I led the video analysis: segmentation, slide-transition detection, and face features for speaker linking. Published at VISAPP, Interspeech and the ACM MM Grand Challenge.",
            url: "projects/inevent.html",
        },
    {
            id: "avatech",
            opening: "rail",
            kind: "work",
            title: "AVATecH: Automated Annotation of Audio/Video Corpora for Humanities Research",
            year: "2009 – 2013",
            tags: ["Computer Vision","Education & Research"],
            bg: "img/projects/avatech-bg.webp",
            summary: "Audio and video recognition brought into ELAN, the annotation tool linguists use worldwide, so that weeks of manual labelling became minutes of review.",
            description: "AVATecH was a joint Fraunhofer / Max Planck project that brought state-of-the-art audio and video pattern recognition into ELAN, the de-facto annotation tool used by linguists, anthropologists, and psychologists worldwide, turning weeks of manual labelling into minutes of supervised review.",
            url: "projects/avatech.html",
        }];

