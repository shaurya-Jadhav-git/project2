# University Professor Portfolio Templates (4 Original Editions)

A collection of **four completely distinct, zero-dependency HTML/CSS/Vanilla JS portfolio templates** designed for university faculty. Each template uses fictional placeholder data, custom SVG graphics, full keyboard accessibility, `prefers-reduced-motion` support, and a single centralized `js/data.js` configuration file.

---

## 1. Existing Style Report (What These Templates Deliberately Avoid)

An audit of all **26** faculty portfolios linked from the reference directory revealed recurring conventions that were intentionally avoided:

- **Shared Frameworks & Sameness:** Most sites rely on Bootstrap 5 templates (*MyResume*, *EasyFolio*, *DevFolio*, *Bootslander*, or *Start Bootstrap Resume*), producing repeated hero-photo splits, identical `12px` rounded white cards on pale `#f0f7ff` / `#f8f5ef` alternating bands, and ubiquitous `Roboto` / `Poppins` / `Raleway` stacks.
- **Overused Navigation & Color Recipes:** Repeated patterns include pill-shaped floating white top headers, dark-navy + gold accent pairings, royal-blue (`#0563bb` / `#0078ff`) action pills, and circular glowing avatar frames.
- **Heavy Script Dependencies & Stalled Loaders:** Several sites ship full-screen preloader spinners paired with external CDN scripts (`AOS`, `Typed.js`, `Isotope`, `Swiper`, `GLightbox`) that occasionally block rendering or leave sections stuck at `opacity: 0`.
- **Static Academic Artifacts:** Most researched sites lack live multi-criteria publication search/sorting, instant APA/IEEE/BibTeX citation copying, embedded SVG publication charts, office-hours slot widgets, or distinct signature interactions.

**How Our 4 Templates Differ:** Zero external JS/CSS frameworks, instant first-paint rendering without blocking preloaders, four unique layout architectures, four distinct Google Font pairings, custom color palettes with 4-swatch accent pickers, light/dark modes with safe JS fallbacks, and bespoke signature interactions.

---

## 2. Template Comparison Table

| Aspect | Template 1: Editorial Broadsheet (`template 1`) | Template 2: Dark Swiss Chronicle (`template 2`) | Template 3: Academic Atelier (`template 3`) | Template 4: Bento Mosaic (`template 4`) |
| :--- | :--- | :--- | :--- | :--- |
| **Architecture** | Single-Page (`index.html`) | Single-Page (`index.html`) | Multi-Page (6 pages: `index`, `about`, `research`, `publications`, `teaching`, `contact`) | Multi-Page (5 pages: `index`, `scholarship`, `academics`, `dossier`, `connect`) |
| **Fictional Persona** | Prof. Kavita Narayanan (Environmental Humanities) | Dr. Aarav Menon (Computer Science & Systems) | Dr. Meera Deshpande (Civil & Materials Eng.) | Dr. Siddharth Kulkarni (Quantitative Economics) |
| **Layout Grid** | Newspaper broadsheet with hairline rules & right marginalia index rail | Vertical 01–09 timeline spine with left node gutter & architectural grid | Fixed 278px left dark-evergreen sidebar + fluid linen content canvas | Neo-Bauhaus 12-column Bento Mosaic + hard-bordered offset-shadow cards |
| **Color Palette** | Warm Newsprint `#F9F7F1`, Charcoal Ink `#1B1A17`, Oxblood / Forest / Indigo / Ochre | Obsidian `#0C0D10`, Slate `#14161C`, Vermilion / Cyan / Lime / Violet | Warm Linen `#F5EFE6`, Deep Evergreen `#1E2B24`, Terracotta / Sage / Ochre / Plum | Alabaster `#F4F4F0`, Ink `#18181B`, Cobalt / Emerald / Magenta / Amber |
| **Typography** | `Newsreader` + `Source Sans 3` + `IBM Plex Mono` | `Syne` + `Manrope` + `JetBrains Mono` | `Fraunces` + `Plus Jakarta Sans` + `Fira Code` | `Space Grotesk` + `Inter` + `Space Mono` |
| **Navigation Style** | Sticky masthead toolbar + right marginalia index + mobile folio drawer | Top telemetry bar + bottom floating capsule dock + mobile nav grid | Fixed left vertical sidebar + in-page anchor pills + off-canvas drawer | Sticky command header + segmented top pill nav + mobile drop panel |
| **Animation Style** | Calm editorial fades, drop-cap rhythm, SVG check draw | Crisp Swiss snap reveals, typing cursor, radial spotlight | Soft organic card lift, smooth drawer slide, SVG check draw | Tactile 2px offset press, 3D card flip (`preserve-3d`), drag-drop snap |
| **Signature Interaction** | **Reading Mode toggle + A-/A/A+ text scaler + Draggable Reading-Progress Margin Note** | **Interactive Research-Journey Timeline Scrubber slider + Cursor-following radial glow** | **Interactive SVG Topic Network Graph (click node to filter papers) + Printable CV Sheet modal** | **Command Palette (`Ctrl+K`) + Draggable/Re-orderable Bento Tiles + 3D Flip Course Cards** |

---

## 3. Folder Structure

```text
professor-portfolios/
├── README.md
├── template 1/
│   ├── index.html
│   ├── css/styles.css
│   └── js/
│       ├── data.js          <-- Edit profile, papers, courses, & feature flags
│       └── app.js
├── template 2/
│   ├── index.html
│   ├── css/styles.css
│   └── js/
│       ├── data.js          <-- Edit profile, journey scrubber stops, papers, & flags
│       └── app.js
├── template 3/
│   ├── index.html           <-- Home + gallery lightbox
│   ├── about.html           <-- Bio, timeline, honors, Printable CV trigger
│   ├── research.html        <-- Interactive SVG Topic Network Graph + projects
│   ├── publications.html    <-- Chart SVG, search, filter, sort, copy citations
│   ├── teaching.html        <-- Courses, scholars, testimonials, FAQ
│   ├── contact.html         <-- Office hours calendar + validated contact form
│   ├── css/styles.css
│   └── js/
│       ├── data.js          <-- Shared across all 6 pages
│       └── app.js
└── template 4/
    ├── index.html           <-- Hero mosaic, draggable bento tiles, gallery lightbox
    ├── scholarship.html     <-- Research domains, chart SVG, publications, projects
    ├── academics.html       <-- 3D Flip Course Cards, scholars, testimonials, FAQ
    ├── dossier.html         <-- Bio, news, timeline, awards/patents/talks
    ├── connect.html         <-- Office hours scheduler + validated contact form
    ├── css/styles.css
    └── js/
        ├── data.js          <-- Shared across all 5 pages
        └── app.js
```

---

## 4. How to Replace Dummy Data & Toggle Features

### Replacing Content
1. Open the template's **`js/data.js`** file.
2. Update `profile` (`name`, `role`, `department`, `institution`, `email`, `phone`, `office`, `stats`).
3. Replace entries in `publications`, `projects`, `courses`, `timeline`, `awards`, `patents`, `students`, `talks`, `testimonials`, `faqs`, `officeHoursSlots`, and `gallery`.
4. To use real photos in `gallery` or profile emblems later, swap any generated SVG `src` URI in `gallery` with a relative image path (e.g., `./assets/lab-photo.jpg`) and descriptive `alt` text.

### Turning Features On or Off
At the top of each template's **`js/data.js`**, set any boolean inside `features` to `false` to hide and disable that module cleanly:

- **Shared toggles across templates:** `darkModeToggle`, `accentPicker`, `publicationsChart`, `officeHoursWidget`, `testimonialsCarousel`, `faqAccordion`, `galleryLightbox`, `keyboardShortcuts`, `scrollAnimations`.
- **Template-specific signature toggles:**
  - Template 1: `readingMode`, `textSizeControls`, `draggableMarginNote`
  - Template 2: `cursorGlow`, `journeyScrubber`
  - Template 3: `networkGraph`, `printCvModal`
  - Template 4: `commandPalette`, `reorderableBento`, `flipCards`
