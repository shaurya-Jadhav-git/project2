/**
 * ==========================================================================
 * TEMPLATE 1 — EDITORIAL BROADSHEET INTERACTIVE CONTROLLER
 * Pure vanilla JS; zero external dependencies.
 * ==========================================================================
 */

(function () {
  "use strict";

  const DATA = window.BROADSHEET_DATA;
  if (!DATA) return;

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ------------------------------------------------------------------------
     1. RESILIENT STATE STORAGE (localStorage with JS in-memory fallback)
     ------------------------------------------------------------------------ */
  const memoryStore = {};
  const Store = {
    get(key, fallback) {
      try {
        const val = window.localStorage.getItem("t1_" + key);
        return val !== null ? JSON.parse(val) : fallback;
      } catch (_err) {
        return Object.prototype.hasOwnProperty.call(memoryStore, key) ? memoryStore[key] : fallback;
      }
    },
    set(key, value) {
      memoryStore[key] = value;
      try {
        window.localStorage.setItem("t1_" + key, JSON.stringify(value));
      } catch (_err) {
        /* Fallback already stored in memoryStore */
      }
    }
  };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(msg) {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("is-visible");
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => toast.classList.remove("is-visible"), 2200);
  }

  /* ------------------------------------------------------------------------
     2. POPULATE PROFILE, NAVIGATION & STATIC SECTIONS
     ------------------------------------------------------------------------ */
  const state = {
    theme: Store.get("theme", "light"),
    accent: Store.get("accent", "oxblood"),
    readingMode: Store.get("readingMode", false),
    textScale: Store.get("textScale", 1),
    citeFmt: "APA",
    pubSearch: "",
    pubYear: "all",
    pubType: "all",
    pubTag: "all",
    pubSort: "year-desc",
    projectTab: "All",
    courseTab: "All",
    recTab: "awards",
    awardCat: "All",
    testimonialIdx: 0,
    lightboxIdx: 0,
    selectedSlot: Store.get("officeSlot", null)
  };

  function applyThemeAndPrefs() {
    const root = document.documentElement;
    root.setAttribute("data-theme", state.theme);
    root.setAttribute("data-accent", state.accent);
    root.style.setProperty("--reader-scale", String(state.textScale));

    const themeBtn = document.getElementById("themeToggleBtn");
    const themeLabel = document.getElementById("themeToggleLabel");
    if (themeBtn && themeLabel) {
      const isDark = state.theme === "dark";
      themeBtn.setAttribute("aria-pressed", String(isDark));
      themeLabel.textContent = isDark ? "Light Paper" : "Dark Paper";
    }

    document.querySelectorAll("[data-accent-pick]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.accentPick === state.accent));
    });

    const rmBtn = document.getElementById("readingModeBtn");
    document.body.classList.toggle("reading-mode", Boolean(state.readingMode));
    if (rmBtn) rmBtn.setAttribute("aria-pressed", String(Boolean(state.readingMode)));
  }

  function applyFeatureFlags() {
    const f = DATA.features || {};
    const toggleMap = [
      ["themeToggleBtn", f.darkModeToggle],
      ["accentPicker", f.accentPicker],
      ["readingModeBtn", f.readingMode],
      ["textSizeGroup", f.textSizeControls],
      ["marginNote", f.draggableMarginNote],
      ["pubChartPanel", f.publicationsChart],
      ["officeHoursWidget", f.officeHoursWidget],
      ["testimonialsCarousel", f.testimonialsCarousel],
      ["faqBlock", f.faqAccordion],
      ["sec-gallery", f.galleryLightbox],
      ["shortcutsBtn", f.keyboardShortcuts]
    ];
    toggleMap.forEach(([id, enabled]) => {
      const el = document.getElementById(id);
      if (el && enabled === false) el.style.display = "none";
    });
  }

  function populateProfile() {
    const p = DATA.profile;
    document.getElementById("brandInitials").textContent = p.initials;
    document.getElementById("brandEdition").textContent = p.editionTag;
    document.getElementById("brandName").textContent = p.honorificTitle;
    document.getElementById("heroDept").textContent = p.department;
    document.getElementById("heroInstitution").textContent = p.institution;
    document.getElementById("heroName").textContent = p.honorificTitle;
    document.getElementById("heroRole").textContent = p.role;
    document.getElementById("heroTagline").textContent = p.tagline;
    document.getElementById("aboutCardName").textContent = p.honorificTitle;
    document.getElementById("aboutOffice").textContent = p.office;
    document.getElementById("bioLead").textContent = p.bioLead;
    document.getElementById("bioParagraphs").innerHTML = p.bioParagraphs
      .map((txt) => `<p>${escapeHtml(txt)}</p>`)
      .join("");

    const emailLink = document.getElementById("contactEmail");
    emailLink.textContent = p.email;
    emailLink.href = "mailto:" + p.email;
    document.getElementById("contactPhone").textContent = p.phone;
    document.getElementById("contactOffice").textContent = p.office;
    document.getElementById("contactHoursNote").textContent = "Advising Hours: " + p.officeHoursNote;
    document.getElementById("footerText").textContent =
      `${p.honorificTitle} · ${p.department} · ${p.institution} · Placeholder Academic Template`;

    document.getElementById("statsStrip").innerHTML = p.stats
      .map(
        (st) => `
        <div class="stat-cell">
          <span class="stat-number" data-count-target="${st.value}" data-count-suffix="${escapeHtml(st.suffix)}">0${escapeHtml(st.suffix)}</span>
          <span class="stat-label">${escapeHtml(st.label)}</span>
        </div>`
      )
      .join("");
  }

  function buildNavigation() {
    const sections = Array.from(document.querySelectorAll("main section[data-folio]"));
    const rail = document.getElementById("folioRailList");
    const mobileList = document.getElementById("mobileNavList");

    const markup = sections
      .filter((sec) => sec.style.display !== "none")
      .map(
        (sec) => `
        <li>
          <a href="#${sec.id}" class="folio-rail-link" data-nav-target="${sec.id}">
            <span class="folio-num">§${sec.dataset.folio}</span>
            <span>${escapeHtml(sec.dataset.label)}</span>
          </a>
        </li>`
      )
      .join("");

    rail.innerHTML = markup;
    mobileList.innerHTML = sections
      .filter((sec) => sec.style.display !== "none")
      .map(
        (sec) => `
        <li>
          <a href="#${sec.id}" data-nav-target="${sec.id}">
            <span class="folio-num">§${sec.dataset.folio}</span>
            <span>${escapeHtml(sec.dataset.label)}</span>
          </a>
        </li>`
      )
      .join("");
  }

  /* ------------------------------------------------------------------------
     3. ROTATING HERO THEME & PARALLAX EMBLEM
     ------------------------------------------------------------------------ */
  function initHeroEffects() {
    const themes = DATA.profile.rotatingThemes || [];
    const target = document.getElementById("rotatingTheme");
    if (target && themes.length) {
      let idx = 0;
      target.textContent = themes[0];
      if (!prefersReducedMotion) {
        window.setInterval(() => {
          target.classList.add("is-fading");
          window.setTimeout(() => {
            idx = (idx + 1) % themes.length;
            target.textContent = themes[idx];
            target.classList.remove("is-fading");
          }, 260);
        }, 3000);
      }
    }

    const emblem = document.getElementById("heroEmblemWrap");
    if (emblem && !prefersReducedMotion) {
      window.addEventListener(
        "scroll",
        () => {
          const y = Math.min(window.scrollY, 500);
          emblem.style.transform = `translateY(${(y * 0.04).toFixed(1)}px)`;
        },
        { passive: true }
      );
    }
  }

  /* ------------------------------------------------------------------------
     4. INTERSECTION OBSERVERS: SCROLL REVEALS, COUNTERS, ACTIVE SECTION
     ------------------------------------------------------------------------ */
  function initObservers() {
    const reveals = document.querySelectorAll("[data-reveal]");
    if (prefersReducedMotion || DATA.features.scrollAnimations === false || !("IntersectionObserver" in window)) {
      reveals.forEach((el) => el.classList.add("is-revealed"));
    } else {
      const revealObs = new IntersectionObserver(
        (entries, obs) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-revealed");
              obs.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.1 }
      );
      reveals.forEach((el) => revealObs.observe(el));
    }

    // Counters
    const counters = document.querySelectorAll("[data-count-target]");
    const runCounter = (el) => {
      if (el.dataset.counted) return;
      el.dataset.counted = "1";
      const target = Number(el.dataset.countTarget);
      const suffix = el.dataset.countSuffix || "";
      if (prefersReducedMotion) {
        el.textContent = target.toLocaleString() + suffix;
        return;
      }
      const duration = 900;
      const start = performance.now();
      const step = (now) => {
        const progress = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = Math.round(target * eased).toLocaleString() + suffix;
        if (progress < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };

    if ("IntersectionObserver" in window) {
      const countObs = new IntersectionObserver(
        (entries, obs) => {
          entries.forEach((e) => {
            if (e.isIntersecting) {
              runCounter(e.target);
              obs.unobserve(e.target);
            }
          });
        },
        { threshold: 0.25 }
      );
      counters.forEach((c) => countObs.observe(c));
    } else {
      counters.forEach(runCounter);
    }

    // Scroll Progress, Active Section & Margin Note sync
    const sections = Array.from(document.querySelectorAll("main section[data-folio]"));
    const progressEl = document.getElementById("scrollProgress");
    const backTopBtn = document.getElementById("backToTopBtn");
    const noteSection = document.getElementById("marginNoteSection");
    const notePct = document.getElementById("marginNotePct");

    const updateScrollUI = () => {
      const doc = document.documentElement;
      const maxScroll = Math.max(doc.scrollHeight - window.innerHeight, 1);
      const pct = Math.min(100, Math.max(0, Math.round((window.scrollY / maxScroll) * 100)));
      if (progressEl) progressEl.style.width = pct + "%";
      if (notePct) notePct.textContent = pct + "%";
      if (backTopBtn) backTopBtn.classList.toggle("is-visible", window.scrollY > 380);

      let current = sections[0];
      const offset = 150;
      for (const sec of sections) {
        if (sec.style.display === "none") continue;
        if (sec.getBoundingClientRect().top <= offset) {
          current = sec;
        }
      }
      if (current) {
        if (noteSection) noteSection.textContent = `§ ${current.dataset.folio} ${current.dataset.label}`;
        document.querySelectorAll("[data-nav-target]").forEach((link) => {
          link.classList.toggle("is-active", link.dataset.navTarget === current.id);
        });
      }
    };

    window.addEventListener("scroll", updateScrollUI, { passive: true });
    updateScrollUI();
  }

  /* ------------------------------------------------------------------------
     5. TIMELINE, RESEARCH INTERESTS & NEWS
     ------------------------------------------------------------------------ */
  function renderTimeline() {
    const list = document.getElementById("timelineList");
    list.innerHTML = DATA.timeline
      .map(
        (item, i) => `
        <li class="timeline-item ${i === 0 ? "is-open" : ""}">
          <button type="button" class="timeline-trigger" aria-expanded="${i === 0 ? "true" : "false"}">
            <span>
              <span class="timeline-period">${escapeHtml(item.period)} · ${escapeHtml(item.kind)}</span>
              <span class="timeline-title">${escapeHtml(item.title)}</span>
              <span class="timeline-place">${escapeHtml(item.place)}</span>
            </span>
            <span class="timeline-chevron" aria-hidden="true">▾</span>
          </button>
          <div class="timeline-details">
            <p style="margin: 0 0 0.4rem;"><strong>${escapeHtml(item.summary)}</strong></p>
            <p style="margin: 0; color: var(--ink-muted);">${escapeHtml(item.details)}</p>
          </div>
        </li>`
      )
      .join("");

    list.addEventListener("click", (e) => {
      const btn = e.target.closest(".timeline-trigger");
      if (!btn) return;
      const item = btn.closest(".timeline-item");
      const isOpen = item.classList.toggle("is-open");
      btn.setAttribute("aria-expanded", String(isOpen));
    });
  }

  function renderResearchAndNews() {
    document.getElementById("interestsGrid").innerHTML = DATA.researchInterests
      .map(
        (item) => `
        <article class="broadsheet-card">
          <span class="card-code">${escapeHtml(item.code)}</span>
          <h3>${escapeHtml(item.title)}</h3>
          <p style="margin: 0; color: var(--ink-muted);">${escapeHtml(item.description)}</p>
        </article>`
      )
      .join("");

    document.getElementById("newsList").innerHTML = DATA.news
      .map(
        (n) => `
        <div class="news-row">
          <span class="news-date">${escapeHtml(n.date)}</span>
          <span class="badge badge-accent">${escapeHtml(n.tag)}</span>
          <div>
            <strong>${escapeHtml(n.title)}</strong>
            <div style="font-size: 0.9rem; color: var(--ink-muted);">${escapeHtml(n.summary)}</div>
          </div>
        </div>`
      )
      .join("");
  }

  /* ------------------------------------------------------------------------
     6. PUBLICATIONS: SVG CHART, SEARCH, FILTERS, SORT, ABSTRACT & CITATION COPY
     ------------------------------------------------------------------------ */
  function formatCitation(pub, fmt) {
    if (fmt === "IEEE") {
      return `${pub.authors}, "${pub.title}," ${pub.venue}, ${pub.year}. doi:${pub.doi}`;
    }
    if (fmt === "BibTeX") {
      const key = "narayanan" + pub.year + pub.id.replace(/\D/g, "");
      const entryType = pub.type === "Conference" ? "inproceedings" : pub.type === "Book Chapter" ? "incollection" : "article";
      const containerKey = pub.type === "Journal" ? "journal" : "booktitle";
      return `@${entryType}{${key},\n  author = {${pub.authors}},\n  title = {${pub.title}},\n  ${containerKey} = {${pub.venue}},\n  year = {${pub.year}},\n  doi = {${pub.doi}}\n}`;
    }
    return `${pub.authors} (${pub.year}). ${pub.title}. ${pub.venue}. https://doi.org/${pub.doi}`;
  }

  function renderPublicationsChart() {
    const svg = document.getElementById("pubChartSvg");
    if (!svg) return;

    const yearMap = new Map();
    DATA.publications.forEach((p) => {
      const cur = yearMap.get(p.year) || { count: 0, citations: 0 };
      cur.count += 1;
      cur.citations += p.citations;
      yearMap.set(p.year, cur);
    });
    const years = Array.from(yearMap.keys()).sort((a, b) => a - b);
    const maxCount = Math.max(...years.map((y) => yearMap.get(y).count), 1);

    const w = 720;
    const h = 190;
    const padL = 40;
    const padB = 34;
    const plotW = w - padL - 20;
    const plotH = h - padB - 24;
    const slotW = plotW / years.length;
    const barW = Math.min(48, slotW * 0.56);

    let markup = `<line x1="${padL}" y1="${h - padB}" x2="${w - 16}" y2="${h - padB}" stroke="var(--rule-strong)" stroke-width="1"/>`;

    years.forEach((yr, idx) => {
      const info = yearMap.get(yr);
      const barH = Math.max(12, (info.count / maxCount) * plotH);
      const x = padL + idx * slotW + (slotW - barW) / 2;
      const y = h - padB - barH;
      const active = String(state.pubYear) === String(yr);

      markup += `
        <g class="chart-bar-btn" data-chart-year="${yr}" tabindex="0" role="button" aria-label="Filter publications from ${yr}: ${info.count} works, ${info.citations} citations">
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}"
            fill="${active ? "var(--accent)" : "var(--ink-muted)"}" fill-opacity="${active ? "1" : "0.45"}" rx="1"/>
          <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="11" fill="var(--ink)">${info.count} (${info.citations}c)</text>
          <text x="${(x + barW / 2).toFixed(1)}" y="${h - 12}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="11" fill="${active ? "var(--accent-ink)" : "var(--ink-muted)"}">${yr}</text>
        </g>`;
    });

    svg.innerHTML = markup;
  }

  function initPublicationControls() {
    const pubs = DATA.publications;
    const years = Array.from(new Set(pubs.map((p) => p.year))).sort((a, b) => b - a);
    const types = Array.from(new Set(pubs.map((p) => p.type)));
    const tags = Array.from(new Set(pubs.flatMap((p) => p.tags)));

    const yearSel = document.getElementById("pubYearFilter");
    years.forEach((y) => yearSel.insertAdjacentHTML("beforeend", `<option value="${y}">${y}</option>`));

    const typeSel = document.getElementById("pubTypeFilter");
    types.forEach((t) => typeSel.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`));

    const tagStrip = document.getElementById("pubTagStrip");
    tagStrip.innerHTML =
      `<button type="button" class="filter-pill" data-pub-tag="all" aria-pressed="true">All Topics</button>` +
      tags
        .map((tag) => `<button type="button" class="filter-pill" data-pub-tag="${escapeHtml(tag)}" aria-pressed="false">${escapeHtml(tag)}</button>`)
        .join("");

    document.getElementById("pubSearch").addEventListener("input", (e) => {
      state.pubSearch = e.target.value.trim().toLowerCase();
      renderPublications();
    });
    yearSel.addEventListener("change", (e) => {
      state.pubYear = e.target.value;
      renderPublicationsChart();
      renderPublications();
    });
    typeSel.addEventListener("change", (e) => {
      state.pubType = e.target.value;
      renderPublications();
    });
    document.getElementById("pubSort").addEventListener("change", (e) => {
      state.pubSort = e.target.value;
      renderPublications();
    });

    tagStrip.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pub-tag]");
      if (!btn) return;
      state.pubTag = btn.dataset.pubTag;
      tagStrip.querySelectorAll("[data-pub-tag]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      renderPublications();
    });

    document.querySelectorAll("[data-cite-fmt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.citeFmt = btn.dataset.citeFmt;
        document.querySelectorAll("[data-cite-fmt]").forEach((b) => {
          const active = b === btn;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", String(active));
        });
      });
    });

    document.getElementById("resetPubFiltersBtn").addEventListener("click", () => {
      state.pubSearch = "";
      state.pubYear = "all";
      state.pubType = "all";
      state.pubTag = "all";
      state.pubSort = "year-desc";
      document.getElementById("pubSearch").value = "";
      yearSel.value = "all";
      typeSel.value = "all";
      document.getElementById("pubSort").value = "year-desc";
      tagStrip.querySelectorAll("[data-pub-tag]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pubTag === "all")));
      renderPublicationsChart();
      renderPublications();
    });

    const chartSvg = document.getElementById("pubChartSvg");
    const selectChartYear = (bar) => {
      const yr = bar.dataset.chartYear;
      state.pubYear = state.pubYear === yr ? "all" : yr;
      yearSel.value = state.pubYear;
      renderPublicationsChart();
      renderPublications();
    };
    chartSvg.addEventListener("click", (e) => {
      const bar = e.target.closest("[data-chart-year]");
      if (bar) selectChartYear(bar);
    });
    chartSvg.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        const bar = e.target.closest("[data-chart-year]");
        if (bar) {
          e.preventDefault();
          selectChartYear(bar);
        }
      }
    });

    const pubList = document.getElementById("pubList");
    pubList.addEventListener("click", (e) => {
      const absBtn = e.target.closest("[data-toggle-abstract]");
      if (absBtn) {
        const card = absBtn.closest(".pub-item");
        const expanded = card.classList.toggle("is-expanded");
        absBtn.setAttribute("aria-expanded", String(expanded));
        absBtn.textContent = expanded ? "Hide Abstract" : "Read Abstract";
        return;
      }

      const copyBtn = e.target.closest("[data-copy-pub]");
      if (copyBtn) {
        const pub = DATA.publications.find((p) => p.id === copyBtn.dataset.copyPub);
        if (!pub) return;
        const citeText = formatCitation(pub, state.citeFmt);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(citeText).then(
            () => showToast(`${state.citeFmt} citation copied`),
            () => showToast(`${state.citeFmt} prepared`)
          );
        } else {
          showToast(`${state.citeFmt} citation ready`);
        }
      }
    });

    renderPublicationsChart();
    renderPublications();
  }

  function renderPublications() {
    let items = DATA.publications.filter((p) => {
      const matchYear = state.pubYear === "all" || String(p.year) === String(state.pubYear);
      const matchType = state.pubType === "all" || p.type === state.pubType;
      const matchTag = state.pubTag === "all" || p.tags.includes(state.pubTag);
      const hay = `${p.title} ${p.authors} ${p.venue} ${p.tags.join(" ")}`.toLowerCase();
      const matchSearch = !state.pubSearch || hay.includes(state.pubSearch);
      return matchYear && matchType && matchTag && matchSearch;
    });

    if (state.pubSort === "year-desc") items.sort((a, b) => b.year - a.year || b.citations - a.citations);
    else if (state.pubSort === "year-asc") items.sort((a, b) => a.year - b.year);
    else if (state.pubSort === "citations-desc") items.sort((a, b) => b.citations - a.citations);

    document.getElementById("pubResultCount").textContent = `Showing ${items.length} of ${DATA.publications.length} works`;

    const list = document.getElementById("pubList");
    if (!items.length) {
      list.innerHTML = `<div class="broadsheet-card"><p style="margin:0;">No publications match your current filter selection.</p></div>`;
      return;
    }

    list.innerHTML = items
      .map(
        (p) => `
        <article class="pub-item">
          <div class="pub-top">
            <span>${escapeHtml(p.year)} · ${escapeHtml(p.type)} · ${escapeHtml(p.venue)}</span>
            <strong>${p.citations} citations</strong>
          </div>
          <h3 class="pub-title">${escapeHtml(p.title)}</h3>
          <p class="pub-authors">${escapeHtml(p.authors)} · DOI: ${escapeHtml(p.doi)}</p>
          <div class="pub-actions">
            <button type="button" class="btn btn-sm btn-secondary" data-toggle-abstract="${p.id}" aria-expanded="false">Read Abstract</button>
            <button type="button" class="btn btn-sm btn-primary" data-copy-pub="${p.id}">Copy Citation</button>
            ${p.tags.map((t) => `<span class="badge">${escapeHtml(t)}</span>`).join("")}
          </div>
          <div class="pub-abstract">
            <p style="margin: 0;">${escapeHtml(p.abstract)}</p>
          </div>
        </article>`
      )
      .join("");
  }

  /* ------------------------------------------------------------------------
     7. PROJECTS, TEACHING, FAQ, AWARDS/PATENTS/STUDENTS, TALKS & TESTIMONIALS
     ------------------------------------------------------------------------ */
  function initTabbedSections() {
    // Projects
    const projTabs = ["All", "Ongoing", "Completed"];
    const projTabEl = document.getElementById("projectTabs");
    projTabEl.innerHTML = projTabs
      .map((t) => `<button type="button" class="filter-pill" data-proj-tab="${t}" aria-pressed="${t === state.projectTab}">${t}</button>`)
      .join("");
    projTabEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-proj-tab]");
      if (!btn) return;
      state.projectTab = btn.dataset.projTab;
      projTabEl.querySelectorAll("[data-proj-tab]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      renderProjects();
    });
    renderProjects();

    // Courses
    const levels = ["All", ...Array.from(new Set(DATA.courses.map((c) => c.level)))];
    const courseTabEl = document.getElementById("courseTabs");
    courseTabEl.innerHTML = levels
      .map((l) => `<button type="button" class="filter-pill" data-course-tab="${escapeHtml(l)}" aria-pressed="${l === state.courseTab}">${escapeHtml(l)}</button>`)
      .join("");
    courseTabEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-course-tab]");
      if (!btn) return;
      state.courseTab = btn.dataset.courseTab;
      courseTabEl.querySelectorAll("[data-course-tab]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      renderCourses();
    });
    renderCourses();

    // Recognition tabs (Awards / Patents / Students)
    const recTabs = document.getElementById("recognitionTabs");
    recTabs.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-rec-tab]");
      if (!btn) return;
      state.recTab = btn.dataset.recTab;
      recTabs.querySelectorAll("[data-rec-tab]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      renderRecognition();
    });

    const awardCats = ["All", ...Array.from(new Set(DATA.awards.map((a) => a.category)))];
    const awardCatEl = document.getElementById("awardCategoryFilter");
    awardCatEl.innerHTML = awardCats
      .map((c) => `<button type="button" class="filter-pill" data-award-cat="${escapeHtml(c)}" aria-pressed="${c === state.awardCat}">${escapeHtml(c)}</button>`)
      .join("");
    awardCatEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-award-cat]");
      if (!btn) return;
      state.awardCat = btn.dataset.awardCat;
      awardCatEl.querySelectorAll("[data-award-cat]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      renderRecognition();
    });
    renderRecognition();
  }

  function renderProjects() {
    const items = DATA.projects.filter((p) => state.projectTab === "All" || p.status === state.projectTab);
    document.getElementById("projectsGrid").innerHTML = items
      .map(
        (p) => `
        <article class="broadsheet-card">
          <div style="display:flex; justify-content:space-between; gap:0.5rem; margin-bottom:0.4rem;">
            <span class="badge badge-accent">${escapeHtml(p.status)}</span>
            <span class="card-code">${escapeHtml(p.period)}</span>
          </div>
          <h3>${escapeHtml(p.title)}</h3>
          <p style="margin:0 0 0.65rem; color:var(--ink-muted);">${escapeHtml(p.summary)}</p>
          <div style="font-family:var(--font-mono); font-size:0.75rem; color:var(--ink-muted);">${escapeHtml(p.role)} · ${escapeHtml(p.funder)}</div>
        </article>`
      )
      .join("");
  }

  function renderCourses() {
    const items = DATA.courses.filter((c) => state.courseTab === "All" || c.level === state.courseTab);
    document.getElementById("coursesGrid").innerHTML = items
      .map(
        (c) => `
        <article class="broadsheet-card">
          <div style="display:flex; justify-content:space-between; gap:0.5rem; margin-bottom:0.4rem;">
            <span class="card-code">${escapeHtml(c.code)}</span>
            <span class="badge">${escapeHtml(c.level)} · ${c.credits} Cr</span>
          </div>
          <h3>${escapeHtml(c.title)}</h3>
          <p style="margin:0; color:var(--ink-muted);">${escapeHtml(c.summary)}</p>
        </article>`
      )
      .join("");
  }

  function renderRecognition() {
    const grid = document.getElementById("recognitionGrid");
    const catBar = document.getElementById("awardCategoryFilter");
    catBar.style.display = state.recTab === "awards" ? "flex" : "none";

    if (state.recTab === "awards") {
      const items = DATA.awards.filter((a) => state.awardCat === "All" || a.category === state.awardCat);
      grid.innerHTML = items
        .map(
          (a) => `
          <article class="broadsheet-card">
            <div style="display:flex; justify-content:space-between; margin-bottom:0.4rem;">
              <span class="card-code">${escapeHtml(a.year)}</span>
              <span class="badge badge-accent">${escapeHtml(a.category)}</span>
            </div>
            <h3>${escapeHtml(a.title)}</h3>
            <p style="margin:0; color:var(--ink-muted);">${escapeHtml(a.body)}</p>
          </article>`
        )
        .join("");
    } else if (state.recTab === "patents") {
      grid.innerHTML = DATA.patents
        .map(
          (pt) => `
          <article class="broadsheet-card">
            <div style="display:flex; justify-content:space-between; margin-bottom:0.4rem;">
              <span class="card-code">${escapeHtml(pt.number)}</span>
              <span class="badge badge-accent">${escapeHtml(pt.status)}</span>
            </div>
            <h3>${escapeHtml(pt.title)}</h3>
            <p style="margin:0; color:var(--ink-muted);">${escapeHtml(pt.summary)}</p>
          </article>`
        )
        .join("");
    } else {
      grid.innerHTML = DATA.students
        .map(
          (s) => `
          <article class="broadsheet-card">
            <div style="display:flex; justify-content:space-between; margin-bottom:0.4rem;">
              <span class="badge badge-accent">${escapeHtml(s.degree)} · ${escapeHtml(s.status)}</span>
              <span class="card-code">${escapeHtml(s.year)}</span>
            </div>
            <h3>${escapeHtml(s.name)}</h3>
            <p style="margin:0; color:var(--ink-muted);">${escapeHtml(s.topic)}</p>
          </article>`
        )
        .join("");
    }
  }

  function initFaqAndTalks() {
    document.getElementById("faqList").innerHTML = DATA.faqs
      .map(
        (f, idx) => `
        <div class="faq-item ${idx === 0 ? "is-open" : ""}">
          <button type="button" class="faq-btn" aria-expanded="${idx === 0 ? "true" : "false"}">
            <span>${escapeHtml(f.q)}</span>
            <span aria-hidden="true">${idx === 0 ? "−" : "+"}</span>
          </button>
          <div class="faq-panel">${escapeHtml(f.a)}</div>
        </div>`
      )
      .join("");

    document.getElementById("faqList").addEventListener("click", (e) => {
      const btn = e.target.closest(".faq-btn");
      if (!btn) return;
      const item = btn.closest(".faq-item");
      const open = item.classList.toggle("is-open");
      btn.setAttribute("aria-expanded", String(open));
      btn.lastElementChild.textContent = open ? "−" : "+";
    });

    document.getElementById("talksGrid").innerHTML = DATA.talks
      .map(
        (tk) => `
        <article class="broadsheet-card">
          <div style="display:flex; justify-content:space-between; margin-bottom:0.4rem;">
            <span class="badge badge-accent">${escapeHtml(tk.type)}</span>
            <span class="card-code">${escapeHtml(tk.date)}</span>
          </div>
          <h3>${escapeHtml(tk.title)}</h3>
          <p style="margin:0; color:var(--ink-muted);">${escapeHtml(tk.event)} · ${escapeHtml(tk.location)}</p>
        </article>`
      )
      .join("");

    // Testimonials Carousel
    const renderSlide = () => {
      const list = DATA.testimonials;
      const t = list[state.testimonialIdx];
      document.getElementById("testimonialQuote").textContent = `“${t.quote}”`;
      document.getElementById("testimonialAuthor").textContent = t.author + " — ";
      document.getElementById("testimonialRole").textContent = t.role;
      document.getElementById("testimonialDots").innerHTML = list
        .map(
          (_, i) =>
            `<button type="button" class="carousel-dot" data-slide-idx="${i}" aria-label="View testimonial ${i + 1}" aria-current="${i === state.testimonialIdx}"></button>`
        )
        .join("");
    };

    document.getElementById("prevTestimonialBtn").addEventListener("click", () => {
      state.testimonialIdx = (state.testimonialIdx - 1 + DATA.testimonials.length) % DATA.testimonials.length;
      renderSlide();
    });
    document.getElementById("nextTestimonialBtn").addEventListener("click", () => {
      state.testimonialIdx = (state.testimonialIdx + 1) % DATA.testimonials.length;
      renderSlide();
    });
    document.getElementById("testimonialDots").addEventListener("click", (e) => {
      const dot = e.target.closest("[data-slide-idx]");
      if (!dot) return;
      state.testimonialIdx = Number(dot.dataset.slideIdx);
      renderSlide();
    });
    renderSlide();
  }

  /* ------------------------------------------------------------------------
     8. GALLERY & LIGHTBOX WITH KEYBOARD ARROWS + TOUCH SWIPE
     ------------------------------------------------------------------------ */
  function initGalleryLightbox() {
    const grid = document.getElementById("galleryGrid");
    const modal = document.getElementById("lightboxModal");
    const imgEl = document.getElementById("lightboxImg");
    const titleEl = document.getElementById("lightboxTitle");
    const capEl = document.getElementById("lightboxCaption");
    const idxEl = document.getElementById("lightboxIndex");

    grid.innerHTML = DATA.gallery
      .map(
        (g, idx) => `
        <button type="button" class="gallery-card" data-gallery-idx="${idx}">
          <img src="${g.src}" alt="${escapeHtml(g.alt)}" loading="lazy" />
          <div class="gallery-caption">${escapeHtml(g.title)}</div>
          <div class="card-code" style="margin-top:0.25rem;">${escapeHtml(g.category)}</div>
        </button>`
      )
      .join("");

    const updateLightbox = () => {
      const g = DATA.gallery[state.lightboxIdx];
      imgEl.src = g.src;
      imgEl.alt = g.alt;
      titleEl.textContent = g.title;
      capEl.textContent = g.caption;
      idxEl.textContent = `${state.lightboxIdx + 1} / ${DATA.gallery.length}`;
    };

    const openLightbox = (idx) => {
      state.lightboxIdx = idx;
      updateLightbox();
      modal.classList.add("is-open");
      document.getElementById("lightboxCloseBtn").focus();
    };

    const closeLightbox = () => modal.classList.remove("is-open");
    const stepLightbox = (delta) => {
      state.lightboxIdx = (state.lightboxIdx + delta + DATA.gallery.length) % DATA.gallery.length;
      updateLightbox();
    };

    grid.addEventListener("click", (e) => {
      const card = e.target.closest("[data-gallery-idx]");
      if (card) openLightbox(Number(card.dataset.galleryIdx));
    });
    document.getElementById("lightboxCloseBtn").addEventListener("click", closeLightbox);
    document.getElementById("lightboxPrevBtn").addEventListener("click", () => stepLightbox(-1));
    document.getElementById("lightboxNextBtn").addEventListener("click", () => stepLightbox(1));
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeLightbox();
    });

    // Touch swipe inside lightbox
    let touchStartX = 0;
    modal.addEventListener(
      "touchstart",
      (e) => {
        touchStartX = e.changedTouches[0].clientX;
      },
      { passive: true }
    );
    modal.addEventListener(
      "touchend",
      (e) => {
        const dx = e.changedTouches[0].clientX - touchStartX;
        if (Math.abs(dx) > 45) stepLightbox(dx < 0 ? 1 : -1);
      },
      { passive: true }
    );

    initGalleryLightbox.step = stepLightbox;
    initGalleryLightbox.close = closeLightbox;
    initGalleryLightbox.isOpen = () => modal.classList.contains("is-open");
  }

  /* ------------------------------------------------------------------------
     9. OFFICE HOURS WIDGET & CONTACT FORM LIVE VALIDATION
     ------------------------------------------------------------------------ */
  function initContactAndOfficeHours() {
    const slotWrap = document.getElementById("officeHoursSlots");
    const slotStatus = document.getElementById("officeHoursStatus");

    const renderSlots = () => {
      slotWrap.innerHTML = DATA.officeHoursSlots
        .map(
          (d) => `
          <div class="office-day-block">
            <div class="office-day-title">${escapeHtml(d.day)}</div>
            <div class="slot-row">
              ${d.slots
                .map((t) => {
                  const key = `${d.day} @ ${t} IST`;
                  const sel = state.selectedSlot === key;
                  return `<button type="button" class="slot-btn ${sel ? "is-selected" : ""}" data-slot="${escapeHtml(key)}" aria-pressed="${sel}">${escapeHtml(t)}</button>`;
                })
                .join("")}
            </div>
          </div>`
        )
        .join("");

      slotStatus.textContent = state.selectedSlot
        ? `Reserved slot (preview): ${state.selectedSlot}`
        : "Select an available time slot above.";
    };

    slotWrap.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-slot]");
      if (!btn) return;
      state.selectedSlot = btn.dataset.slot;
      Store.set("officeSlot", state.selectedSlot);
      renderSlots();
      showToast("Office hour slot selected");
    });
    renderSlots();

    // Form live validation + character counter
    const form = document.getElementById("contactForm");
    const nameIn = document.getElementById("senderName");
    const emailIn = document.getElementById("senderEmail");
    const subIn = document.getElementById("senderSubject");
    const msgIn = document.getElementById("senderMessage");
    const counter = document.getElementById("msgCounter");
    const banner = document.getElementById("formSuccessBanner");

    const validateField = (input, errId, checkFn) => {
      const msg = checkFn(input.value.trim());
      document.getElementById(errId).textContent = msg;
      input.setAttribute("aria-invalid", String(Boolean(msg)));
      return !msg;
    };

    const checks = {
      name: (v) => (v.length < 2 ? "Please enter at least 2 characters." : ""),
      email: (v) => (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? "Enter a valid email address." : ""),
      subject: (v) => (v.length < 4 ? "Subject must be at least 4 characters." : ""),
      message: (v) => (v.length < 15 ? "Please provide at least 15 characters." : "")
    };

    nameIn.addEventListener("input", () => validateField(nameIn, "errName", checks.name));
    emailIn.addEventListener("input", () => validateField(emailIn, "errEmail", checks.email));
    subIn.addEventListener("input", () => validateField(subIn, "errSubject", checks.subject));
    msgIn.addEventListener("input", () => {
      counter.textContent = `${msgIn.value.length} / 500`;
      validateField(msgIn, "errMessage", checks.message);
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const ok =
        validateField(nameIn, "errName", checks.name) &
        validateField(emailIn, "errEmail", checks.email) &
        validateField(subIn, "errSubject", checks.subject) &
        validateField(msgIn, "errMessage", checks.message);
      if (!ok) {
        showToast("Please fix highlighted form fields");
        return;
      }
      banner.classList.add("is-visible");
      form.reset();
      counter.textContent = "0 / 500";
      showToast("Inquiry validated locally");
    });
  }

  /* ------------------------------------------------------------------------
     10. SIGNATURE INTERACTIONS: READING MODE, TEXT SIZE, DRAGGABLE MARGIN NOTE
     ------------------------------------------------------------------------ */
  function initSignatureFeatures() {
    // Text size controls
    document.getElementById("textSizeGroup").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-text-size]");
      if (!btn) return;
      const act = btn.dataset.textSize;
      if (act === "inc") state.textScale = Math.min(1.2, +(state.textScale + 0.08).toFixed(2));
      else if (act === "dec") state.textScale = Math.max(0.88, +(state.textScale - 0.08).toFixed(2));
      else state.textScale = 1;
      Store.set("textScale", state.textScale);
      applyThemeAndPrefs();
      showToast(`Text scale ${Math.round(state.textScale * 100)}%`);
    });

    // Reading mode toggle
    document.getElementById("readingModeBtn").addEventListener("click", () => {
      state.readingMode = !state.readingMode;
      Store.set("readingMode", state.readingMode);
      applyThemeAndPrefs();
      showToast(state.readingMode ? "Reading Mode enabled" : "Broadsheet layout restored");
    });

    // Draggable Reading Progress Margin Note
    const note = document.getElementById("marginNote");
    const handle = document.getElementById("marginNoteHandle");
    const collapseBtn = document.getElementById("marginNoteCollapseBtn");
    const noteInput = document.getElementById("marginNoteText");

    noteInput.value = Store.get("marginNoteText", "");
    noteInput.addEventListener("input", () => Store.set("marginNoteText", noteInput.value));

    collapseBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const collapsed = note.classList.toggle("is-collapsed");
      collapseBtn.setAttribute("aria-expanded", String(!collapsed));
      collapseBtn.textContent = collapsed ? "+" : "—";
    });

    let dragState = null;
    const clampPosition = (left, top) => {
      const maxX = Math.max(8, window.innerWidth - note.offsetWidth - 8);
      const maxY = Math.max(8, window.innerHeight - note.offsetHeight - 8);
      return {
        left: Math.min(Math.max(8, left), maxX),
        top: Math.min(Math.max(8, top), maxY)
      };
    };

    handle.addEventListener("pointerdown", (e) => {
      if (e.target === collapseBtn) return;
      const rect = note.getBoundingClientRect();
      note.style.left = rect.left + "px";
      note.style.top = rect.top + "px";
      note.style.right = "auto";
      note.style.bottom = "auto";
      dragState = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
      handle.setPointerCapture(e.pointerId);
    });

    handle.addEventListener("pointermove", (e) => {
      if (!dragState) return;
      const pos = clampPosition(e.clientX - dragState.dx, e.clientY - dragState.dy);
      note.style.left = pos.left + "px";
      note.style.top = pos.top + "px";
    });

    const endDrag = () => {
      dragState = null;
    };
    handle.addEventListener("pointerup", endDrag);
    handle.addEventListener("pointercancel", endDrag);

    // Keyboard arrow nudge for accessibility
    handle.addEventListener("keydown", (e) => {
      const step = 18;
      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
      e.preventDefault();
      const rect = note.getBoundingClientRect();
      let left = rect.left;
      let top = rect.top;
      if (e.key === "ArrowLeft") left -= step;
      if (e.key === "ArrowRight") left += step;
      if (e.key === "ArrowUp") top -= step;
      if (e.key === "ArrowDown") top += step;
      const pos = clampPosition(left, top);
      note.style.right = "auto";
      note.style.bottom = "auto";
      note.style.left = pos.left + "px";
      note.style.top = pos.top + "px";
    });
  }

  /* ------------------------------------------------------------------------
     11. GLOBAL HEADER CONTROLS, MOBILE DRAWER & KEYBOARD SHORTCUTS
     ------------------------------------------------------------------------ */
  function initGlobalControls() {
    document.getElementById("themeToggleBtn").addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      Store.set("theme", state.theme);
      applyThemeAndPrefs();
    });

    document.getElementById("accentPicker").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-accent-pick]");
      if (!btn) return;
      state.accent = btn.dataset.accentPick;
      Store.set("accent", state.accent);
      applyThemeAndPrefs();
    });

    const mobileBtn = document.getElementById("mobileMenuBtn");
    const mobileDrawer = document.getElementById("mobileDrawer");
    const toggleDrawer = (forceOpen) => {
      const open = typeof forceOpen === "boolean" ? forceOpen : !mobileDrawer.classList.contains("is-open");
      mobileDrawer.classList.toggle("is-open", open);
      mobileBtn.setAttribute("aria-expanded", String(open));
    };

    mobileBtn.addEventListener("click", () => toggleDrawer());
    mobileDrawer.addEventListener("click", (e) => {
      if (e.target.closest("a")) toggleDrawer(false);
    });

    document.getElementById("backToTopBtn").addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
    });

    const scModal = document.getElementById("shortcutsModal");
    const openShortcuts = () => scModal.classList.add("is-open");
    const closeShortcuts = () => scModal.classList.remove("is-open");

    document.getElementById("shortcutsBtn").addEventListener("click", openShortcuts);
    document.getElementById("shortcutsCloseBtn").addEventListener("click", closeShortcuts);
    scModal.addEventListener("click", (e) => {
      if (e.target === scModal) closeShortcuts();
    });

    document.addEventListener("keydown", (e) => {
      const tag = (document.activeElement && document.activeElement.tagName) || "";
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(tag);

      if (e.key === "Escape") {
        if (initGalleryLightbox.isOpen && initGalleryLightbox.isOpen()) initGalleryLightbox.close();
        closeShortcuts();
        toggleDrawer(false);
        return;
      }

      if (initGalleryLightbox.isOpen && initGalleryLightbox.isOpen()) {
        if (e.key === "ArrowLeft") initGalleryLightbox.step(-1);
        if (e.key === "ArrowRight") initGalleryLightbox.step(1);
        return;
      }

      if (typing) return;

      if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        e.preventDefault();
        scModal.classList.toggle("is-open");
      } else if (e.key === "/") {
        e.preventDefault();
        const search = document.getElementById("pubSearch");
        search.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "center" });
        search.focus();
      } else if (e.key.toLowerCase() === "t") {
        document.getElementById("themeToggleBtn").click();
      } else if (e.key.toLowerCase() === "r" && DATA.features.readingMode !== false) {
        document.getElementById("readingModeBtn").click();
      } else if (e.key === "+" || e.key === "=") {
        document.querySelector('[data-text-size="inc"]').click();
      } else if (e.key === "-") {
        document.querySelector('[data-text-size="dec"]').click();
      }
    });
  }

  /* ------------------------------------------------------------------------
     BOOT
     ------------------------------------------------------------------------ */
  applyFeatureFlags();
  applyThemeAndPrefs();
  populateProfile();
  buildNavigation();
  renderTimeline();
  renderResearchAndNews();
  initPublicationControls();
  initTabbedSections();
  initFaqAndTalks();
  initGalleryLightbox();
  initContactAndOfficeHours();
  initSignatureFeatures();
  initGlobalControls();
  initHeroEffects();
  initObservers();
})();
