/**
 * ==========================================================================
 * TEMPLATE 3 — SHARED MULTI-PAGE ATELIER CONTROLLER
 * Runs across index.html, about.html, research.html, publications.html,
 * teaching.html, and contact.html while preserving theme, accent, and UI state.
 * ==========================================================================
 */

(function () {
  "use strict";

  const DATA = window.ATELIER_DATA;
  if (!DATA) return;

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const PAGE = document.body.dataset.page || "home";

  /* ------------------------------------------------------------------------
     1. MULTI-PAGE PERSISTENT STORE (localStorage + window.name fallback)
     ------------------------------------------------------------------------ */
  function readWindowName() {
    try {
      if (window.name && window.name.startsWith("ATELIER:")) {
        return JSON.parse(window.name.slice(8));
      }
    } catch (_e) {
      /* ignore */
    }
    return {};
  }

  function writeWindowName(obj) {
    try {
      window.name = "ATELIER:" + JSON.stringify(obj);
    } catch (_e) {
      /* ignore */
    }
  }

  const Store = {
    get(k, fallback) {
      try {
        const v = window.localStorage.getItem("t3_" + k);
        if (v !== null) return JSON.parse(v);
      } catch (_e) {
        /* fallback below */
      }
      const wn = readWindowName();
      return Object.prototype.hasOwnProperty.call(wn, k) ? wn[k] : fallback;
    },
    set(k, v) {
      const wn = readWindowName();
      wn[k] = v;
      writeWindowName(wn);
      try {
        window.localStorage.setItem("t3_" + k, JSON.stringify(v));
      } catch (_e) {
        /* stored in window.name */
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
    toast._t = setTimeout(() => el.classList.remove("is-visible"), 2200);
  }

  const state = {
    theme: Store.get("theme", "light"),
    accent: Store.get("accent", "terracotta"),
    selectedNode: Store.get("selectedGraphNode", DATA.researchInterests[0].id),
    pubSearch: "",
    pubYear: "all",
    pubType: "all",
    pubTag: Store.get("pubTopicFilter", "all"),
    pubSort: "year-desc",
    citeFmt: "APA",
    projTab: "All",
    courseTab: "All",
    awardCat: "All",
    recTab: "awards",
    testIdx: 0,
    lbIdx: 0,
    slot: Store.get("officeSlot", null)
  };

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    document.documentElement.setAttribute("data-accent", state.accent);

    const lbl = document.getElementById("themeBtnLabel");
    const btn = document.getElementById("themeToggleBtn");
    if (lbl && btn) {
      const isDark = state.theme === "dark";
      lbl.textContent = isDark ? "Light Linen" : "Dark Studio";
      btn.setAttribute("aria-pressed", String(isDark));
    }

    document.querySelectorAll("[data-accent-pick]").forEach((sw) => {
      sw.setAttribute("aria-pressed", String(sw.dataset.accentPick === state.accent));
    });
  }

  /* ------------------------------------------------------------------------
     2. SHARED MULTI-PAGE SHELL (SIDEBAR, MOBILE DRAWER, CV MODAL, SHORTCUTS)
     ------------------------------------------------------------------------ */
  const NAV_ITEMS = [
    { id: "home", num: "01", label: "Home", href: "index.html" },
    { id: "about", num: "02", label: "About & CV", href: "about.html" },
    { id: "research", num: "03", label: "Research & Graph", href: "research.html" },
    { id: "publications", num: "04", label: "Publications", href: "publications.html" },
    { id: "teaching", num: "05", label: "Teaching & FAQ", href: "teaching.html" },
    { id: "contact", num: "06", label: "Contact", href: "contact.html" }
  ];

  function buildSharedChrome() {
    const p = DATA.profile;
    const f = DATA.features || {};

    const shell = document.getElementById("appChrome");
    if (!shell) return;

    const navHtml = NAV_ITEMS.map(
      (n) => `
      <li>
        <a href="${n.href}" class="sidebar-link ${n.id === PAGE ? "is-active" : ""}" ${n.id === PAGE ? 'aria-current="page"' : ""}>
          <span>${esc(n.label)}</span>
          <span class="sidebar-link-num">${n.num}</span>
        </a>
      </li>`
    ).join("");

    const sidebarHtml = `
      <aside class="atelier-sidebar" id="atelierSidebar" aria-label="Primary site navigation">
        <div>
          <a href="index.html" class="sidebar-crest">
            <span class="crest-emblem" aria-hidden="true">${esc(p.initials)}</span>
            <div>
              <div class="sidebar-name">${esc(p.name)}</div>
              <div class="sidebar-dept">${esc(p.department)}</div>
            </div>
          </a>

          <nav aria-label="Pages">
            <ul class="sidebar-nav">${navHtml}</ul>
          </nav>
        </div>

        <div class="sidebar-tools">
          ${f.printCvModal !== false ? `<button type="button" class="sidebar-btn" id="openCvBtn"><span>Download / Print CV</span><span>CV</span></button>` : ""}
          ${f.darkModeToggle !== false ? `<button type="button" class="sidebar-btn" id="themeToggleBtn" aria-pressed="false"><span id="themeBtnLabel">Dark Studio</span><span>T</span></button>` : ""}
          ${f.accentPicker !== false ? `
          <div class="swatch-row">
            <span>Palette</span>
            <div class="swatch-dots" id="accentPicker" role="group" aria-label="Accent color theme">
              <button type="button" class="swatch-dot sw-terracotta" data-accent-pick="terracotta" aria-label="Terracotta accent" aria-pressed="true"></button>
              <button type="button" class="swatch-dot sw-sage" data-accent-pick="sage" aria-label="Sage accent" aria-pressed="false"></button>
              <button type="button" class="swatch-dot sw-ochre" data-accent-pick="ochre" aria-label="Ochre accent" aria-pressed="false"></button>
              <button type="button" class="swatch-dot sw-plum" data-accent-pick="plum" aria-label="Plum accent" aria-pressed="false"></button>
            </div>
          </div>` : ""}
          ${f.keyboardShortcuts !== false ? `<button type="button" class="sidebar-btn" id="openShortcutsBtn"><span>Shortcuts Help</span><span>?</span></button>` : ""}
        </div>
      </aside>
      <div class="sidebar-backdrop" id="sidebarBackdrop"></div>
    `;

    const mobileBarHtml = `
      <header class="mobile-topbar">
        <a href="index.html" style="color:var(--sidebar-ink); text-decoration:none; font-family:var(--font-display); font-weight:600;">
          ${esc(p.name)}
        </a>
        <button type="button" class="mobile-menu-btn" id="mobileMenuBtn" aria-expanded="false" aria-controls="atelierSidebar">
          Menu ☰
        </button>
      </header>
    `;

    shell.insertAdjacentHTML("afterbegin", mobileBarHtml + sidebarHtml);

    // Modals & Footer
    const contentWrap = document.querySelector(".atelier-content");
    if (contentWrap) {
      contentWrap.insertAdjacentHTML(
        "beforeend",
        `
        <footer class="atelier-footer">
          <span>${esc(p.name)} · ${esc(p.labName)} · ${esc(p.institution)}</span>
          <span>${esc(p.email)} · Placeholder Multi-Page Template</span>
        </footer>`
      );
    }

    document.body.insertAdjacentHTML(
      "beforeend",
      `
      <div class="scroll-progress" aria-hidden="true"><div class="scroll-progress-fill" id="scrollProgressFill"></div></div>
      <button type="button" class="back-to-top" id="backToTopBtn" aria-label="Back to top">Top ↑</button>
      <div class="toast" id="toast" role="status" aria-live="polite"></div>

      <!-- PRINT CV MODAL (SIGNATURE #2) -->
      <div class="modal-backdrop" id="cvModal" role="dialog" aria-modal="true" aria-labelledby="cvModalTitle">
        <div class="modal-dialog">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; border-bottom:1px solid var(--rule); padding-bottom:0.75rem; margin-bottom:1rem;" class="no-print">
            <h2 id="cvModalTitle" style="font-family:var(--font-display); margin:0;">Curriculum Vitae — Print Preview</h2>
            <div style="display:flex; gap:0.5rem;">
              <button type="button" class="btn btn-primary btn-sm" id="printCvActionBtn">Print / Save PDF</button>
              <button type="button" class="btn btn-sm" id="closeCvBtn">Close</button>
            </div>
          </div>
          <div class="cv-sheet" id="cvSheetBody"></div>
        </div>
      </div>

      <!-- SHORTCUTS MODAL -->
      <div class="modal-backdrop" id="shortcutsModal" role="dialog" aria-modal="true" aria-labelledby="scModalTitle">
        <div class="modal-dialog" style="max-width:500px;">
          <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--rule); padding-bottom:0.7rem; margin-bottom:0.9rem;">
            <h2 id="scModalTitle" style="font-family:var(--font-display); margin:0;">Keyboard Shortcuts</h2>
            <button type="button" class="btn btn-sm" id="closeShortcutsBtn">Close</button>
          </div>
          <ul style="list-style:none; padding:0; margin:0; display:grid; gap:0.5rem; font-family:var(--font-mono); font-size:0.82rem;">
            <li><strong>1 – 6</strong> — Navigate directly to Home, About, Research, Publications, Teaching, Contact</li>
            <li><strong>T</strong> — Toggle Light Linen / Dark Studio theme</li>
            <li><strong>C</strong> — Open Printable CV Sheet</li>
            <li><strong>?</strong> — Toggle Shortcuts Overlay</li>
            <li><strong>← / →</strong> — Browse Lightbox images</li>
            <li><strong>Esc</strong> — Close active modal or mobile sidebar</li>
          </ul>
        </div>
      </div>`
    );

    // Wire shared events
    const sidebar = document.getElementById("atelierSidebar");
    const backdrop = document.getElementById("sidebarBackdrop");
    const mBtn = document.getElementById("mobileMenuBtn");

    const toggleSidebar = (open) => {
      const next = typeof open === "boolean" ? open : !sidebar.classList.contains("is-open");
      sidebar.classList.toggle("is-open", next);
      backdrop.classList.toggle("is-open", next);
      mBtn.setAttribute("aria-expanded", String(next));
    };

    mBtn.addEventListener("click", () => toggleSidebar());
    backdrop.addEventListener("click", () => toggleSidebar(false));

    const themeBtn = document.getElementById("themeToggleBtn");
    if (themeBtn) {
      themeBtn.addEventListener("click", () => {
        state.theme = state.theme === "dark" ? "light" : "dark";
        Store.set("theme", state.theme);
        applyTheme();
      });
    }

    const accPicker = document.getElementById("accentPicker");
    if (accPicker) {
      accPicker.addEventListener("click", (e) => {
        const b = e.target.closest("[data-accent-pick]");
        if (!b) return;
        state.accent = b.dataset.accentPick;
        Store.set("accent", state.accent);
        applyTheme();
      });
    }

    const cvModal = document.getElementById("cvModal");
    const openCv = () => {
      renderCvSheet();
      cvModal.classList.add("is-open");
    };
    const openCvBtn = document.getElementById("openCvBtn");
    if (openCvBtn) openCvBtn.addEventListener("click", openCv);
    document.getElementById("closeCvBtn").addEventListener("click", () => cvModal.classList.remove("is-open"));
    document.getElementById("printCvActionBtn").addEventListener("click", () => window.print());
    cvModal.addEventListener("click", (e) => {
      if (e.target === cvModal) cvModal.classList.remove("is-open");
    });

    const scModal = document.getElementById("shortcutsModal");
    const openScBtn = document.getElementById("openShortcutsBtn");
    if (openScBtn) openScBtn.addEventListener("click", () => scModal.classList.add("is-open"));
    document.getElementById("closeShortcutsBtn").addEventListener("click", () => scModal.classList.remove("is-open"));
    scModal.addEventListener("click", (e) => {
      if (e.target === scModal) scModal.classList.remove("is-open");
    });

    document.getElementById("backToTopBtn").addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
    });

    document.addEventListener("keydown", (e) => {
      const tag = (document.activeElement && document.activeElement.tagName) || "";
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(tag);

      if (e.key === "Escape") {
        cvModal.classList.remove("is-open");
        scModal.classList.remove("is-open");
        toggleSidebar(false);
        if (window._closeLightbox) window._closeLightbox();
        return;
      }

      if (window._isLightboxOpen && window._isLightboxOpen()) {
        if (e.key === "ArrowLeft") window._stepLightbox(-1);
        if (e.key === "ArrowRight") window._stepLightbox(1);
        return;
      }

      if (typing) return;

      if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        e.preventDefault();
        scModal.classList.toggle("is-open");
      } else if (e.key.toLowerCase() === "t" && themeBtn) {
        themeBtn.click();
      } else if (e.key.toLowerCase() === "c" && f.printCvModal !== false) {
        openCv();
      } else if (["1", "2", "3", "4", "5", "6"].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (NAV_ITEMS[idx]) window.location.href = NAV_ITEMS[idx].href;
      }
    });
  }

  function renderCvSheet() {
    const p = DATA.profile;
    document.getElementById("cvSheetBody").innerHTML = `
      <div style="border-bottom:2px solid var(--ink); padding-bottom:0.65rem;">
        <h2 style="font-family:var(--font-display); margin:0;">${esc(p.name)}</h2>
        <div>${esc(p.role)} · ${esc(p.department)} · ${esc(p.institution)}</div>
        <div style="font-family:var(--font-mono); font-size:0.78rem; color:var(--ink-muted); margin-top:0.25rem;">
          ${esc(p.email)} | ${esc(p.phone)} | ${esc(p.office)}
        </div>
      </div>
      <h3>Academic Appointments &amp; Education</h3>
      <ul style="padding-left:1.1rem; margin:0;">
        ${DATA.timeline.map((t) => `<li><strong>${esc(t.period)}</strong> — ${esc(t.title)}, ${esc(t.place)}</li>`).join("")}
      </ul>
      <h3>Selected Refereed Publications</h3>
      <ol style="padding-left:1.25rem; margin:0;">
        ${DATA.publications.slice(0, 6).map((pub) => `<li>${esc(pub.authors)} (${pub.year}). ${esc(pub.title)}. <em>${esc(pub.venue)}</em>.</li>`).join("")}
      </ol>
      <h3>Research Projects &amp; Patents</h3>
      <ul style="padding-left:1.1rem; margin:0;">
        ${DATA.projects.map((pr) => `<li><strong>${esc(pr.title)}</strong> (${esc(pr.period)}) — ${esc(pr.funder)}</li>`).join("")}
        ${DATA.patents.map((pt) => `<li>Patent ${esc(pt.number)}: ${esc(pt.title)} (${esc(pt.status)})</li>`).join("")}
      </ul>
      <h3>Courses Taught</h3>
      <ul style="padding-left:1.1rem; margin:0;">
        ${DATA.courses.map((c) => `<li><strong>${esc(c.code)}</strong>: ${esc(c.title)} (${esc(c.level)})</li>`).join("")}
      </ul>
    `;
  }

  /* ------------------------------------------------------------------------
     3. GLOBAL OBSERVERS: SCROLL REVEAL, COUNTERS, SCROLL PROGRESS, SUBNAV SPY
     ------------------------------------------------------------------------ */
  function initObservers() {
    const reveals = document.querySelectorAll("[data-reveal]");
    if (prefersReducedMotion || DATA.features.scrollAnimations === false || !("IntersectionObserver" in window)) {
      reveals.forEach((el) => el.classList.add("is-revealed"));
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
        { threshold: 0.08 }
      );
      reveals.forEach((el) => obs.observe(el));
    }

    const counters = document.querySelectorAll("[data-count-target]");
    const animCount = (el) => {
      if (el.dataset.counted) return;
      el.dataset.counted = "1";
      const target = Number(el.dataset.countTarget);
      const suffix = el.dataset.countSuffix || "";
      if (prefersReducedMotion) {
        el.textContent = target.toLocaleString() + suffix;
        return;
      }
      const start = performance.now();
      const tick = (now) => {
        const pr = Math.min((now - start) / 850, 1);
        const eased = 1 - Math.pow(1 - pr, 3);
        el.textContent = Math.round(target * eased).toLocaleString() + suffix;
        if (pr < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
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
        { threshold: 0.2 }
      );
      counters.forEach((c) => cObs.observe(c));
    } else {
      counters.forEach(animCount);
    }

    const fill = document.getElementById("scrollProgressFill");
    const backBtn = document.getElementById("backToTopBtn");
    const anchors = Array.from(document.querySelectorAll(".subpage-anchor-bar a"));
    const targetSections = anchors
      .map((a) => document.querySelector(a.getAttribute("href")))
      .filter(Boolean);

    const onScroll = () => {
      const max = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
      const pct = Math.min(100, Math.max(0, Math.round((window.scrollY / max) * 100)));
      if (fill) fill.style.width = pct + "%";
      if (backBtn) backBtn.classList.toggle("is-visible", window.scrollY > 320);

      if (targetSections.length) {
        let active = targetSections[0];
        for (const s of targetSections) {
          if (s.getBoundingClientRect().top <= 160) active = s;
        }
        anchors.forEach((a) => a.classList.toggle("is-active", a.getAttribute("href") === "#" + active.id));
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  /* ------------------------------------------------------------------------
     4. PAGE-SPECIFIC INITIALIZERS
     ------------------------------------------------------------------------ */
  function initHomePage() {
    const p = DATA.profile;
    document.getElementById("heroName").textContent = p.name;
    document.getElementById("heroRole").textContent = `${p.role} · ${p.institution}`;
    document.getElementById("heroTagline").textContent = p.tagline;

    const rotEl = document.getElementById("rotatingSpecialty");
    if (rotEl && p.rotatingSpecialties.length) {
      let i = 0;
      rotEl.textContent = p.rotatingSpecialties[0];
      if (!prefersReducedMotion) {
        setInterval(() => {
          i = (i + 1) % p.rotatingSpecialties.length;
          rotEl.textContent = p.rotatingSpecialties[i];
        }, 2800);
      }
    }

    document.getElementById("homeStats").innerHTML = p.stats
      .map(
        (s) => `
        <div class="stat-card">
          <div class="stat-num" data-count-target="${s.value}" data-count-suffix="${esc(s.suffix)}">0${esc(s.suffix)}</div>
          <div class="stat-lbl">${esc(s.label)}</div>
        </div>`
      )
      .join("");

    document.getElementById("homeHighlights").innerHTML = DATA.researchInterests
      .slice(0, 4)
      .map(
        (r) => `
        <article class="card">
          <span class="badge badge-accent">${esc(r.code)}</span>
          <h3 style="font-family:var(--font-display); margin:0.55rem 0 0.35rem;">${esc(r.title)}</h3>
          <p style="margin:0; color:var(--ink-muted);">${esc(r.desc)}</p>
        </article>`
      )
      .join("");

    document.getElementById("homeNews").innerHTML = DATA.news
      .map(
        (n) => `
        <div style="display:flex; flex-wrap:wrap; gap:0.6rem; padding:0.55rem 0; border-bottom:1px solid var(--rule);">
          <span style="font-family:var(--font-mono); font-size:0.78rem; color:var(--ink-muted);">${esc(n.date)}</span>
          <span class="badge badge-accent">${esc(n.tag)}</span>
          <span>${esc(n.text)}</span>
        </div>`
      )
      .join("");

    // Lightbox Gallery Preview on Home
    const galleryGrid = document.getElementById("homeGalleryGrid");
    if (DATA.features.galleryLightbox === false) {
      document.getElementById("homeGallerySection").style.display = "none";
      return;
    }

    galleryGrid.innerHTML = DATA.gallery
      .map(
        (g, idx) => `
        <button type="button" class="gallery-card" data-gidx="${idx}">
          <img src="${g.src}" alt="${esc(g.alt)}" loading="lazy" />
          <div style="font-family:var(--font-display); font-weight:600; margin-top:0.55rem;">${esc(g.title)}</div>
          <div style="font-family:var(--font-mono); font-size:0.72rem; color:var(--accent-ink);">${esc(g.category)}</div>
        </button>`
      )
      .join("");

    const modal = document.getElementById("lightboxModal");
    const sync = () => {
      const g = DATA.gallery[state.lbIdx];
      document.getElementById("lbTitle").textContent = g.title;
      const img = document.getElementById("lbImg");
      img.src = g.src;
      img.alt = g.alt;
      document.getElementById("lbCap").textContent = g.caption;
      document.getElementById("lbCount").textContent = `${state.lbIdx + 1} / ${DATA.gallery.length}`;
    };
    const open = (idx) => {
      state.lbIdx = idx;
      sync();
      modal.classList.add("is-open");
      document.getElementById("lbClose").focus();
    };
    const close = () => modal.classList.remove("is-open");
    const step = (d) => {
      state.lbIdx = (state.lbIdx + d + DATA.gallery.length) % DATA.gallery.length;
      sync();
    };
    window._closeLightbox = close;
    window._stepLightbox = step;
    window._isLightboxOpen = () => modal.classList.contains("is-open");

    galleryGrid.addEventListener("click", (e) => {
      const card = e.target.closest("[data-gidx]");
      if (card) open(Number(card.dataset.gidx));
    });
    document.getElementById("lbClose").addEventListener("click", close);
    document.getElementById("lbPrev").addEventListener("click", () => step(-1));
    document.getElementById("lbNext").addEventListener("click", () => step(1));
    modal.addEventListener("click", (e) => {
      if (e.target === modal) close();
    });

    let sx = 0;
    modal.addEventListener("touchstart", (e) => { sx = e.changedTouches[0].clientX; }, { passive: true });
    modal.addEventListener("touchend", (e) => {
      const dx = e.changedTouches[0].clientX - sx;
      if (Math.abs(dx) > 45) step(dx < 0 ? 1 : -1);
    }, { passive: true });
  }

  function initAboutPage() {
    const p = DATA.profile;
    document.getElementById("aboutBio").innerHTML = p.bioParagraphs.map((t) => `<p>${esc(t)}</p>`).join("");
    document.getElementById("aboutOpenCvBtn").addEventListener("click", () => {
      const btn = document.getElementById("openCvBtn");
      if (btn) btn.click();
    });

    const tl = document.getElementById("aboutTimeline");
    tl.innerHTML = DATA.timeline
      .map(
        (t, i) => `
        <article class="tl-item ${i === 0 ? "is-open" : ""}">
          <button type="button" class="tl-trigger" aria-expanded="${i === 0}">
            <div>
              <div style="font-family:var(--font-mono); font-size:0.74rem; color:var(--accent-ink);">${esc(t.period)} · ${esc(t.kind)}</div>
              <strong style="font-family:var(--font-display); font-size:1.08rem;">${esc(t.title)}</strong>
              <div style="font-size:0.88rem; color:var(--ink-muted);">${esc(t.place)}</div>
            </div>
            <span aria-hidden="true">▾</span>
          </button>
          <div class="tl-body">
            <p style="margin:0 0 0.35rem; color:var(--ink);"><strong>${esc(t.summary)}</strong></p>
            <p style="margin:0;">${esc(t.details)}</p>
          </div>
        </article>`
      )
      .join("");
    tl.addEventListener("click", (e) => {
      const btn = e.target.closest(".tl-trigger");
      if (!btn) return;
      const item = btn.closest(".tl-item");
      const open = item.classList.toggle("is-open");
      btn.setAttribute("aria-expanded", String(open));
    });

    // Awards / Patents / Talks tabs
    const tabs = document.getElementById("aboutRecTabs");
    const catWrap = document.getElementById("awardCategoryBar");
    const cats = ["All", ...Array.from(new Set(DATA.awards.map((a) => a.category)))];
    catWrap.innerHTML = cats.map((c) => `<button type="button" class="pill" data-acat="${esc(c)}" aria-pressed="${c === state.awardCat}">${esc(c)}</button>`).join("");

    const renderRec = () => {
      const grid = document.getElementById("aboutRecGrid");
      catWrap.style.display = state.recTab === "awards" ? "flex" : "none";
      if (state.recTab === "awards") {
        const items = DATA.awards.filter((a) => state.awardCat === "All" || a.category === state.awardCat);
        grid.innerHTML = items
          .map(
            (a) => `
            <article class="card">
              <div style="display:flex; justify-content:space-between; margin-bottom:0.4rem;">
                <span class="badge badge-accent">${esc(a.category)}</span>
                <span style="font-family:var(--font-mono); font-size:0.74rem; color:var(--ink-muted);">${esc(a.year)}</span>
              </div>
              <h3 style="font-family:var(--font-display); margin:0 0 0.3rem;">${esc(a.title)}</h3>
              <p style="margin:0; color:var(--ink-muted);">${esc(a.org)}</p>
            </article>`
          )
          .join("");
      } else if (state.recTab === "patents") {
        grid.innerHTML = DATA.patents
          .map(
            (pt) => `
            <article class="card">
              <div style="display:flex; justify-content:space-between; margin-bottom:0.4rem;">
                <span class="badge badge-accent">${esc(pt.status)}</span>
                <span style="font-family:var(--font-mono); font-size:0.74rem;">${esc(pt.number)}</span>
              </div>
              <h3 style="font-family:var(--font-display); margin:0 0 0.3rem;">${esc(pt.title)}</h3>
              <div style="font-family:var(--font-mono); font-size:0.76rem; color:var(--ink-muted);">Year: ${esc(pt.year)}</div>
            </article>`
          )
          .join("");
      } else {
        grid.innerHTML = DATA.talks
          .map(
            (tk) => `
            <article class="card">
              <div style="display:flex; justify-content:space-between; margin-bottom:0.4rem;">
                <span class="badge badge-accent">${esc(tk.type)}</span>
                <span style="font-family:var(--font-mono); font-size:0.74rem;">${esc(tk.date)}</span>
              </div>
              <h3 style="font-family:var(--font-display); margin:0 0 0.3rem;">${esc(tk.title)}</h3>
              <p style="margin:0; color:var(--ink-muted);">${esc(tk.event)}</p>
            </article>`
          )
          .join("");
      }
    };

    tabs.addEventListener("click", (e) => {
      const b = e.target.closest("[data-rec]");
      if (!b) return;
      state.recTab = b.dataset.rec;
      tabs.querySelectorAll("[data-rec]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      renderRec();
    });
    catWrap.addEventListener("click", (e) => {
      const b = e.target.closest("[data-acat]");
      if (!b) return;
      state.awardCat = b.dataset.acat;
      catWrap.querySelectorAll("[data-acat]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      renderRec();
    });
    renderRec();
  }

  function initResearchPage() {
    const nodes = DATA.researchInterests;
    const svg = document.getElementById("topicGraphSvg");
    const detailPanel = document.getElementById("graphLinkedPapers");

    const edges = [
      [0, 1],
      [0, 3],
      [1, 3],
      [1, 4],
      [2, 0],
      [2, 4],
      [3, 4]
    ];

    const renderGraph = () => {
      if (DATA.features.networkGraph === false) {
        document.getElementById("networkSection").style.display = "none";
        return;
      }

      const activeIdx = Math.max(0, nodes.findIndex((n) => n.id === state.selectedNode));

      const edgeSvg = edges
        .map(([a, b]) => {
          const lit = a === activeIdx || b === activeIdx;
          return `<line x1="${nodes[a].x}" y1="${nodes[a].y}" x2="${nodes[b].x}" y2="${nodes[b].y}"
            stroke="${lit ? "var(--accent)" : "var(--rule)"}" stroke-width="${lit ? 2.5 : 1.5}" stroke-opacity="${lit ? 0.9 : 0.7}" pointer-events="none"/>`;
        })
        .join("");

      const nodeSvg = nodes
        .map((n) => {
          const active = n.id === state.selectedNode;
          const count = DATA.publications.filter((p) => p.tags.includes(n.id)).length;
          return `
            <g class="graph-node" data-node-id="${esc(n.id)}" tabindex="0" role="button" aria-pressed="${active}"
              aria-label="${esc(n.title)}: ${count} related papers">
              <circle cx="${n.x}" cy="${n.y}" r="${active ? 30 : 23}"
                fill="${active ? "var(--accent)" : "var(--surface)"}" stroke="var(--accent)" stroke-width="${active ? 3 : 2}" />
              <text x="${n.x}" y="${n.y + 4}" text-anchor="middle" font-family="Fira Code, monospace" font-size="11" font-weight="600"
                fill="${active ? "var(--accent-contrast)" : "var(--ink)"}">${count}p</text>
              <text x="${n.x}" y="${n.y + 46}" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="12" font-weight="${active ? 700 : 500}"
                fill="var(--ink)">${esc(n.id)}</text>
            </g>`;
        })
        .join("");

      svg.innerHTML = edgeSvg + nodeSvg;

      const cur = nodes[activeIdx];
      const relatedPapers = DATA.publications.filter((p) => p.tags.includes(cur.id));
      detailPanel.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem; margin-bottom:0.85rem;">
          <div>
            <span class="badge badge-accent">${esc(cur.code)} · ${esc(cur.id)} · ${relatedPapers.length} Linked Papers</span>
            <h3 style="font-family:var(--font-display); margin:0.35rem 0 0.25rem;">${esc(cur.title)}</h3>
            <p style="margin:0; color:var(--ink-muted);">${esc(cur.desc)}</p>
          </div>
          <a href="publications.html" class="btn btn-primary btn-sm" id="jumpToPubTopicBtn">Open All in Publications →</a>
        </div>
        <div class="grid-2">
          ${relatedPapers
            .map(
              (rp) => `
              <div class="card" style="background:var(--bg);">
                <div style="font-family:var(--font-mono); font-size:0.72rem; color:var(--accent-ink);">${rp.year} · ${esc(rp.type)} · ${rp.citations} citations</div>
                <strong style="display:block; margin:0.25rem 0;">${esc(rp.title)}</strong>
                <span style="font-size:0.86rem; color:var(--ink-muted);">${esc(rp.venue)}</span>
              </div>`
            )
            .join("")}
        </div>
      `;

      const jumpBtn = document.getElementById("jumpToPubTopicBtn");
      if (jumpBtn) {
        jumpBtn.addEventListener("click", () => Store.set("pubTopicFilter", cur.id));
      }
    };

    const selectNode = (id) => {
      state.selectedNode = id;
      Store.set("selectedGraphNode", id);
      renderGraph();
    };

    svg.addEventListener("click", (e) => {
      const g = e.target.closest("[data-node-id]");
      if (g) selectNode(g.dataset.nodeId);
    });
    svg.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        const g = e.target.closest("[data-node-id]");
        if (g) {
          e.preventDefault();
          selectNode(g.dataset.nodeId);
        }
      }
    });
    renderGraph();

    // Projects filter tabs
    const projTabs = ["All", "Active", "Completed"];
    const pTabEl = document.getElementById("projectTabs");
    pTabEl.innerHTML = projTabs.map((t) => `<button type="button" class="pill" data-ptab="${t}" aria-pressed="${t === state.projTab}">${t}</button>`).join("");
    const renderProj = () => {
      const list = DATA.projects.filter((pr) => state.projTab === "All" || pr.status === state.projTab);
      document.getElementById("projectsGrid").innerHTML = list
        .map(
          (pr) => `
          <article class="card">
            <div style="display:flex; justify-content:space-between; margin-bottom:0.4rem;">
              <span class="badge badge-accent">${esc(pr.status)}</span>
              <span style="font-family:var(--font-mono); font-size:0.74rem; color:var(--ink-muted);">${esc(pr.period)}</span>
            </div>
            <h3 style="font-family:var(--font-display); margin:0 0 0.35rem;">${esc(pr.title)}</h3>
            <p style="margin:0 0 0.6rem; color:var(--ink-muted);">${esc(pr.summary)}</p>
            <div style="font-family:var(--font-mono); font-size:0.74rem;">${esc(pr.funder)}</div>
          </article>`
        )
        .join("");
    };
    pTabEl.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ptab]");
      if (!b) return;
      state.projTab = b.dataset.ptab;
      pTabEl.querySelectorAll("[data-ptab]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      renderProj();
    });
    renderProj();
  }

  function initPublicationsPage() {
    const pubs = DATA.publications;
    const years = Array.from(new Set(pubs.map((p) => p.year))).sort((a, b) => b - a);
    const types = Array.from(new Set(pubs.map((p) => p.type)));
    const tags = Array.from(new Set(pubs.flatMap((p) => p.tags)));

    const yearSel = document.getElementById("pubYear");
    years.forEach((y) => yearSel.insertAdjacentHTML("beforeend", `<option value="${y}">${y}</option>`));
    const typeSel = document.getElementById("pubType");
    types.forEach((t) => typeSel.insertAdjacentHTML("beforeend", `<option value="${esc(t)}">${esc(t)}</option>`));

    const tagRow = document.getElementById("pubTagRow");
    tagRow.innerHTML =
      `<button type="button" class="pill" data-tag="all" aria-pressed="${state.pubTag === "all"}">All Topics</button>` +
      tags.map((t) => `<button type="button" class="pill" data-tag="${esc(t)}" aria-pressed="${state.pubTag === t}">${esc(t)}</button>`).join("");

    const formatCitation = (p, fmt) => {
      if (fmt === "IEEE") return `${p.authors}, "${p.title}," ${p.venue}, ${p.year}. doi:${p.doi}`;
      if (fmt === "BibTeX") {
        const k = "deshpande" + p.year + p.id.replace(/\D/g, "");
        const kind = p.type === "Conference" ? "inproceedings" : p.type === "Book Chapter" ? "incollection" : "article";
        const fld = p.type === "Journal" ? "journal" : "booktitle";
        return `@${kind}{${k},\n  author = {${p.authors}},\n  title = {${p.title}},\n  ${fld} = {${p.venue}},\n  year = {${p.year}},\n  doi = {${p.doi}}\n}`;
      }
      return `${p.authors} (${p.year}). ${p.title}. ${p.venue}. https://doi.org/${p.doi}`;
    };

    const renderChart = () => {
      if (DATA.features.publicationsChart === false) {
        document.getElementById("pubChartCard").style.display = "none";
        return;
      }
      const svg = document.getElementById("pubChartSvg");
      const map = new Map();
      pubs.forEach((p) => {
        const c = map.get(p.year) || { count: 0, cites: 0 };
        c.count += 1;
        c.cites += p.citations;
        map.set(p.year, c);
      });
      const sortedY = Array.from(map.keys()).sort((a, b) => a - b);
      const maxC = Math.max(...sortedY.map((y) => map.get(y).count), 1);
      const w = 720, h = 185, padL = 38, padB = 34;
      const slot = (w - padL - 20) / sortedY.length;
      const bw = Math.min(46, slot * 0.56);

      svg.innerHTML =
        `<line x1="${padL}" y1="${h - padB}" x2="${w - 16}" y2="${h - padB}" stroke="var(--rule)"/>` +
        sortedY
          .map((yr, i) => {
            const info = map.get(yr);
            const bh = Math.max(14, (info.count / maxC) * (h - padB - 28));
            const x = padL + i * slot + (slot - bw) / 2;
            const y = h - padB - bh;
            const active = String(state.pubYear) === String(yr);
            return `
              <g data-chart-yr="${yr}" tabindex="0" role="button" style="cursor:pointer;" aria-label="${yr}: ${info.count} papers">
                <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="5"
                  fill="${active ? "var(--accent)" : "var(--ink-muted)"}" fill-opacity="${active ? "1" : "0.45"}" />
                <text x="${(x + bw / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-family="Fira Code, monospace" font-size="10.5" fill="var(--ink)">${info.count} (${info.cites}c)</text>
                <text x="${(x + bw / 2).toFixed(1)}" y="${h - 12}" text-anchor="middle" font-family="Fira Code, monospace" font-size="11" fill="${active ? "var(--accent-ink)" : "var(--ink-muted)"}">${yr}</text>
              </g>`;
          })
          .join("");
    };

    const renderList = () => {
      let items = pubs.filter((p) => {
        const yrOk = state.pubYear === "all" || String(p.year) === String(state.pubYear);
        const tpOk = state.pubType === "all" || p.type === state.pubType;
        const tgOk = state.pubTag === "all" || p.tags.includes(state.pubTag);
        const hay = `${p.title} ${p.authors} ${p.venue} ${p.tags.join(" ")}`.toLowerCase();
        const sOk = !state.pubSearch || hay.includes(state.pubSearch);
        return yrOk && tpOk && tgOk && sOk;
      });
      if (state.pubSort === "year-desc") items.sort((a, b) => b.year - a.year || b.citations - a.citations);
      else if (state.pubSort === "year-asc") items.sort((a, b) => a.year - b.year);
      else items.sort((a, b) => b.citations - a.citations);

      document.getElementById("pubCount").textContent = `Showing ${items.length} of ${pubs.length} works`;
      const listEl = document.getElementById("pubList");
      if (!items.length) {
        listEl.innerHTML = `<div class="card">No publications match the current filter criteria.</div>`;
        return;
      }
      listEl.innerHTML = items
        .map(
          (p) => `
          <article class="pub-card">
            <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:0.5rem; font-family:var(--font-mono); font-size:0.74rem; color:var(--ink-muted);">
              <span>${p.year} · ${esc(p.type)} · ${esc(p.venue)}</span>
              <strong style="color:var(--accent-ink);">${p.citations} citations</strong>
            </div>
            <h3 style="font-family:var(--font-display); font-size:1.2rem; margin:0.35rem 0;">${esc(p.title)}</h3>
            <p style="margin:0 0 0.7rem; color:var(--ink-muted); font-size:0.92rem;">${esc(p.authors)} · DOI: ${esc(p.doi)}</p>
            <div style="display:flex; flex-wrap:wrap; gap:0.45rem; align-items:center;">
              <button type="button" class="btn btn-sm" data-abs="${p.id}" aria-expanded="false">Read Abstract</button>
              <button type="button" class="btn btn-sm btn-primary" data-copy="${p.id}">Copy Citation</button>
              ${p.tags.map((t) => `<span class="badge">${esc(t)}</span>`).join("")}
            </div>
            <div class="pub-abstract">${esc(p.abstract)}</div>
          </article>`
        )
        .join("");
    };

    document.getElementById("pubSearch").addEventListener("input", (e) => {
      state.pubSearch = e.target.value.trim().toLowerCase();
      renderList();
    });
    yearSel.addEventListener("change", (e) => {
      state.pubYear = e.target.value;
      renderChart();
      renderList();
    });
    typeSel.addEventListener("change", (e) => {
      state.pubType = e.target.value;
      renderList();
    });
    document.getElementById("pubSort").addEventListener("change", (e) => {
      state.pubSort = e.target.value;
      renderList();
    });
    tagRow.addEventListener("click", (e) => {
      const b = e.target.closest("[data-tag]");
      if (!b) return;
      state.pubTag = b.dataset.tag;
      Store.set("pubTopicFilter", state.pubTag);
      tagRow.querySelectorAll("[data-tag]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      renderList();
    });
    document.querySelectorAll("[data-cite]").forEach((b) => {
      b.addEventListener("click", () => {
        state.citeFmt = b.dataset.cite;
        document.querySelectorAll("[data-cite]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      });
    });
    document.getElementById("resetPubBtn").addEventListener("click", () => {
      state.pubSearch = "";
      state.pubYear = "all";
      state.pubType = "all";
      state.pubTag = "all";
      state.pubSort = "year-desc";
      Store.set("pubTopicFilter", "all");
      document.getElementById("pubSearch").value = "";
      yearSel.value = "all";
      typeSel.value = "all";
      document.getElementById("pubSort").value = "year-desc";
      tagRow.querySelectorAll("[data-tag]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.tag === "all")));
      renderChart();
      renderList();
    });

    const chart = document.getElementById("pubChartSvg");
    chart.addEventListener("click", (e) => {
      const b = e.target.closest("[data-chart-yr]");
      if (!b) return;
      state.pubYear = state.pubYear === b.dataset.chartYr ? "all" : b.dataset.chartYr;
      yearSel.value = state.pubYear;
      renderChart();
      renderList();
    });

    document.getElementById("pubList").addEventListener("click", (e) => {
      const abs = e.target.closest("[data-abs]");
      if (abs) {
        const card = abs.closest(".pub-card");
        const open = card.classList.toggle("is-open");
        abs.setAttribute("aria-expanded", String(open));
        abs.textContent = open ? "Hide Abstract" : "Read Abstract";
        return;
      }
      const cpy = e.target.closest("[data-copy]");
      if (cpy) {
        const pub = pubs.find((p) => p.id === cpy.dataset.copy);
        if (!pub) return;
        const txt = formatCitation(pub, state.citeFmt);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(
            () => toast(`${state.citeFmt} citation copied`),
            () => toast(`${state.citeFmt} prepared`)
          );
        } else {
          toast(`${state.citeFmt} citation ready`);
        }
      }
    });

    renderChart();
    renderList();
  }

  function initTeachingPage() {
    const levels = ["All", ...Array.from(new Set(DATA.courses.map((c) => c.level)))];
    const tabs = document.getElementById("courseTabs");
    tabs.innerHTML = levels.map((l) => `<button type="button" class="pill" data-lvl="${esc(l)}" aria-pressed="${l === state.courseTab}">${esc(l)}</button>`).join("");

    const renderCourses = () => {
      const list = DATA.courses.filter((c) => state.courseTab === "All" || c.level === state.courseTab);
      document.getElementById("coursesGrid").innerHTML = list
        .map(
          (c) => `
          <article class="card">
            <div style="display:flex; justify-content:space-between; margin-bottom:0.4rem;">
              <span class="badge badge-accent">${esc(c.code)}</span>
              <span style="font-family:var(--font-mono); font-size:0.74rem; color:var(--ink-muted);">${esc(c.level)} · ${c.credits} Cr</span>
            </div>
            <h3 style="font-family:var(--font-display); margin:0 0 0.35rem;">${esc(c.title)}</h3>
            <p style="margin:0 0 0.5rem; color:var(--ink-muted);">${esc(c.summary)}</p>
            <div style="font-size:0.86rem; color:var(--accent-ink);">${esc(c.syllabus)}</div>
          </article>`
        )
        .join("");
    };
    tabs.addEventListener("click", (e) => {
      const b = e.target.closest("[data-lvl]");
      if (!b) return;
      state.courseTab = b.dataset.lvl;
      tabs.querySelectorAll("[data-lvl]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      renderCourses();
    });
    renderCourses();

    // Students
    document.getElementById("studentsGrid").innerHTML = DATA.students
      .map(
        (s) => `
        <article class="card">
          <div style="display:flex; justify-content:space-between; margin-bottom:0.35rem;">
            <span class="badge badge-accent">${esc(s.degree)}</span>
            <span style="font-family:var(--font-mono); font-size:0.74rem;">${esc(s.status)}</span>
          </div>
          <h3 style="font-family:var(--font-display); margin:0 0 0.25rem; font-size:1.1rem;">${esc(s.name)}</h3>
          <p style="margin:0; color:var(--ink-muted);">${esc(s.topic)}</p>
        </article>`
      )
      .join("");

    // Testimonials Carousel
    if (DATA.features.testimonialsCarousel === false) {
      document.getElementById("testimonialsBox").style.display = "none";
    } else {
      const syncTest = () => {
        const t = DATA.testimonials[state.testIdx];
        document.getElementById("testQuote").textContent = `“${t.quote}”`;
        document.getElementById("testAuthor").textContent = t.author + " — ";
        document.getElementById("testRole").textContent = t.role;
      };
      document.getElementById("prevTest").addEventListener("click", () => {
        state.testIdx = (state.testIdx - 1 + DATA.testimonials.length) % DATA.testimonials.length;
        syncTest();
      });
      document.getElementById("nextTest").addEventListener("click", () => {
        state.testIdx = (state.testIdx + 1) % DATA.testimonials.length;
        syncTest();
      });
      syncTest();
    }

    // FAQ
    if (DATA.features.faqAccordion === false) {
      document.getElementById("faqBox").style.display = "none";
    } else {
      const faqList = document.getElementById("faqList");
      faqList.innerHTML = DATA.faqs
        .map(
          (f, i) => `
          <div class="faq-item ${i === 0 ? "is-open" : ""}">
            <button type="button" class="faq-btn" aria-expanded="${i === 0}">
              <span>${esc(f.q)}</span><span aria-hidden="true">${i === 0 ? "−" : "+"}</span>
            </button>
            <div class="faq-panel">${esc(f.a)}</div>
          </div>`
        )
        .join("");
      faqList.addEventListener("click", (e) => {
        const b = e.target.closest(".faq-btn");
        if (!b) return;
        const item = b.closest(".faq-item");
        const open = item.classList.toggle("is-open");
        b.setAttribute("aria-expanded", String(open));
        b.lastElementChild.textContent = open ? "−" : "+";
      });
    }
  }

  function initContactPage() {
    const p = DATA.profile;
    const mail = document.getElementById("cEmailLink");
    mail.textContent = p.email;
    mail.href = "mailto:" + p.email;
    document.getElementById("cPhone").textContent = p.phone;
    document.getElementById("cOffice").textContent = p.office;
    document.getElementById("cHours").textContent = p.officeHoursNote;

    if (DATA.features.officeHoursWidget === false) {
      document.getElementById("officeHoursBox").style.display = "none";
    } else {
      const wrap = document.getElementById("officeSlots");
      const status = document.getElementById("officeSlotMsg");
      const renderSlots = () => {
        wrap.innerHTML = DATA.officeHoursSlots
          .map(
            (d) => `
            <div style="margin-bottom:0.75rem;">
              <div style="font-family:var(--font-mono); font-size:0.74rem; color:var(--ink-muted); margin-bottom:0.3rem;">${esc(d.day)}</div>
              <div style="display:flex; flex-wrap:wrap; gap:0.4rem;">
                ${d.slots
                  .map((s) => {
                    const key = `${d.day} @ ${s} IST`;
                    const sel = state.slot === key;
                    return `<button type="button" class="slot-btn ${sel ? "is-selected" : ""}" data-slot="${esc(key)}" aria-pressed="${sel}">${esc(s)}</button>`;
                  })
                  .join("")}
              </div>
            </div>`
          )
          .join("");
        status.textContent = state.slot ? `Selected slot (demo): ${state.slot}` : "Pick a time slot to reserve an advising session.";
      };
      wrap.addEventListener("click", (e) => {
        const b = e.target.closest("[data-slot]");
        if (!b) return;
        state.slot = b.dataset.slot;
        Store.set("officeSlot", state.slot);
        renderSlots();
        toast("Office hour slot selected");
      });
      renderSlots();
    }

    const form = document.getElementById("contactForm");
    const nIn = document.getElementById("fName");
    const eIn = document.getElementById("fEmail");
    const sIn = document.getElementById("fSubject");
    const mIn = document.getElementById("fMessage");
    const cnt = document.getElementById("fCounter");
    const banner = document.getElementById("fSuccess");

    const validate = (inp, errId, fn) => {
      const msg = fn(inp.value.trim());
      document.getElementById(errId).textContent = msg;
      inp.setAttribute("aria-invalid", String(Boolean(msg)));
      return !msg;
    };
    const r = {
      n: (v) => (v.length < 2 ? "Name must be at least 2 characters." : ""),
      e: (v) => (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? "Enter a valid email address." : ""),
      s: (v) => (v.length < 4 ? "Subject must be at least 4 characters." : ""),
      m: (v) => (v.length < 15 ? "Message requires at least 15 characters." : "")
    };

    nIn.addEventListener("input", () => validate(nIn, "eName", r.n));
    eIn.addEventListener("input", () => validate(eIn, "eEmail", r.e));
    sIn.addEventListener("input", () => validate(sIn, "eSubject", r.s));
    mIn.addEventListener("input", () => {
      cnt.textContent = `${mIn.value.length} / 500`;
      validate(mIn, "eMessage", r.m);
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const ok =
        validate(nIn, "eName", r.n) &
        validate(eIn, "eEmail", r.e) &
        validate(sIn, "eSubject", r.s) &
        validate(mIn, "eMessage", r.m);
      if (!ok) {
        toast("Please resolve validation errors");
        return;
      }
      banner.classList.add("is-visible");
      form.reset();
      cnt.textContent = "0 / 500";
      toast("Message validated locally");
    });
  }

  /* ------------------------------------------------------------------------
     BOOT
     ------------------------------------------------------------------------ */
  buildSharedChrome();
  applyTheme();

  if (PAGE === "home") initHomePage();
  else if (PAGE === "about") initAboutPage();
  else if (PAGE === "research") initResearchPage();
  else if (PAGE === "publications") initPublicationsPage();
  else if (PAGE === "teaching") initTeachingPage();
  else if (PAGE === "contact") initContactPage();

  initObservers();
})();
