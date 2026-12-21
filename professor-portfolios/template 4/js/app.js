/**
 * ==========================================================================
 * TEMPLATE 4 — MULTI-PAGE BENTO MOSAIC & COMMAND PALETTE CONTROLLER
 * ==========================================================================
 */

(function () {
  "use strict";

  const DATA = window.BENTO_DATA;
  if (!DATA) return;

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const PAGE = document.body.dataset.page || "home";

  function readWN() {
    try {
      if (window.name && window.name.startsWith("BENTO:")) {
        return JSON.parse(window.name.slice(6));
      }
    } catch (_e) {
      /* ignore */
    }
    return {};
  }

  function writeWN(obj) {
    try {
      window.name = "BENTO:" + JSON.stringify(obj);
    } catch (_e) {
      /* ignore */
    }
  }

  const Store = {
    get(k, fallback) {
      try {
        const v = window.localStorage.getItem("t4_" + k);
        if (v !== null) return JSON.parse(v);
      } catch (_e) {
        /* fallback */
      }
      const wn = readWN();
      return Object.prototype.hasOwnProperty.call(wn, k) ? wn[k] : fallback;
    },
    set(k, v) {
      const wn = readWN();
      wn[k] = v;
      writeWN(wn);
      try {
        window.localStorage.setItem("t4_" + k, JSON.stringify(v));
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
    accent: Store.get("accent", "cobalt"),
    tileOrder: Store.get("tileOrder", DATA.bentoTiles.map((t) => t.id)),
    pubSearch: "",
    pubYear: "all",
    pubType: "all",
    pubTag: "all",
    pubSort: "year-desc",
    citeFmt: "APA",
    projTab: "All",
    courseTab: "All",
    recTab: "awards",
    awardCat: "All",
    testIdx: 0,
    lbIdx: 0,
    slot: Store.get("officeSlot", null)
  };

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    document.documentElement.setAttribute("data-accent", state.accent);
    const btn = document.getElementById("themeBtn");
    if (btn) {
      const dark = state.theme === "dark";
      btn.setAttribute("aria-pressed", String(dark));
      btn.textContent = dark ? "Light" : "Dark";
    }
    document.querySelectorAll("[data-accent-pick]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.accentPick === state.accent));
    });
  }

  /* ------------------------------------------------------------------------
     1. SHARED MULTI-PAGE HEADER, SEGMENTED NAV & CTRL+K COMMAND PALETTE
     ------------------------------------------------------------------------ */
  const PAGES = [
    { id: "home", label: "Overview", href: "index.html" },
    { id: "scholarship", label: "Scholarship", href: "scholarship.html" },
    { id: "academics", label: "Academics", href: "academics.html" },
    { id: "dossier", label: "Dossier", href: "dossier.html" },
    { id: "connect", label: "Connect", href: "connect.html" }
  ];

  function buildSharedShell() {
    const p = DATA.profile;
    const f = DATA.features || {};

    const navHtml = PAGES.map(
      (pg) =>
        `<a href="${pg.href}" class="seg-link ${pg.id === PAGE ? "is-active" : ""}" ${pg.id === PAGE ? 'aria-current="page"' : ""}>${esc(pg.label)}</a>`
    ).join("");

    document.body.insertAdjacentHTML(
      "afterbegin",
      `
      <a class="skip-link" href="#main-content">Skip to main content</a>
      <div class="scroll-progress" id="scrollProgress" aria-hidden="true"></div>
      <header class="bento-header">
        <div class="bento-header-inner">
          <a href="index.html" class="brand-chip">
            <span class="brand-square" aria-hidden="true">${esc(p.initials)}</span>
            <span>
              <strong style="font-family:var(--font-display); display:block; line-height:1.15;">${esc(p.name)}</strong>
              <span style="font-family:var(--font-mono); font-size:0.7rem; color:var(--ink-muted);">${esc(p.institution)}</span>
            </span>
          </a>

          <nav class="segmented-nav" aria-label="Primary pages">${navHtml}</nav>

          <div class="cmd-toolbar">
            ${f.commandPalette !== false ? `
            <button type="button" class="cmd-trigger-btn" id="cmdOpenBtn" aria-label="Open command palette">
              <span>Jump Anywhere...</span>
              <span class="kbd-cap">Ctrl+K</span>
            </button>` : ""}

            ${f.darkModeToggle !== false ? `<button type="button" class="btn btn-sm" id="themeBtn" aria-pressed="false">Dark</button>` : ""}

            ${f.accentPicker !== false ? `
            <div class="swatch-box" id="accentPicker" role="group" aria-label="Accent color theme">
              <button type="button" class="swatch-btn sw-cobalt" data-accent-pick="cobalt" aria-label="Cobalt" aria-pressed="true"></button>
              <button type="button" class="swatch-btn sw-emerald" data-accent-pick="emerald" aria-label="Emerald" aria-pressed="false"></button>
              <button type="button" class="swatch-btn sw-magenta" data-accent-pick="magenta" aria-label="Magenta" aria-pressed="false"></button>
              <button type="button" class="swatch-btn sw-amber" data-accent-pick="amber" aria-label="Amber" aria-pressed="false"></button>
            </div>` : ""}

            ${f.keyboardShortcuts !== false ? `<button type="button" class="btn btn-sm" id="shortcutsBtn" aria-label="Keyboard shortcuts">?</button>` : ""}

            <button type="button" class="btn btn-sm mobile-menu-btn" id="mobileMenuBtn" aria-expanded="false" aria-controls="mobileNavPanel">
              Menu ▾
            </button>
          </div>
        </div>

        <nav class="mobile-nav-panel" id="mobileNavPanel" aria-label="Mobile page links">
          <div class="mobile-nav-links">${navHtml}</div>
        </nav>
      </header>
      `
    );

    document.body.insertAdjacentHTML(
      "beforeend",
      `
      <button type="button" class="back-to-top" id="backTopBtn" aria-label="Back to top">TOP ↑</button>
      <div class="toast" id="toast" role="status" aria-live="polite"></div>

      <footer class="bento-footer">
        <p style="margin:0;">${esc(p.name)} · ${esc(p.department)} · ${esc(p.institution)} · Placeholder Multi-Page Bento Template</p>
      </footer>

      <!-- SIGNATURE COMMAND PALETTE MODAL (CTRL+K) -->
      <div class="modal-backdrop" id="cmdModal" role="dialog" aria-modal="true" aria-labelledby="cmdTitle">
        <div class="modal-dialog" style="max-width:620px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.75rem;">
            <h2 id="cmdTitle" style="font-family:var(--font-display); margin:0; font-size:1.15rem;">Command Palette</h2>
            <button type="button" class="btn btn-sm" id="cmdCloseBtn">Esc</button>
          </div>
          <label class="sr-only" for="cmdInput">Search pages, papers, courses, or actions</label>
          <input type="search" id="cmdInput" class="field" placeholder="Type to jump: page, paper, course, dark mode..." />
          <ul class="cmd-results" id="cmdResults"></ul>
        </div>
      </div>

      <!-- SHORTCUTS OVERLAY -->
      <div class="modal-backdrop" id="shortcutsModal" role="dialog" aria-modal="true" aria-labelledby="scTitle">
        <div class="modal-dialog" style="max-width:480px;">
          <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid var(--border); padding-bottom:0.6rem; margin-bottom:0.85rem;">
            <h2 id="scTitle" style="font-family:var(--font-display); margin:0;">Keyboard Shortcuts</h2>
            <button type="button" class="btn btn-sm" id="scCloseBtn">Close</button>
          </div>
          <ul style="list-style:none; padding:0; margin:0; display:grid; gap:0.45rem; font-family:var(--font-mono); font-size:0.8rem;">
            <li><strong>Ctrl+K / Cmd+K</strong> — Open Command Palette</li>
            <li><strong>T</strong> — Toggle Light / Dark theme</li>
            <li><strong>?</strong> — Toggle Shortcuts Help</li>
            <li><strong>← / →</strong> — Step Lightbox diagrams</li>
            <li><strong>Esc</strong> — Close active modal or menu</li>
          </ul>
        </div>
      </div>
      `
    );

    // Wire shared events
    const themeBtn = document.getElementById("themeBtn");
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

    const mBtn = document.getElementById("mobileMenuBtn");
    const mPanel = document.getElementById("mobileNavPanel");
    mBtn.addEventListener("click", () => {
      const open = mPanel.classList.toggle("is-open");
      mBtn.setAttribute("aria-expanded", String(open));
    });

    document.getElementById("backTopBtn").addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
    });

    const scModal = document.getElementById("shortcutsModal");
    const scBtn = document.getElementById("shortcutsBtn");
    if (scBtn) scBtn.addEventListener("click", () => scModal.classList.add("is-open"));
    document.getElementById("scCloseBtn").addEventListener("click", () => scModal.classList.remove("is-open"));
    scModal.addEventListener("click", (e) => {
      if (e.target === scModal) scModal.classList.remove("is-open");
    });

    initCommandPalette(scModal, mPanel, mBtn);
  }

  function initCommandPalette(scModal, mPanel, mBtn) {
    const modal = document.getElementById("cmdModal");
    const input = document.getElementById("cmdInput");
    const list = document.getElementById("cmdResults");
    const openBtn = document.getElementById("cmdOpenBtn");

    const buildItems = () => {
      const items = [];
      PAGES.forEach((pg) => items.push({ kind: "Page", title: pg.label, sub: pg.href, run: () => { window.location.href = pg.href; } }));
      DATA.publications.forEach((pub) =>
        items.push({
          kind: "Paper",
          title: pub.title,
          sub: `${pub.year} · ${pub.venue}`,
          run: () => {
            Store.set("cmdPubQuery", pub.title.split(":")[0]);
            window.location.href = "scholarship.html";
          }
        })
      );
      DATA.courses.forEach((c) =>
        items.push({
          kind: "Course",
          title: `${c.code} — ${c.title}`,
          sub: `${c.level} · ${c.credits} Credits`,
          run: () => { window.location.href = "academics.html"; }
        })
      );
      items.push({
        kind: "Action",
        title: "Toggle Light / Dark Theme",
        sub: "Switch color mode",
        run: () => {
          const tb = document.getElementById("themeBtn");
          if (tb) tb.click();
          closeCmd();
        }
      });
      return items;
    };

    const allItems = buildItems();
    let currentFiltered = allItems;

    const renderList = (q) => {
      const term = (q || "").trim().toLowerCase();
      currentFiltered = allItems.filter((it) => !term || `${it.kind} ${it.title} ${it.sub}`.toLowerCase().includes(term)).slice(0, 10);
      list.innerHTML = currentFiltered.length
        ? currentFiltered
            .map(
              (it, i) => `
              <li>
                <button type="button" class="cmd-item-btn" data-cmd-idx="${i}">
                  <span><strong>${esc(it.title)}</strong><br/><small style="opacity:0.75;">${esc(it.sub)}</small></span>
                  <span class="badge">${esc(it.kind)}</span>
                </button>
              </li>`
            )
            .join("")
        : `<li style="padding:0.75rem; font-family:var(--font-mono); font-size:0.8rem;">No matching destinations found.</li>`;
    };

    const openCmd = () => {
      modal.classList.add("is-open");
      input.value = "";
      renderList("");
      setTimeout(() => input.focus(), 20);
    };
    const closeCmd = () => modal.classList.remove("is-open");

    if (openBtn) openBtn.addEventListener("click", openCmd);
    document.getElementById("cmdCloseBtn").addEventListener("click", closeCmd);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeCmd();
    });
    input.addEventListener("input", () => renderList(input.value));
    list.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cmd-idx]");
      if (!btn) return;
      const item = currentFiltered[Number(btn.dataset.cmdIdx)];
      if (item) item.run();
    });

    document.addEventListener("keydown", (e) => {
      const tag = (document.activeElement && document.activeElement.tagName) || "";
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(tag);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (modal.classList.contains("is-open")) closeCmd();
        else openCmd();
        return;
      }

      if (e.key === "Escape") {
        closeCmd();
        scModal.classList.remove("is-open");
        mPanel.classList.remove("is-open");
        mBtn.setAttribute("aria-expanded", "false");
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
      } else if (e.key.toLowerCase() === "t") {
        const tb = document.getElementById("themeBtn");
        if (tb) tb.click();
      }
    });
  }

  /* ------------------------------------------------------------------------
     2. OBSERVERS: REVEALS, COUNTERS & SCROLL PROGRESS
     ------------------------------------------------------------------------ */
  function initObservers() {
    const revs = document.querySelectorAll("[data-reveal]");
    if (prefersReducedMotion || DATA.features.scrollAnimations === false || !("IntersectionObserver" in window)) {
      revs.forEach((el) => el.classList.add("is-revealed"));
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
      revs.forEach((el) => obs.observe(el));
    }

    const counters = document.querySelectorAll("[data-count-target]");
    const anim = (el) => {
      if (el.dataset.counted) return;
      el.dataset.counted = "1";
      const tgt = Number(el.dataset.countTarget);
      const suf = el.dataset.countSuffix || "";
      if (prefersReducedMotion) {
        el.textContent = tgt.toLocaleString() + suf;
        return;
      }
      const t0 = performance.now();
      const step = (now) => {
        const pr = Math.min((now - t0) / 850, 1);
        const eased = 1 - Math.pow(1 - pr, 3);
        el.textContent = Math.round(tgt * eased).toLocaleString() + suf;
        if (pr < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    if ("IntersectionObserver" in window) {
      const cObs = new IntersectionObserver(
        (entries, o) => {
          entries.forEach((e) => {
            if (e.isIntersecting) {
              anim(e.target);
              o.unobserve(e.target);
            }
          });
        },
        { threshold: 0.25 }
      );
      counters.forEach((c) => cObs.observe(c));
    } else {
      counters.forEach(anim);
    }

    const bar = document.getElementById("scrollProgress");
    const topBtn = document.getElementById("backTopBtn");
    const onScroll = () => {
      const max = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
      const pct = Math.min(100, Math.max(0, Math.round((window.scrollY / max) * 100)));
      if (bar) bar.style.width = pct + "%";
      if (topBtn) topBtn.classList.toggle("is-visible", window.scrollY > 320);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  /* ------------------------------------------------------------------------
     3. PAGE INITIALIZERS
     ------------------------------------------------------------------------ */
  function initHomePage() {
    const p = DATA.profile;
    document.getElementById("heroName").textContent = p.name;
    document.getElementById("heroRole").textContent = `${p.role} · ${p.department}`;
    document.getElementById("heroTagline").textContent = p.tagline;

    const rotEl = document.getElementById("rotTopic");
    if (rotEl && p.rotatingTopics.length) {
      let i = 0;
      rotEl.textContent = p.rotatingTopics[0];
      if (!prefersReducedMotion) {
        setInterval(() => {
          i = (i + 1) % p.rotatingTopics.length;
          rotEl.textContent = p.rotatingTopics[i];
        }, 2900);
      }
    }

    document.getElementById("homeStats").innerHTML = p.stats
      .map(
        (s) => `
        <div class="stat-tile span-3">
          <div class="stat-val" data-count-target="${s.value}" data-count-suffix="${esc(s.suffix)}">0${esc(s.suffix)}</div>
          <div style="font-family:var(--font-mono); font-size:0.74rem; color:var(--ink-muted); margin-top:0.2rem;">${esc(s.label)}</div>
        </div>`
      )
      .join("");

    // Signature Re-orderable Bento Mosaic Tiles
    const grid = document.getElementById("bentoMosaicGrid");
    const tileMap = new Map(DATA.bentoTiles.map((t) => [t.id, t]));
    let draggedId = null;

    const renderMosaic = () => {
      const validIds = state.tileOrder.filter((id) => tileMap.has(id));
      DATA.bentoTiles.forEach((t) => {
        if (!validIds.includes(t.id)) validIds.push(t.id);
      });
      state.tileOrder = validIds;

      grid.innerHTML = state.tileOrder
        .map((id, idx) => {
          const t = tileMap.get(id);
          return `
            <article class="bento-card draggable-tile ${t.span === "wide" ? "is-wide" : ""}"
              draggable="${DATA.features.reorderableBento !== false}" data-tile-id="${esc(t.id)}">
              <div>
                <div class="tile-head">
                  <span class="badge badge-accent">${esc(t.kicker)}</span>
                  ${DATA.features.reorderableBento !== false ? `
                  <div class="tile-move-group">
                    <button type="button" class="tile-move-btn" data-move="${idx}:-1" aria-label="Move tile left" ${idx === 0 ? "disabled" : ""}>←</button>
                    <button type="button" class="tile-move-btn" data-move="${idx}:1" aria-label="Move tile right" ${idx === state.tileOrder.length - 1 ? "disabled" : ""}>→</button>
                  </div>` : ""}
                </div>
                <h3 style="font-family:var(--font-display); margin:0.65rem 0 0.35rem;">${esc(t.title)}</h3>
                <p style="margin:0; color:var(--ink-muted); font-size:0.94rem;">${esc(t.summary)}</p>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center; padding-top:0.65rem; border-top:1.5px dashed var(--border);">
                <span style="font-family:var(--font-mono); font-size:0.74rem; color:var(--accent-ink);">${esc(t.metric)}</span>
                <a href="${t.href}" class="btn btn-sm">Open →</a>
              </div>
            </article>`;
        })
        .join("");
    };

    grid.addEventListener("click", (e) => {
      const mv = e.target.closest("[data-move]");
      if (!mv) return;
      const [idxStr, deltaStr] = mv.dataset.move.split(":");
      const idx = Number(idxStr);
      const next = idx + Number(deltaStr);
      if (next < 0 || next >= state.tileOrder.length) return;
      const copy = [...state.tileOrder];
      const [moved] = copy.splice(idx, 1);
      copy.splice(next, 0, moved);
      state.tileOrder = copy;
      Store.set("tileOrder", copy);
      renderMosaic();
    });

    grid.addEventListener("dragstart", (e) => {
      const tile = e.target.closest("[data-tile-id]");
      if (!tile) return;
      draggedId = tile.dataset.tileId;
      tile.classList.add("is-dragging");
      e.dataTransfer.effectAllowed = "move";
    });
    grid.addEventListener("dragend", (e) => {
      const tile = e.target.closest("[data-tile-id]");
      if (tile) tile.classList.remove("is-dragging");
      grid.querySelectorAll(".is-drop-target").forEach((el) => el.classList.remove("is-drop-target"));
      draggedId = null;
    });
    grid.addEventListener("dragover", (e) => {
      e.preventDefault();
      const target = e.target.closest("[data-tile-id]");
      grid.querySelectorAll(".is-drop-target").forEach((el) => el.classList.remove("is-drop-target"));
      if (target && target.dataset.tileId !== draggedId) target.classList.add("is-drop-target");
    });
    grid.addEventListener("drop", (e) => {
      e.preventDefault();
      const target = e.target.closest("[data-tile-id]");
      if (!target || !draggedId || target.dataset.tileId === draggedId) return;
      const from = state.tileOrder.indexOf(draggedId);
      const to = state.tileOrder.indexOf(target.dataset.tileId);
      if (from < 0 || to < 0) return;
      const copy = [...state.tileOrder];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved);
      state.tileOrder = copy;
      Store.set("tileOrder", copy);
      renderMosaic();
      toast("Bento layout re-ordered");
    });

    document.getElementById("resetBentoBtn").addEventListener("click", () => {
      state.tileOrder = DATA.bentoTiles.map((t) => t.id);
      Store.set("tileOrder", state.tileOrder);
      renderMosaic();
      toast("Bento order restored");
    });
    renderMosaic();

    // Gallery & Lightbox
    const gGrid = document.getElementById("galleryGrid");
    if (DATA.features.galleryLightbox === false) {
      document.getElementById("gallerySection").style.display = "none";
      return;
    }
    gGrid.innerHTML = DATA.gallery
      .map(
        (g, i) => `
        <button type="button" class="gallery-tile" data-gidx="${i}">
          <img src="${g.src}" alt="${esc(g.alt)}" loading="lazy" />
          <div style="font-family:var(--font-display); font-weight:700; margin-top:0.55rem;">${esc(g.title)}</div>
          <div style="font-family:var(--font-mono); font-size:0.72rem; color:var(--accent-ink);">${esc(g.category)}</div>
        </button>`
      )
      .join("");

    const lb = document.getElementById("lightboxModal");
    const syncLb = () => {
      const g = DATA.gallery[state.lbIdx];
      document.getElementById("lbTitle").textContent = g.title;
      const img = document.getElementById("lbImg");
      img.src = g.src;
      img.alt = g.alt;
      document.getElementById("lbCap").textContent = g.caption;
      document.getElementById("lbCount").textContent = `${state.lbIdx + 1} / ${DATA.gallery.length}`;
    };
    const openLb = (i) => {
      state.lbIdx = i;
      syncLb();
      lb.classList.add("is-open");
      document.getElementById("lbClose").focus();
    };
    const closeLb = () => lb.classList.remove("is-open");
    const stepLb = (d) => {
      state.lbIdx = (state.lbIdx + d + DATA.gallery.length) % DATA.gallery.length;
      syncLb();
    };
    window._closeLightbox = closeLb;
    window._stepLightbox = stepLb;
    window._isLightboxOpen = () => lb.classList.contains("is-open");

    gGrid.addEventListener("click", (e) => {
      const c = e.target.closest("[data-gidx]");
      if (c) openLb(Number(c.dataset.gidx));
    });
    document.getElementById("lbClose").addEventListener("click", closeLb);
    document.getElementById("lbPrev").addEventListener("click", () => stepLb(-1));
    document.getElementById("lbNext").addEventListener("click", () => stepLb(1));
    lb.addEventListener("click", (e) => {
      if (e.target === lb) closeLb();
    });

    let sx = 0;
    lb.addEventListener("touchstart", (e) => { sx = e.changedTouches[0].clientX; }, { passive: true });
    lb.addEventListener("touchend", (e) => {
      const dx = e.changedTouches[0].clientX - sx;
      if (Math.abs(dx) > 45) stepLb(dx < 0 ? 1 : -1);
    }, { passive: true });
  }

  function initScholarshipPage() {
    document.getElementById("researchDomainsGrid").innerHTML = DATA.researchInterests
      .map(
        (r) => `
        <article class="bento-card">
          <span class="badge badge-accent">${esc(r.code)}</span>
          <h3 style="font-family:var(--font-display); margin:0.55rem 0 0.35rem;">${esc(r.title)}</h3>
          <p style="margin:0; color:var(--ink-muted);">${esc(r.desc)}</p>
        </article>`
      )
      .join("");

    // Check if Command Palette passed a publication filter
    const cmdQ = Store.get("cmdPubQuery", "");
    if (cmdQ) {
      state.pubSearch = cmdQ.toLowerCase();
      document.getElementById("pubSearch").value = cmdQ;
      Store.set("cmdPubQuery", "");
    }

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
      `<button type="button" class="pill" data-tag="all" aria-pressed="true">All Topics</button>` +
      tags.map((t) => `<button type="button" class="pill" data-tag="${esc(t)}" aria-pressed="false">${esc(t)}</button>`).join("");

    const formatCite = (p, fmt) => {
      if (fmt === "IEEE") return `${p.authors}, "${p.title}," ${p.venue}, ${p.year}. doi:${p.doi}`;
      if (fmt === "BibTeX") {
        const key = "kulkarni" + p.year + p.id.replace(/\D/g, "");
        const kind = p.type === "Conference" ? "inproceedings" : p.type === "Book Chapter" ? "incollection" : "article";
        const fld = p.type === "Journal" ? "journal" : "booktitle";
        return `@${kind}{${key},\n  author = {${p.authors}},\n  title = {${p.title}},\n  ${fld} = {${p.venue}},\n  year = {${p.year}},\n  doi = {${p.doi}}\n}`;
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
      const yrs = Array.from(map.keys()).sort((a, b) => a - b);
      const maxC = Math.max(...yrs.map((y) => map.get(y).count), 1);
      const w = 720, h = 185, padL = 38, padB = 34;
      const slot = (w - padL - 20) / yrs.length;
      const bw = Math.min(46, slot * 0.56);

      svg.innerHTML =
        `<line x1="${padL}" y1="${h - padB}" x2="${w - 16}" y2="${h - padB}" stroke="var(--border)" stroke-width="2"/>` +
        yrs
          .map((yr, i) => {
            const info = map.get(yr);
            const bh = Math.max(14, (info.count / maxC) * (h - padB - 28));
            const x = padL + i * slot + (slot - bw) / 2;
            const y = h - padB - bh;
            const active = String(state.pubYear) === String(yr);
            return `
              <g data-cyr="${yr}" tabindex="0" role="button" style="cursor:pointer;" aria-label="${yr}: ${info.count} papers">
                <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="4"
                  fill="${active ? "var(--accent)" : "var(--ink-muted)"}" stroke="var(--border)" stroke-width="1.5" />
                <text x="${(x + bw / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-family="Space Mono, monospace" font-size="10.5" fill="var(--ink)">${info.count} (${info.cites}c)</text>
                <text x="${(x + bw / 2).toFixed(1)}" y="${h - 12}" text-anchor="middle" font-family="Space Mono, monospace" font-size="11" fill="${active ? "var(--accent-ink)" : "var(--ink-muted)"}">${yr}</text>
              </g>`;
          })
          .join("");
    };

    const renderPubs = () => {
      let items = pubs.filter((p) => {
        const yOk = state.pubYear === "all" || String(p.year) === String(state.pubYear);
        const tOk = state.pubType === "all" || p.type === state.pubType;
        const gOk = state.pubTag === "all" || p.tags.includes(state.pubTag);
        const q = `${p.title} ${p.authors} ${p.venue} ${p.tags.join(" ")}`.toLowerCase();
        const sOk = !state.pubSearch || q.includes(state.pubSearch);
        return yOk && tOk && gOk && sOk;
      });
      if (state.pubSort === "year-desc") items.sort((a, b) => b.year - a.year || b.citations - a.citations);
      else if (state.pubSort === "year-asc") items.sort((a, b) => a.year - b.year);
      else items.sort((a, b) => b.citations - a.citations);

      document.getElementById("pubCount").textContent = `Showing ${items.length} of ${pubs.length} papers`;
      const listEl = document.getElementById("pubList");
      if (!items.length) {
        listEl.innerHTML = `<div class="bento-card">No papers match your active search/filter selection.</div>`;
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
            <h3 style="font-family:var(--font-display); margin:0.35rem 0;">${esc(p.title)}</h3>
            <p style="margin:0 0 0.7rem; color:var(--ink-muted); font-size:0.92rem;">${esc(p.authors)} · DOI: ${esc(p.doi)}</p>
            <div style="display:flex; flex-wrap:wrap; gap:0.45rem; align-items:center;">
              <button type="button" class="btn btn-sm" data-abs="${p.id}" aria-expanded="false">Read Abstract</button>
              <button type="button" class="btn btn-sm btn-primary" data-cpy="${p.id}">Copy Citation</button>
              ${p.tags.map((t) => `<span class="badge">${esc(t)}</span>`).join("")}
            </div>
            <div class="pub-abstract">${esc(p.abstract)}</div>
          </article>`
        )
        .join("");
    };

    document.getElementById("pubSearch").addEventListener("input", (e) => {
      state.pubSearch = e.target.value.trim().toLowerCase();
      renderPubs();
    });
    yearSel.addEventListener("change", (e) => {
      state.pubYear = e.target.value;
      renderChart();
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
    tagRow.addEventListener("click", (e) => {
      const b = e.target.closest("[data-tag]");
      if (!b) return;
      state.pubTag = b.dataset.tag;
      tagRow.querySelectorAll("[data-tag]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      renderPubs();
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
      document.getElementById("pubSearch").value = "";
      yearSel.value = "all";
      typeSel.value = "all";
      document.getElementById("pubSort").value = "year-desc";
      tagRow.querySelectorAll("[data-tag]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.tag === "all")));
      renderChart();
      renderPubs();
    });

    document.getElementById("pubChartSvg").addEventListener("click", (e) => {
      const b = e.target.closest("[data-cyr]");
      if (!b) return;
      state.pubYear = state.pubYear === b.dataset.cyr ? "all" : b.dataset.cyr;
      yearSel.value = state.pubYear;
      renderChart();
      renderPubs();
    });

    document.getElementById("pubList").addEventListener("click", (e) => {
      const abs = e.target.closest("[data-abs]");
      if (abs) {
        const c = abs.closest(".pub-card");
        const open = c.classList.toggle("is-open");
        abs.setAttribute("aria-expanded", String(open));
        abs.textContent = open ? "Hide Abstract" : "Read Abstract";
        return;
      }
      const cpy = e.target.closest("[data-cpy]");
      if (cpy) {
        const pub = pubs.find((p) => p.id === cpy.dataset.cpy);
        if (!pub) return;
        const txt = formatCite(pub, state.citeFmt);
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
    renderPubs();

    // Projects filter tabs
    const pTabs = ["All", "Ongoing", "Completed"];
    const pBar = document.getElementById("projectTabs");
    pBar.innerHTML = pTabs.map((t) => `<button type="button" class="pill" data-ptab="${t}" aria-pressed="${t === state.projTab}">${t}</button>`).join("");
    const renderProj = () => {
      const items = DATA.projects.filter((pr) => state.projTab === "All" || pr.status === state.projTab);
      document.getElementById("projectsGrid").innerHTML = items
        .map(
          (pr) => `
          <article class="bento-card">
            <div style="display:flex; justify-content:space-between; margin-bottom:0.4rem;">
              <span class="badge badge-accent">${esc(pr.status)}</span>
              <span style="font-family:var(--font-mono); font-size:0.74rem; color:var(--ink-muted);">${esc(pr.period)}</span>
            </div>
            <h3 style="font-family:var(--font-display); margin:0 0 0.35rem;">${esc(pr.title)}</h3>
            <p style="margin:0 0 0.55rem; color:var(--ink-muted);">${esc(pr.summary)}</p>
            <div style="font-family:var(--font-mono); font-size:0.74rem;">${esc(pr.funder)}</div>
          </article>`
        )
        .join("");
    };
    pBar.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ptab]");
      if (!b) return;
      state.projTab = b.dataset.ptab;
      pBar.querySelectorAll("[data-ptab]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      renderProj();
    });
    renderProj();
  }

  function initAcademicsPage() {
    const levels = ["All", ...Array.from(new Set(DATA.courses.map((c) => c.level)))];
    const cBar = document.getElementById("courseTabs");
    cBar.innerHTML = levels.map((l) => `<button type="button" class="pill" data-lvl="${esc(l)}" aria-pressed="${l === state.courseTab}">${esc(l)}</button>`).join("");

    const renderCourses = () => {
      const list = DATA.courses.filter((c) => state.courseTab === "All" || c.level === state.courseTab);
      document.getElementById("coursesGrid").innerHTML = list
        .map(
          (c) => `
          <div class="flip-card">
            <div class="flip-card-inner">
              <article class="flip-face">
                <div>
                  <div style="display:flex; justify-content:space-between; margin-bottom:0.5rem;">
                    <span class="badge badge-accent">${esc(c.code)}</span>
                    <span style="font-family:var(--font-mono); font-size:0.74rem; color:var(--ink-muted);">${esc(c.level)} · ${c.credits} Cr</span>
                  </div>
                  <h3 style="font-family:var(--font-display); margin:0 0 0.45rem;">${esc(c.title)}</h3>
                  <p style="margin:0; color:var(--ink-muted); font-size:0.93rem;">${esc(c.frontSummary)}</p>
                </div>
                <div>
                  <button type="button" class="btn btn-sm btn-primary" data-flip-btn aria-pressed="false">Flip for Syllabus &amp; Outcomes ↻</button>
                </div>
              </article>

              <article class="flip-face flip-back">
                <div>
                  <span class="badge">${esc(c.code)} · SYLLABUS &amp; OUTCOMES</span>
                  <p style="margin:0.65rem 0 0.5rem;"><strong>Structure:</strong> ${esc(c.backSyllabus)}</p>
                  <p style="margin:0; color:var(--ink-muted);"><strong>Outcome:</strong> ${esc(c.outcomes)}</p>
                </div>
                <div>
                  <button type="button" class="btn btn-sm" data-flip-btn aria-pressed="true">Flip Back ↺</button>
                </div>
              </article>
            </div>
          </div>`
        )
        .join("");
    };

    document.getElementById("coursesGrid").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-flip-btn]");
      if (!btn) return;
      const card = btn.closest(".flip-card");
      const flipped = card.classList.toggle("is-flipped");
      card.querySelectorAll("[data-flip-btn]").forEach((b) => b.setAttribute("aria-pressed", String(flipped)));
    });

    cBar.addEventListener("click", (e) => {
      const b = e.target.closest("[data-lvl]");
      if (!b) return;
      state.courseTab = b.dataset.lvl;
      cBar.querySelectorAll("[data-lvl]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      renderCourses();
    });
    renderCourses();

    document.getElementById("studentsGrid").innerHTML = DATA.students
      .map(
        (s) => `
        <article class="bento-card">
          <div style="display:flex; justify-content:space-between; margin-bottom:0.35rem;">
            <span class="badge badge-accent">${esc(s.degree)}</span>
            <span style="font-family:var(--font-mono); font-size:0.74rem;">${esc(s.status)}</span>
          </div>
          <h3 style="font-family:var(--font-display); margin:0 0 0.25rem;">${esc(s.name)}</h3>
          <p style="margin:0; color:var(--ink-muted);">${esc(s.topic)}</p>
        </article>`
      )
      .join("");

    if (DATA.features.testimonialsCarousel === false) {
      document.getElementById("testimonialsBox").style.display = "none";
    } else {
      const syncT = () => {
        const t = DATA.testimonials[state.testIdx];
        document.getElementById("testQuote").textContent = `“${t.quote}”`;
        document.getElementById("testAuthor").textContent = t.author + " — ";
        document.getElementById("testRole").textContent = t.role;
      };
      document.getElementById("prevTest").addEventListener("click", () => {
        state.testIdx = (state.testIdx - 1 + DATA.testimonials.length) % DATA.testimonials.length;
        syncT();
      });
      document.getElementById("nextTest").addEventListener("click", () => {
        state.testIdx = (state.testIdx + 1) % DATA.testimonials.length;
        syncT();
      });
      syncT();
    }

    if (DATA.features.faqAccordion === false) {
      document.getElementById("faqBox").style.display = "none";
    } else {
      const faq = document.getElementById("faqList");
      faq.innerHTML = DATA.faqs
        .map(
          (f, i) => `
          <div class="faq-row ${i === 0 ? "is-open" : ""}">
            <button type="button" class="faq-btn" aria-expanded="${i === 0}">
              <span>${esc(f.q)}</span><span aria-hidden="true">${i === 0 ? "−" : "+"}</span>
            </button>
            <div class="faq-ans">${esc(f.a)}</div>
          </div>`
        )
        .join("");
      faq.addEventListener("click", (e) => {
        const b = e.target.closest(".faq-btn");
        if (!b) return;
        const row = b.closest(".faq-row");
        const open = row.classList.toggle("is-open");
        b.setAttribute("aria-expanded", String(open));
        b.lastElementChild.textContent = open ? "−" : "+";
      });
    }
  }

  function initDossierPage() {
    document.getElementById("dossierBio").innerHTML = DATA.profile.bioParagraphs.map((t) => `<p>${esc(t)}</p>`).join("");
    document.getElementById("newsGrid").innerHTML = DATA.news
      .map(
        (n) => `
        <article class="bento-card">
          <div style="display:flex; justify-content:space-between; margin-bottom:0.35rem;">
            <span class="badge badge-accent">${esc(n.tag)}</span>
            <span style="font-family:var(--font-mono); font-size:0.74rem; color:var(--ink-muted);">${esc(n.date)}</span>
          </div>
          <p style="margin:0;">${esc(n.text)}</p>
        </article>`
      )
      .join("");

    const tl = document.getElementById("dossierTimeline");
    tl.innerHTML = DATA.timeline
      .map(
        (t, i) => `
        <article class="tl-item ${i === 0 ? "is-open" : ""}">
          <button type="button" class="tl-btn" aria-expanded="${i === 0}">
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
      const b = e.target.closest(".tl-btn");
      if (!b) return;
      const item = b.closest(".tl-item");
      const open = item.classList.toggle("is-open");
      b.setAttribute("aria-expanded", String(open));
    });

    const tabs = document.getElementById("recTabs");
    const catBar = document.getElementById("awardCatBar");
    const cats = ["All", ...Array.from(new Set(DATA.awards.map((a) => a.category)))];
    catBar.innerHTML = cats.map((c) => `<button type="button" class="pill" data-acat="${esc(c)}" aria-pressed="${c === state.awardCat}">${esc(c)}</button>`).join("");

    const renderRec = () => {
      const grid = document.getElementById("recGrid");
      catBar.style.display = state.recTab === "awards" ? "flex" : "none";
      if (state.recTab === "awards") {
        const list = DATA.awards.filter((a) => state.awardCat === "All" || a.category === state.awardCat);
        grid.innerHTML = list
          .map(
            (a) => `
            <article class="bento-card">
              <div style="display:flex; justify-content:space-between; margin-bottom:0.4rem;">
                <span class="badge badge-accent">${esc(a.category)}</span>
                <span style="font-family:var(--font-mono); font-size:0.74rem;">${esc(a.year)}</span>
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
            <article class="bento-card">
              <div style="display:flex; justify-content:space-between; margin-bottom:0.4rem;">
                <span class="badge badge-accent">${esc(pt.status)}</span>
                <span style="font-family:var(--font-mono); font-size:0.74rem;">${esc(pt.number)}</span>
              </div>
              <h3 style="font-family:var(--font-display); margin:0 0 0.3rem;">${esc(pt.title)}</h3>
              <div style="font-family:var(--font-mono); font-size:0.75rem; color:var(--ink-muted);">Year: ${esc(pt.year)}</div>
            </article>`
          )
          .join("");
      } else {
        grid.innerHTML = DATA.talks
          .map(
            (tk) => `
            <article class="bento-card">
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
    catBar.addEventListener("click", (e) => {
      const b = e.target.closest("[data-acat]");
      if (!b) return;
      state.awardCat = b.dataset.acat;
      catBar.querySelectorAll("[data-acat]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      renderRec();
    });
    renderRec();
  }

  function initConnectPage() {
    const p = DATA.profile;
    const mail = document.getElementById("cEmail");
    mail.textContent = p.email;
    mail.href = "mailto:" + p.email;
    document.getElementById("cPhone").textContent = p.phone;
    document.getElementById("cOffice").textContent = p.office;
    document.getElementById("cHours").textContent = p.officeHoursNote;

    if (DATA.features.officeHoursWidget === false) {
      document.getElementById("officeBox").style.display = "none";
    } else {
      const wrap = document.getElementById("officeSlots");
      const msg = document.getElementById("officeStatus");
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
        msg.textContent = state.slot ? `Reserved slot (preview): ${state.slot}` : "Click any slot to select an advising window.";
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
    const mIn = document.getElementById("fMsg");
    const cnt = document.getElementById("fCounter");
    const okBox = document.getElementById("fSuccess");

    const check = (inp, id, fn) => {
      const err = fn(inp.value.trim());
      document.getElementById(id).textContent = err;
      inp.setAttribute("aria-invalid", String(Boolean(err)));
      return !err;
    };
    const r = {
      n: (v) => (v.length < 2 ? "Name requires at least 2 characters." : ""),
      e: (v) => (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? "Enter a valid email address." : ""),
      s: (v) => (v.length < 4 ? "Subject requires at least 4 characters." : ""),
      m: (v) => (v.length < 15 ? "Message must be at least 15 characters." : "")
    };

    nIn.addEventListener("input", () => check(nIn, "eName", r.n));
    eIn.addEventListener("input", () => check(eIn, "eEmail", r.e));
    sIn.addEventListener("input", () => check(sIn, "eSubject", r.s));
    mIn.addEventListener("input", () => {
      cnt.textContent = `${mIn.value.length} / 500`;
      check(mIn, "eMsg", r.m);
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const valid =
        check(nIn, "eName", r.n) &
        check(eIn, "eEmail", r.e) &
        check(sIn, "eSubject", r.s) &
        check(mIn, "eMsg", r.m);
      if (!valid) {
        toast("Please resolve validation errors");
        return;
      }
      okBox.classList.add("is-visible");
      form.reset();
      cnt.textContent = "0 / 500";
      toast("Message validated locally");
    });
  }

  buildSharedShell();
  applyTheme();

  if (PAGE === "home") initHomePage();
  else if (PAGE === "scholarship") initScholarshipPage();
  else if (PAGE === "academics") initAcademicsPage();
  else if (PAGE === "dossier") initDossierPage();
  else if (PAGE === "connect") initConnectPage();

  initObservers();
})();
