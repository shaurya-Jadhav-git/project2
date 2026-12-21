/**
 * ==========================================================================
 * TEMPLATE 2 — DARK SWISS CHRONICLE CONTROLLER
 * ==========================================================================
 */

(function () {
  "use strict";

  const DATA = window.CHRONICLE_DATA;
  if (!DATA) return;

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const mem = {};
  const Store = {
    get(k, fallback) {
      try {
        const v = window.localStorage.getItem("t2_" + k);
        return v !== null ? JSON.parse(v) : fallback;
      } catch (_e) {
        return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : fallback;
      }
    },
    set(k, v) {
      mem[k] = v;
      try {
        window.localStorage.setItem("t2_" + k, JSON.stringify(v));
      } catch (_e) {
        /* fallback in mem */
      }
    }
  };

  function esc(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("is-visible");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("is-visible"), 2100);
  }

  const state = {
    theme: Store.get("theme", "dark"),
    accent: Store.get("accent", "vermilion"),
    scrubIdx: DATA.journeyStops.length - 1,
    pubSearch: "",
    pubYear: "all",
    pubType: "all",
    pubTag: "all",
    pubSort: "year-desc",
    citeFmt: "APA",
    projTab: "All",
    courseTab: "All",
    recTab: "awards",
    testIdx: 0,
    lbIdx: 0,
    slot: Store.get("slot", null)
  };

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    document.documentElement.setAttribute("data-accent", state.accent);
    const isLight = state.theme === "light";
    const btn = document.getElementById("themeToggleBtn");
    const txt = document.getElementById("themeToggleText");
    if (btn && txt) {
      btn.setAttribute("aria-pressed", String(isLight));
      txt.textContent = isLight ? "Dark Mode" : "Light Mode";
    }
    document.querySelectorAll("[data-accent-pick]").forEach((sw) => {
      sw.setAttribute("aria-pressed", String(sw.dataset.accentPick === state.accent));
    });
  }

  function applyFlags() {
    const f = DATA.features || {};
    if (f.cursorGlow === false || prefersReducedMotion) {
      document.body.classList.add("no-cursor-glow");
    }
    [
      ["themeToggleBtn", f.darkModeToggle],
      ["accentPicker", f.accentPicker],
      ["journeyScrubberDeck", f.journeyScrubber],
      ["pubChartPanel", f.publicationsChart],
      ["officeHoursWidget", f.officeHoursWidget],
      ["testimonialsCarousel", f.testimonialsCarousel],
      ["faqSection", f.faqAccordion],
      ["sec-gallery", f.galleryLightbox],
      ["shortcutsBtn", f.keyboardShortcuts]
    ].forEach(([id, enabled]) => {
      const el = document.getElementById(id);
      if (el && enabled === false) el.style.display = "none";
    });
  }

  /* ------------------------------------------------------------------------
     1. CURSOR-FOLLOWING RADIAL SPOTLIGHT GLOW (SIGNATURE #2)
     ------------------------------------------------------------------------ */
  function initCursorGlow() {
    if (prefersReducedMotion || DATA.features.cursorGlow === false) return;
    let rafPending = false;
    let mx = window.innerWidth / 2;
    let my = window.innerHeight / 3;

    window.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerType === "touch") return;
        mx = e.clientX;
        my = e.clientY;
        if (!rafPending) {
          rafPending = true;
          requestAnimationFrame(() => {
            document.documentElement.style.setProperty("--mx", mx + "px");
            document.documentElement.style.setProperty("--my", my + "px");
            rafPending = false;
          });
        }
      },
      { passive: true }
    );
  }

  /* ------------------------------------------------------------------------
     2. POPULATE PROFILE, NAVIGATION DOCK & TYPEWRITER EFFECT
     ------------------------------------------------------------------------ */
  function populateProfile() {
    const p = DATA.profile;
    document.getElementById("callsignBadge").textContent = p.initials;
    document.getElementById("callsignText").textContent = p.callsign;
    document.getElementById("heroInstitutionLine").textContent = `${p.institution} · ${p.role.split(",")[1] || "Computer Science"}`;
    document.getElementById("heroName").textContent = p.name;
    document.getElementById("heroRole").textContent = p.role;
    document.getElementById("heroTagline").textContent = p.tagline;
    document.getElementById("heroLabLocation").textContent = `${p.location} · ${p.institution}`;
    document.getElementById("aboutName").textContent = p.name;
    document.getElementById("aboutOffice").textContent = p.office;
    document.getElementById("bioPrimary").textContent = p.bioSummary;
    document.getElementById("bioSecondary").textContent = p.bioSecondary;

    const mail = document.getElementById("contactEmail");
    mail.textContent = p.email;
    mail.href = "mailto:" + p.email;
    document.getElementById("contactPhone").textContent = p.phone;
    document.getElementById("contactOffice").textContent = p.office;
    document.getElementById("contactHoursNote").textContent = "Office Hours: " + p.officeHoursNote;
    document.getElementById("footerCopy").textContent = `${p.name} · ${p.institution} · Chronicle Template (Fictional Data)`;

    document.getElementById("kpiGrid").innerHTML = p.stats
      .map(
        (s) => `
        <div class="kpi-box">
          <div class="kpi-val" data-count-target="${s.value}" data-count-suffix="${esc(s.suffix)}">0${esc(s.suffix)}</div>
          <div class="kpi-lbl">${esc(s.label)}</div>
        </div>`
      )
      .join("");
  }

  function initTyping() {
    const phrases = DATA.profile.typingPhrases || [];
    const el = document.getElementById("typedPhrase");
    if (!el || !phrases.length) return;
    if (prefersReducedMotion) {
      el.textContent = phrases[0];
      return;
    }

    let pIdx = 0;
    let cIdx = 0;
    let deleting = false;

    const tick = () => {
      const current = phrases[pIdx];
      if (!deleting) {
        cIdx += 1;
        el.textContent = current.slice(0, cIdx);
        if (cIdx >= current.length) {
          deleting = true;
          setTimeout(tick, 1800);
          return;
        }
        setTimeout(tick, 55);
      } else {
        cIdx -= 1;
        el.textContent = current.slice(0, cIdx);
        if (cIdx <= 0) {
          deleting = false;
          pIdx = (pIdx + 1) % phrases.length;
          setTimeout(tick, 320);
          return;
        }
        setTimeout(tick, 30);
      }
    };
    tick();
  }

  function buildNav() {
    const sections = Array.from(document.querySelectorAll("main section[data-node]")).filter((s) => s.style.display !== "none");
    document.getElementById("bottomDock").innerHTML = sections
      .map((s) => `<a href="#${s.id}" class="dock-link" data-nav-target="${s.id}">${s.dataset.node} ${esc(s.dataset.label)}</a>`)
      .join("");
    document.getElementById("mobileNavList").innerHTML = sections
      .map((s) => `<li><a href="#${s.id}" data-nav-target="${s.id}">${s.dataset.node} · ${esc(s.dataset.label)}</a></li>`)
      .join("");
  }

  /* ------------------------------------------------------------------------
     3. INTERACTIVE RESEARCH-JOURNEY TIMELINE SCRUBBER (SIGNATURE #1)
     ------------------------------------------------------------------------ */
  function initJourneyScrubber() {
    const stops = DATA.journeyStops || [];
    const range = document.getElementById("journeyRange");
    const pillsWrap = document.getElementById("eraPills");
    if (!stops.length || !range) return;

    range.max = String(stops.length - 1);
    range.value = String(state.scrubIdx);

    pillsWrap.innerHTML = stops
      .map(
        (st, i) =>
          `<button type="button" class="pill-btn" data-era-idx="${i}" aria-pressed="${i === state.scrubIdx}">${st.year}</button>`
      )
      .join("");

    const renderStop = () => {
      const st = stops[state.scrubIdx];
      range.value = String(state.scrubIdx);
      document.getElementById("scrubberYearBadge").textContent = String(st.year);
      document.getElementById("scrubMilestone").textContent = st.milestone;
      document.getElementById("scrubEra").textContent = st.era;
      document.getElementById("scrubFocus").textContent = st.focus;
      document.getElementById("scrubMetrics").textContent = st.metrics;

      pillsWrap.querySelectorAll("[data-era-idx]").forEach((btn) => {
        btn.setAttribute("aria-pressed", String(Number(btn.dataset.eraIdx) === state.scrubIdx));
      });

      // Draw SVG trajectory curve & glowing node
      const svg = document.getElementById("scrubberSvg");
      const pts = stops.map((s, idx) => {
        const x = 30 + (idx / Math.max(stops.length - 1, 1)) * 300;
        const y = 122 - (s.progressPct / 100) * 86;
        return { x, y, year: s.year };
      });

      const d = pts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
      const cur = pts[state.scrubIdx];

      svg.innerHTML = `
        <path d="${d}" fill="none" stroke="var(--rule)" stroke-width="2.5"/>
        <path d="${pts.slice(0, state.scrubIdx + 1).map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ")}"
          fill="none" stroke="var(--accent)" stroke-width="3"/>
        ${pts
          .map(
            (pt, i) => `
            <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${i === state.scrubIdx ? 7 : 4}"
              fill="${i <= state.scrubIdx ? "var(--accent)" : "var(--surface)"}" stroke="var(--accent)" stroke-width="2"/>
            <text x="${pt.x.toFixed(1)}" y="142" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9"
              fill="${i === state.scrubIdx ? "var(--accent-ink)" : "var(--ink-muted)"}">${pt.year}</text>`
          )
          .join("")}
        <circle cx="${cur.x.toFixed(1)}" cy="${cur.y.toFixed(1)}" r="13" fill="none" stroke="var(--accent)" stroke-opacity="0.45" stroke-width="2"/>
      `;
    };

    range.addEventListener("input", () => {
      state.scrubIdx = Number(range.value);
      renderStop();
    });

    pillsWrap.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-era-idx]");
      if (!btn) return;
      state.scrubIdx = Number(btn.dataset.eraIdx);
      renderStop();
    });

    initJourneyScrubber.step = (delta) => {
      state.scrubIdx = Math.min(stops.length - 1, Math.max(0, state.scrubIdx + delta));
      renderStop();
    };
    renderStop();
  }

  /* ------------------------------------------------------------------------
     4. TIMELINE, RESEARCH & NEWS
     ------------------------------------------------------------------------ */
  function renderProfileSections() {
    const tl = document.getElementById("careerTimeline");
    tl.innerHTML = DATA.timeline
      .map(
        (t, i) => `
        <article class="career-card ${i === 0 ? "is-open" : ""}">
          <button type="button" class="career-trigger" aria-expanded="${i === 0}">
            <div>
              <div style="font-family:var(--font-mono); font-size:0.72rem; color:var(--accent-ink);">${esc(t.period)} · ${esc(t.kind)}</div>
              <strong style="display:block; margin:0.15rem 0;">${esc(t.title)}</strong>
              <span style="font-size:0.86rem; color:var(--ink-muted);">${esc(t.place)}</span>
            </div>
            <span aria-hidden="true" style="font-family:var(--font-mono);">▾</span>
          </button>
          <div class="career-body">
            <p style="margin:0.6rem 0 0.35rem; color:var(--ink);"><strong>${esc(t.summary)}</strong></p>
            <p style="margin:0;">${esc(t.details)}</p>
          </div>
        </article>`
      )
      .join("");

    tl.addEventListener("click", (e) => {
      const btn = e.target.closest(".career-trigger");
      if (!btn) return;
      const card = btn.closest(".career-card");
      const open = card.classList.toggle("is-open");
      btn.setAttribute("aria-expanded", String(open));
    });

    document.getElementById("researchGrid").innerHTML = DATA.researchDomains
      .map(
        (d) => `
        <article class="swiss-panel">
          <span class="tag-chip tag-chip-accent">${esc(d.tag)}</span>
          <h3 style="font-family:var(--font-display); margin:0.55rem 0 0.4rem;">${esc(d.title)}</h3>
          <p style="margin:0; color:var(--ink-muted);">${esc(d.desc)}</p>
        </article>`
      )
      .join("");

    document.getElementById("newsTerminalList").innerHTML = DATA.news
      .map(
        (n) => `
        <div class="news-line">
          <span style="color:var(--ink-muted);">[${esc(n.date)}]</span>
          <span class="tag-chip tag-chip-accent">${esc(n.tag)}</span>
          <span>${esc(n.text)}</span>
        </div>`
      )
      .join("");
  }

  /* ------------------------------------------------------------------------
     5. PUBLICATIONS CHART (SVG LINE+AREA), SEARCH, FILTER, SORT, CITATION
     ------------------------------------------------------------------------ */
  function formatCite(p, fmt) {
    if (fmt === "IEEE") return `${p.authors}, "${p.title}," ${p.venue}, ${p.year}. doi:${p.doi}`;
    if (fmt === "BibTeX") {
      const key = "menon" + p.year + p.id.replace(/\D/g, "");
      const kind = p.type === "Conference" ? "inproceedings" : p.type === "Book Chapter" ? "incollection" : "article";
      const container = p.type === "Journal" ? "journal" : "booktitle";
      return `@${kind}{${key},\n  author = {${p.authors}},\n  title = {${p.title}},\n  ${container} = {${p.venue}},\n  year = {${p.year}},\n  doi = {${p.doi}}\n}`;
    }
    return `${p.authors} (${p.year}). ${p.title}. ${p.venue}. https://doi.org/${p.doi}`;
  }

  function renderPubChart() {
    const svg = document.getElementById("pubTrendSvg");
    if (!svg) return;
    const byYear = new Map();
    DATA.publications.forEach((p) => {
      const cur = byYear.get(p.year) || { count: 0, citations: 0 };
      cur.count += 1;
      cur.citations += p.citations;
      byYear.set(p.year, cur);
    });
    const years = Array.from(byYear.keys()).sort((a, b) => a - b);
    const maxCites = Math.max(...years.map((y) => byYear.get(y).citations), 1);

    const w = 720;
    const h = 190;
    const padL = 44;
    const padR = 26;
    const padB = 34;
    const padT = 26;
    const plotW = w - padL - padR;
    const plotH = h - padB - padT;

    const pts = years.map((yr, i) => {
      const info = byYear.get(yr);
      const x = padL + (i / Math.max(years.length - 1, 1)) * plotW;
      const y = h - padB - (info.citations / maxCites) * plotH;
      return { yr, x, y, ...info };
    });

    const lineD = pts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
    const areaD = `${lineD} L${pts[pts.length - 1].x.toFixed(1)},${h - padB} L${pts[0].x.toFixed(1)},${h - padB} Z`;

    svg.innerHTML = `
      <line x1="${padL}" y1="${h - padB}" x2="${w - padR}" y2="${h - padB}" stroke="var(--rule)" pointer-events="none" />
      <path d="${areaD}" fill="var(--accent)" fill-opacity="0.14" pointer-events="none" />
      <path d="${lineD}" fill="none" stroke="var(--accent)" stroke-width="2.5" pointer-events="none" />
      ${pts
        .map((pt) => {
          const active = String(state.pubYear) === String(pt.yr);
          return `
            <g class="chart-node" data-chart-year="${pt.yr}" tabindex="0" role="button" style="cursor:pointer;"
              aria-label="Year ${pt.yr}: ${pt.count} papers, ${pt.citations} citations">
              <rect x="${(pt.x - 24).toFixed(1)}" y="8" width="48" height="${h - 10}" fill="transparent" />
              <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${active ? 8 : 5.5}"
                fill="${active ? "var(--accent)" : "var(--surface)"}" stroke="var(--accent)" stroke-width="2.5" />
              <text x="${pt.x.toFixed(1)}" y="${(pt.y - 11).toFixed(1)}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10.5" fill="var(--ink)">${pt.count}p / ${pt.citations}c</text>
              <text x="${pt.x.toFixed(1)}" y="${h - 12}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="11"
                fill="${active ? "var(--accent-ink)" : "var(--ink-muted)"}">${pt.yr}</text>
            </g>`;
        })
        .join("")}
    `;
  }

  function initPublications() {
    const pubs = DATA.publications;
    const years = Array.from(new Set(pubs.map((p) => p.year))).sort((a, b) => b - a);
    const types = Array.from(new Set(pubs.map((p) => p.type)));
    const tags = Array.from(new Set(pubs.flatMap((p) => p.tags)));

    const yearSel = document.getElementById("pubYear");
    years.forEach((y) => yearSel.insertAdjacentHTML("beforeend", `<option value="${y}">${y}</option>`));
    const typeSel = document.getElementById("pubType");
    types.forEach((t) => typeSel.insertAdjacentHTML("beforeend", `<option value="${esc(t)}">${esc(t)}</option>`));

    const tagBox = document.getElementById("pubTagPills");
    tagBox.innerHTML =
      `<button type="button" class="pill-btn" data-pub-tag="all" aria-pressed="true">All Topics</button>` +
      tags.map((t) => `<button type="button" class="pill-btn" data-pub-tag="${esc(t)}" aria-pressed="false">${esc(t)}</button>`).join("");

    document.getElementById("pubSearch").addEventListener("input", (e) => {
      state.pubSearch = e.target.value.trim().toLowerCase();
      renderPubs();
    });
    yearSel.addEventListener("change", (e) => {
      state.pubYear = e.target.value;
      renderPubChart();
      renderPubs();
    });
    typeSel.addEventListener("change", (e) => {
      state.pubType = e.target.value;
      renderPubs();
    });
    document.getElementById("pubSort").addEventListener("change", (e) => {
      state.pubSort = e.target.value;
      renderPubs();
    });

    tagBox.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pub-tag]");
      if (!btn) return;
      state.pubTag = btn.dataset.pubTag;
      tagBox.querySelectorAll("[data-pub-tag]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      renderPubs();
    });

    document.querySelectorAll("[data-cite-fmt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.citeFmt = btn.dataset.citeFmt;
        document.querySelectorAll("[data-cite-fmt]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      });
    });

    document.getElementById("resetPubBtn").addEventListener("click", () => {
      state.pubSearch = "";
      state.pubYear = "all";
      state.pubType = "all";
      state.pubTag = "all";
      state.pubSort = "year-desc";
      document.getElementById("pubSearch").value = "";
      yearSel.value = "all";
      typeSel.value = "all";
      document.getElementById("pubSort").value = "year-desc";
      tagBox.querySelectorAll("[data-pub-tag]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pubTag === "all")));
      renderPubChart();
      renderPubs();
    });

    const chart = document.getElementById("pubTrendSvg");
    const toggleYearNode = (node) => {
      const yr = node.dataset.chartYear;
      state.pubYear = state.pubYear === yr ? "all" : yr;
      yearSel.value = state.pubYear;
      renderPubChart();
      renderPubs();
    };
    chart.addEventListener("click", (e) => {
      const node = e.target.closest("[data-chart-year]");
      if (node) toggleYearNode(node);
    });
    chart.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        const node = e.target.closest("[data-chart-year]");
        if (node) {
          e.preventDefault();
          toggleYearNode(node);
        }
      }
    });

    document.getElementById("pubList").addEventListener("click", (e) => {
      const absBtn = e.target.closest("[data-toggle-abs]");
      if (absBtn) {
        const row = absBtn.closest(".pub-row");
        const open = row.classList.toggle("is-open");
        absBtn.setAttribute("aria-expanded", String(open));
        absBtn.textContent = open ? "Hide Abstract" : "Expand Abstract";
        return;
      }
      const copyBtn = e.target.closest("[data-copy-id]");
      if (copyBtn) {
        const pub = DATA.publications.find((p) => p.id === copyBtn.dataset.copyId);
        if (!pub) return;
        const txt = formatCite(pub, state.citeFmt);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(
            () => toast(`${state.citeFmt} citation copied`),
            () => toast(`${state.citeFmt} formatted`)
          );
        } else {
          toast(`${state.citeFmt} citation prepared`);
        }
      }
    });

    renderPubChart();
    renderPubs();
  }

  function renderPubs() {
    let list = DATA.publications.filter((p) => {
      const yrOk = state.pubYear === "all" || String(p.year) === String(state.pubYear);
      const tpOk = state.pubType === "all" || p.type === state.pubType;
      const tgOk = state.pubTag === "all" || p.tags.includes(state.pubTag);
      const q = `${p.title} ${p.authors} ${p.venue} ${p.tags.join(" ")}`.toLowerCase();
      const sOk = !state.pubSearch || q.includes(state.pubSearch);
      return yrOk && tpOk && tgOk && sOk;
    });

    if (state.pubSort === "year-desc") list.sort((a, b) => b.year - a.year || b.citations - a.citations);
    else if (state.pubSort === "year-asc") list.sort((a, b) => a.year - b.year);
    else list.sort((a, b) => b.citations - a.citations);

    document.getElementById("pubCountLabel").textContent = `Showing ${list.length} of ${DATA.publications.length} papers`;
    const container = document.getElementById("pubList");
    if (!list.length) {
      container.innerHTML = `<div class="swiss-panel">No publications match the active filters.</div>`;
      return;
    }

    container.innerHTML = list
      .map(
        (p) => `
        <article class="pub-row">
          <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:0.5rem; font-family:var(--font-mono); font-size:0.74rem; color:var(--ink-muted);">
            <span>${p.year} // ${esc(p.type)} // ${esc(p.venue)}</span>
            <strong style="color:var(--accent-ink);">${p.citations} CITATIONS</strong>
          </div>
          <h3 style="font-family:var(--font-display); font-size:1.18rem; margin:0.35rem 0;">${esc(p.title)}</h3>
          <p style="margin:0 0 0.7rem; color:var(--ink-muted); font-size:0.92rem;">${esc(p.authors)} · DOI ${esc(p.doi)}</p>
          <div style="display:flex; flex-wrap:wrap; align-items:center; gap:0.45rem;">
            <button type="button" class="btn-swiss btn-sm" data-toggle-abs="${p.id}" aria-expanded="false">Expand Abstract</button>
            <button type="button" class="btn-swiss btn-sm btn-swiss-primary" data-copy-id="${p.id}">Copy Citation</button>
            ${p.tags.map((t) => `<span class="tag-chip">${esc(t)}</span>`).join("")}
          </div>
          <div class="pub-abstract-box">${esc(p.abstract)}</div>
        </article>`
      )
      .join("");
  }

  /* ------------------------------------------------------------------------
     6. PROJECTS, COURSES, STUDENTS, RECOGNITION, FAQ, TESTIMONIALS
     ------------------------------------------------------------------------ */
  function initTabsAndLists() {
    // Projects
    const cats = ["All", ...Array.from(new Set(DATA.projects.map((p) => p.category)))];
    const pTab = document.getElementById("projectTabs");
    pTab.innerHTML = cats.map((c) => `<button type="button" class="pill-btn" data-ptab="${esc(c)}" aria-pressed="${c === state.projTab}">${esc(c)}</button>`).join("");
    pTab.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-ptab]");
      if (!btn) return;
      state.projTab = btn.dataset.ptab;
      pTab.querySelectorAll("[data-ptab]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      renderProjects();
    });
    renderProjects();

    // Courses
    const levels = ["All", ...Array.from(new Set(DATA.courses.map((c) => c.level)))];
    const cTab = document.getElementById("courseTabs");
    cTab.innerHTML = levels.map((l) => `<button type="button" class="pill-btn" data-ctab="${esc(l)}" aria-pressed="${l === state.courseTab}">${esc(l)}</button>`).join("");
    cTab.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-ctab]");
      if (!btn) return;
      state.courseTab = btn.dataset.ctab;
      cTab.querySelectorAll("[data-ctab]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      renderCourses();
    });
    renderCourses();

    // Students
    document.getElementById("studentsGrid").innerHTML = DATA.students
      .map(
        (s) => `
        <div style="border:1px solid var(--rule); padding:0.75rem; border-radius:3px; background:var(--surface-alt);">
          <div style="display:flex; justify-content:space-between; font-family:var(--font-mono); font-size:0.72rem; color:var(--accent-ink);">
            <span>${esc(s.degree)}</span><span>${esc(s.status)}</span>
          </div>
          <strong style="display:block; margin:0.2rem 0;">${esc(s.name)}</strong>
          <div style="font-size:0.88rem; color:var(--ink-muted);">${esc(s.topic)}</div>
        </div>`
      )
      .join("");

    // FAQ
    const faq = document.getElementById("faqList");
    faq.innerHTML = DATA.faqs
      .map(
        (f, i) => `
        <div class="faq-row ${i === 0 ? "is-open" : ""}">
          <button type="button" class="faq-trigger" aria-expanded="${i === 0}">
            <span>${esc(f.q)}</span><span aria-hidden="true">${i === 0 ? "−" : "+"}</span>
          </button>
          <div class="faq-ans">${esc(f.a)}</div>
        </div>`
      )
      .join("");
    faq.addEventListener("click", (e) => {
      const btn = e.target.closest(".faq-trigger");
      if (!btn) return;
      const row = btn.closest(".faq-row");
      const open = row.classList.toggle("is-open");
      btn.setAttribute("aria-expanded", String(open));
      btn.lastElementChild.textContent = open ? "−" : "+";
    });

    // Recognition tabs
    const rTab = document.getElementById("recTabs");
    rTab.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-rec]");
      if (!btn) return;
      state.recTab = btn.dataset.rec;
      rTab.querySelectorAll("[data-rec]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      renderRec();
    });
    renderRec();

    // Testimonials
    const renderTest = () => {
      const t = DATA.testimonials[state.testIdx];
      document.getElementById("testQuote").textContent = `“${t.quote}”`;
      document.getElementById("testAuthor").textContent = t.author + " — ";
      document.getElementById("testRole").textContent = t.role;
      document.getElementById("testDots").innerHTML = DATA.testimonials
        .map(
          (_, i) =>
            `<button type="button" class="pill-btn" data-tidx="${i}" aria-label="Slide ${i + 1}" aria-pressed="${i === state.testIdx}" style="padding:0.2rem 0.45rem;">${i + 1}</button>`
        )
        .join("");
    };
    document.getElementById("prevTestBtn").addEventListener("click", () => {
      state.testIdx = (state.testIdx - 1 + DATA.testimonials.length) % DATA.testimonials.length;
      renderTest();
    });
    document.getElementById("nextTestBtn").addEventListener("click", () => {
      state.testIdx = (state.testIdx + 1) % DATA.testimonials.length;
      renderTest();
    });
    document.getElementById("testDots").addEventListener("click", (e) => {
      const b = e.target.closest("[data-tidx]");
      if (!b) return;
      state.testIdx = Number(b.dataset.tidx);
      renderTest();
    });
    renderTest();
  }

  function renderProjects() {
    const items = DATA.projects.filter((p) => state.projTab === "All" || p.category === state.projTab);
    document.getElementById("projectsGrid").innerHTML = items
      .map(
        (p) => `
        <article class="swiss-panel">
          <div style="display:flex; justify-content:space-between; margin-bottom:0.4rem;">
            <span class="tag-chip tag-chip-accent">${esc(p.category)}</span>
            <span style="font-family:var(--font-mono); font-size:0.74rem; color:var(--ink-muted);">${esc(p.period)}</span>
          </div>
          <h3 style="font-family:var(--font-display); margin:0 0 0.4rem;">${esc(p.title)}</h3>
          <p style="margin:0 0 0.65rem; color:var(--ink-muted);">${esc(p.summary)}</p>
          <div style="font-family:var(--font-mono); font-size:0.74rem; color:var(--accent-ink);">${esc(p.metrics)}</div>
        </article>`
      )
      .join("");
  }

  function renderCourses() {
    const items = DATA.courses.filter((c) => state.courseTab === "All" || c.level === state.courseTab);
    document.getElementById("coursesGrid").innerHTML = items
      .map(
        (c) => `
        <article class="swiss-panel">
          <div style="display:flex; justify-content:space-between; margin-bottom:0.4rem;">
            <span class="tag-chip tag-chip-accent">${esc(c.code)}</span>
            <span style="font-family:var(--font-mono); font-size:0.74rem; color:var(--ink-muted);">${esc(c.level)} · ${c.credits} Cr</span>
          </div>
          <h3 style="font-family:var(--font-display); margin:0 0 0.35rem;">${esc(c.title)}</h3>
          <p style="margin:0; color:var(--ink-muted);">${esc(c.desc)}</p>
        </article>`
      )
      .join("");
  }

  function renderRec() {
    const grid = document.getElementById("recGrid");
    if (state.recTab === "awards") {
      grid.innerHTML = DATA.awards
        .map(
          (a) => `
          <article class="swiss-panel">
            <div class="sec-kicker">${esc(a.year)} // ${esc(a.org)}</div>
            <h3 style="font-family:var(--font-display); margin:0.2rem 0 0.35rem;">${esc(a.title)}</h3>
            <p style="margin:0; color:var(--ink-muted);">${esc(a.note)}</p>
          </article>`
        )
        .join("");
    } else if (state.recTab === "patents") {
      grid.innerHTML = DATA.patents
        .map(
          (pt) => `
          <article class="swiss-panel">
            <div class="sec-kicker">${esc(pt.number)} // ${esc(pt.status)}</div>
            <h3 style="font-family:var(--font-display); margin:0.2rem 0 0.35rem;">${esc(pt.title)}</h3>
            <div style="font-family:var(--font-mono); font-size:0.76rem; color:var(--ink-muted);">Filed / Year: ${esc(pt.year)}</div>
          </article>`
        )
        .join("");
    } else {
      grid.innerHTML = DATA.talks
        .map(
          (tk) => `
          <article class="swiss-panel">
            <div class="sec-kicker">${esc(tk.date)} // ${esc(tk.role)}</div>
            <h3 style="font-family:var(--font-display); margin:0.2rem 0 0.35rem;">${esc(tk.title)}</h3>
            <p style="margin:0; color:var(--ink-muted);">${esc(tk.venue)}</p>
          </article>`
        )
        .join("");
    }
  }

  /* ------------------------------------------------------------------------
     7. GALLERY LIGHTBOX & CONTACT FORM / OFFICE HOURS
     ------------------------------------------------------------------------ */
  function initLightbox() {
    const grid = document.getElementById("galleryGrid");
    const modal = document.getElementById("lightboxModal");
    grid.innerHTML = DATA.gallery
      .map(
        (g, idx) => `
        <button type="button" class="gallery-tile" data-gidx="${idx}">
          <img src="${g.src}" alt="${esc(g.alt)}" loading="lazy" />
          <div style="font-family:var(--font-display); font-weight:700; margin-top:0.55rem;">${esc(g.title)}</div>
          <div style="font-family:var(--font-mono); font-size:0.72rem; color:var(--accent-ink);">${esc(g.category)}</div>
        </button>`
      )
      .join("");

    const sync = () => {
      const g = DATA.gallery[state.lbIdx];
      document.getElementById("lbTitle").textContent = g.title;
      const img = document.getElementById("lbImg");
      img.src = g.src;
      img.alt = g.alt;
      document.getElementById("lbCaption").textContent = g.caption;
      document.getElementById("lbIdx").textContent = `${state.lbIdx + 1} / ${DATA.gallery.length}`;
    };

    const open = (idx) => {
      state.lbIdx = idx;
      sync();
      modal.classList.add("is-open");
      document.getElementById("lbCloseBtn").focus();
    };
    const close = () => modal.classList.remove("is-open");
    const step = (d) => {
      state.lbIdx = (state.lbIdx + d + DATA.gallery.length) % DATA.gallery.length;
      sync();
    };

    grid.addEventListener("click", (e) => {
      const card = e.target.closest("[data-gidx]");
      if (card) open(Number(card.dataset.gidx));
    });
    document.getElementById("lbCloseBtn").addEventListener("click", close);
    document.getElementById("lbPrevBtn").addEventListener("click", () => step(-1));
    document.getElementById("lbNextBtn").addEventListener("click", () => step(1));
    modal.addEventListener("click", (e) => {
      if (e.target === modal) close();
    });

    let sx = 0;
    modal.addEventListener("touchstart", (e) => { sx = e.changedTouches[0].clientX; }, { passive: true });
    modal.addEventListener("touchend", (e) => {
      const dx = e.changedTouches[0].clientX - sx;
      if (Math.abs(dx) > 45) step(dx < 0 ? 1 : -1);
    }, { passive: true });

    initLightbox.step = step;
    initLightbox.close = close;
    initLightbox.isOpen = () => modal.classList.contains("is-open");
  }

  function initContact() {
    const slotsWrap = document.getElementById("officeSlotsWrap");
    const status = document.getElementById("officeSlotStatus");
    const renderSlots = () => {
      slotsWrap.innerHTML = DATA.officeHoursSlots
        .map(
          (d) => `
          <div style="margin-bottom:0.75rem;">
            <div style="font-family:var(--font-mono); font-size:0.74rem; color:var(--ink-muted); margin-bottom:0.3rem;">${esc(d.day)}</div>
            <div style="display:flex; flex-wrap:wrap; gap:0.4rem;">
              ${d.slots
                .map((t) => {
                  const key = `${d.day} @ ${t} IST`;
                  const sel = state.slot === key;
                  return `<button type="button" class="slot-pill ${sel ? "is-selected" : ""}" data-slot="${esc(key)}" aria-pressed="${sel}">${esc(t)}</button>`;
                })
                .join("")}
            </div>
          </div>`
        )
        .join("");
      status.textContent = state.slot ? `Reserved slot (preview): ${state.slot}` : "Click any slot to reserve a dummy session.";
    };
    slotsWrap.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-slot]");
      if (!btn) return;
      state.slot = btn.dataset.slot;
      Store.set("slot", state.slot);
      renderSlots();
      toast("Office slot updated");
    });
    renderSlots();

    const form = document.getElementById("contactForm");
    const fName = document.getElementById("cName");
    const fEmail = document.getElementById("cEmail");
    const fSub = document.getElementById("cSubject");
    const fMsg = document.getElementById("cMessage");
    const cnt = document.getElementById("msgCounter");
    const okBox = document.getElementById("formSuccessBox");

    const check = (input, errId, fn) => {
      const msg = fn(input.value.trim());
      document.getElementById(errId).textContent = msg;
      input.setAttribute("aria-invalid", String(Boolean(msg)));
      return !msg;
    };
    const rules = {
      n: (v) => (v.length < 2 ? "Name requires at least 2 characters." : ""),
      e: (v) => (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? "Enter a valid email." : ""),
      s: (v) => (v.length < 4 ? "Subject requires at least 4 characters." : ""),
      m: (v) => (v.length < 15 ? "Message must be at least 15 characters." : "")
    };

    fName.addEventListener("input", () => check(fName, "errName", rules.n));
    fEmail.addEventListener("input", () => check(fEmail, "errEmail", rules.e));
    fSub.addEventListener("input", () => check(fSub, "errSubject", rules.s));
    fMsg.addEventListener("input", () => {
      cnt.textContent = `${fMsg.value.length} / 500`;
      check(fMsg, "errMessage", rules.m);
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const valid =
        check(fName, "errName", rules.n) &
        check(fEmail, "errEmail", rules.e) &
        check(fSub, "errSubject", rules.s) &
        check(fMsg, "errMessage", rules.m);
      if (!valid) {
        toast("Please resolve validation errors");
        return;
      }
      okBox.classList.add("is-visible");
      form.reset();
      cnt.textContent = "0 / 500";
      toast("Inquiry logged locally");
    });
  }

  /* ------------------------------------------------------------------------
     8. OBSERVERS, SCROLL PROGRESS, GLOBAL CONTROLS & SHORTCUTS
     ------------------------------------------------------------------------ */
  function initObservers() {
    const rev = document.querySelectorAll("[data-reveal]");
    if (prefersReducedMotion || DATA.features.scrollAnimations === false || !("IntersectionObserver" in window)) {
      rev.forEach((el) => el.classList.add("is-revealed"));
    } else {
      const obs = new IntersectionObserver(
        (entries, o) => {
          entries.forEach((e) => {
            if (e.isIntersecting) {
              e.target.classList.add("is-revealed");
              o.unobserve(e.target);
            }
          });
        },
        { threshold: 0.1 }
      );
      rev.forEach((el) => obs.observe(el));
    }

    const counters = document.querySelectorAll("[data-count-target]");
    const animCount = (el) => {
      if (el.dataset.done) return;
      el.dataset.done = "1";
      const target = Number(el.dataset.countTarget);
      const suffix = el.dataset.countSuffix || "";
      if (prefersReducedMotion) {
        el.textContent = target.toLocaleString() + suffix;
        return;
      }
      const start = performance.now();
      const step = (now) => {
        const p = Math.min((now - start) / 850, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(target * ease).toLocaleString() + suffix;
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };

    if ("IntersectionObserver" in window) {
      const cObs = new IntersectionObserver(
        (entries, o) => {
          entries.forEach((e) => {
            if (e.isIntersecting) {
              animCount(e.target);
              o.unobserve(e.target);
            }
          });
        },
        { threshold: 0.25 }
      );
      counters.forEach((c) => cObs.observe(c));
    } else {
      counters.forEach(animCount);
    }

    const sections = Array.from(document.querySelectorAll("main section[data-node]")).filter((s) => s.style.display !== "none");
    const prog = document.getElementById("scrollProgress");
    const readout = document.getElementById("scrollReadout");
    const backBtn = document.getElementById("backTopBtn");

    const onScroll = () => {
      const max = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
      const pct = Math.min(100, Math.max(0, Math.round((window.scrollY / max) * 100)));
      prog.style.width = pct + "%";
      readout.textContent = `DEPTH ${pct}%`;
      backBtn.classList.toggle("is-visible", window.scrollY > 360);

      let active = sections[0];
      for (const s of sections) {
        if (s.getBoundingClientRect().top <= 160) active = s;
      }
      if (active) {
        document.querySelectorAll("[data-nav-target]").forEach((a) => {
          a.classList.toggle("is-active", a.dataset.navTarget === active.id);
        });
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  function initGlobals() {
    document.getElementById("themeToggleBtn").addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      Store.set("theme", state.theme);
      applyTheme();
    });

    document.getElementById("accentPicker").addEventListener("click", (e) => {
      const b = e.target.closest("[data-accent-pick]");
      if (!b) return;
      state.accent = b.dataset.accentPick;
      Store.set("accent", state.accent);
      applyTheme();
    });

    const mBtn = document.getElementById("mobileMenuBtn");
    const mDrawer = document.getElementById("mobileNavDrawer");
    const setDrawer = (open) => {
      const next = typeof open === "boolean" ? open : !mDrawer.classList.contains("is-open");
      mDrawer.classList.toggle("is-open", next);
      mBtn.setAttribute("aria-expanded", String(next));
    };
    mBtn.addEventListener("click", () => setDrawer());
    mDrawer.addEventListener("click", (e) => {
      if (e.target.closest("a")) setDrawer(false);
    });

    document.getElementById("backTopBtn").addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
    });

    const scModal = document.getElementById("shortcutsModal");
    document.getElementById("shortcutsBtn").addEventListener("click", () => scModal.classList.add("is-open"));
    document.getElementById("scCloseBtn").addEventListener("click", () => scModal.classList.remove("is-open"));
    scModal.addEventListener("click", (e) => {
      if (e.target === scModal) scModal.classList.remove("is-open");
    });

    document.addEventListener("keydown", (e) => {
      const tag = (document.activeElement && document.activeElement.tagName) || "";
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(tag);

      if (e.key === "Escape") {
        if (initLightbox.isOpen && initLightbox.isOpen()) initLightbox.close();
        scModal.classList.remove("is-open");
        setDrawer(false);
        return;
      }

      if (initLightbox.isOpen && initLightbox.isOpen()) {
        if (e.key === "ArrowLeft") initLightbox.step(-1);
        if (e.key === "ArrowRight") initLightbox.step(1);
        return;
      }

      if (typing) return;

      if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        e.preventDefault();
        scModal.classList.toggle("is-open");
      } else if (e.key === "/") {
        e.preventDefault();
        const s = document.getElementById("pubSearch");
        s.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "center" });
        s.focus();
      } else if (e.key.toLowerCase() === "t") {
        document.getElementById("themeToggleBtn").click();
      } else if (e.key === "[" && initJourneyScrubber.step) {
        initJourneyScrubber.step(-1);
      } else if (e.key === "]" && initJourneyScrubber.step) {
        initJourneyScrubber.step(1);
      }
    });
  }

  applyFlags();
  applyTheme();
  populateProfile();
  buildNav();
  initTyping();
  initCursorGlow();
  initJourneyScrubber();
  renderProfileSections();
  initPublications();
  initTabsAndLists();
  initLightbox();
  initContact();
  initGlobals();
  initObservers();
})();
