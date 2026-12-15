/**
 * Admin Multi-Angle Sign Verification Controller (/admin/signs).
 * Renders 4 synchronized 3D/2D viewing angles (front, left, side, hands), inspects joint angles,
 * and allows human admin reviewers to mark signs verified/unverified with reference sources.
 */
(function () {
  document.addEventListener("DOMContentLoaded", () => {
    const t = (k, vars) => (window.SVI18n ? window.SVI18n.t(k, vars) : k);
    let payload = window.SV_SIGNS_PAYLOAD || { alphabets: [], numbers: [], words: [], phrases: [], isl_signs: [] };

    function collectAllSigns(p) {
      return [
        ...(p.words || []),
        ...(p.phrases || []),
        ...(p.alphabets || []),
        ...(p.numbers || []),
        ...(p.isl_signs || []),
      ];
    }

    let allSigns = collectAllSigns(payload);
    let filteredSigns = [...allSigns];
    let selectedKey = allSigns[0]?.key || null;

    const searchInput = document.getElementById("adminSignSearch");
    const langSelect = document.getElementById("adminFilterLang");
    const statusSelect = document.getElementById("adminFilterStatus");
    const catSelect = document.getElementById("adminFilterCategory");
    const listEl = document.getElementById("adminSignList");
    const countsBadge = document.getElementById("adminReviewCountsBadge");

    const titleEl = document.getElementById("adminSelTitle");
    const langBadge = document.getElementById("adminSelLangBadge");
    const statusBadge = document.getElementById("adminSelStatusBadge");
    const camBadge = document.getElementById("adminSelCamBadge");
    const instrEl = document.getElementById("adminSelInstruction");
    const svgCardEl = document.getElementById("adminSvgCard");
    const poseGridEl = document.getElementById("adminPoseSummaryGrid");
    const jointBodyEl = document.getElementById("adminJointTableBody");
    const auditMetaEl = document.getElementById("adminAuditMeta");

    const refInput = document.getElementById("adminRefSourceInput");
    const notesInput = document.getElementById("adminReviewerNotesInput");
    const confirmCheck = document.getElementById("adminHumanConfirmCheck");
    const verifyBtn = document.getElementById("adminMarkVerifiedBtn");
    const unverifyBtn = document.getElementById("adminMarkUnverifiedBtn");

    // Initialize 4 synchronized multi-angle avatar instances
    const angleConfigs = [
      { id: "adminAngleFront", preset: "front" },
      { id: "adminAngleLeft", preset: "left" },
      { id: "adminAngleSide", preset: "side" },
      { id: "adminAngleHands", preset: "hands" },
    ];
    const anglePlayers = [];
    if (window.SignAvatarPlayer) {
      angleConfigs.forEach(({ id, preset }) => {
        const host = document.getElementById(id);
        if (host) {
          const player = new window.SignAvatarPlayer(host, allSigns, { loopDemo: true });
          player.setViewAngle(preset);
          anglePlayers.push(player);
        }
      });
    }

    function updateCounts() {
      const verifiedCount = allSigns.filter((s) => s.verification_status === "verified").length;
      if (countsBadge) {
        countsBadge.textContent = `${verifiedCount} / ${allSigns.length} ${t("ver_verified") || "Verified"}`;
      }
    }

    function applyFilters() {
      const q = (searchInput?.value || "").trim().toLowerCase();
      const langF = langSelect?.value || "all";
      const statF = statusSelect?.value || "all";
      const catF = catSelect?.value || "all";

      filteredSigns = allSigns.filter((s) => {
        if (langF !== "all" && s.sign_language !== langF) return false;
        if (statF !== "all" && s.verification_status !== statF) return false;
        if (catF !== "all" && s.category !== catF) return false;
        if (q && !s.key.toLowerCase().includes(q) && !s.label.toLowerCase().includes(q)) return false;
        return true;
      });
      renderSignList();
    }

    function renderSignList() {
      if (!listEl) return;
      listEl.textContent = "";
      if (!filteredSigns.length) {
        const empty = document.createElement("div");
        empty.className = "small sv-text-muted p-2";
        empty.textContent = t("admin_no_match") || "No signs match current filters.";
        listEl.appendChild(empty);
        return;
      }

      filteredSigns.forEach((s) => {
        const btn = document.createElement("button");
        btn.type = "button";
        const isSel = s.key === selectedKey;
        btn.className = `btn btn-sm text-start d-flex justify-content-between align-items-center gap-2 ${
          isSel ? "btn-sv-primary" : "btn-outline-light border-secondary"
        }`;
        btn.setAttribute("role", "option");
        btn.setAttribute("aria-selected", isSel ? "true" : "false");

        const leftSpan = document.createElement("span");
        leftSpan.className = "text-truncate";
        leftSpan.textContent = `${s.key} · ${s.label}`;

        const badgesWrap = document.createElement("span");
        badgesWrap.className = "d-inline-flex gap-1 flex-shrink-0";

        const lb = document.createElement("span");
        lb.className = "badge text-bg-dark border border-info border-opacity-50";
        lb.textContent = s.sign_language;

        const vb = document.createElement("span");
        vb.className = s.verification_status === "verified" ? "badge text-bg-success" : "badge text-bg-warning text-dark";
        vb.textContent = s.verification_status === "verified" ? (t("ver_verified") || "Verified") : (t("ver_unverified") || "Unverified");

        badgesWrap.appendChild(lb);
        badgesWrap.appendChild(vb);
        btn.appendChild(leftSpan);
        btn.appendChild(badgesWrap);

        btn.addEventListener("click", () => selectSign(s.key));
        listEl.appendChild(btn);
      });
    }

    function renderSelectedDetails(sign) {
      if (!sign) return;
      if (titleEl) titleEl.textContent = `${sign.label} (${sign.key})`;
      if (langBadge) langBadge.textContent = sign.sign_language || "ASL";

      const isVer = sign.verification_status === "verified";
      if (statusBadge) {
        statusBadge.className = `badge ${isVer ? "text-bg-success" : "text-bg-warning text-dark"}`;
        statusBadge.textContent = isVer ? (t("ver_verified") || "Verified") : (t("ver_unverified") || "Unverified");
      }
      if (camBadge) {
        camBadge.className = `badge ${sign.camera_supported ? "text-bg-info" : "text-bg-secondary"}`;
        camBadge.textContent = sign.camera_supported ? (t("cam_supported_badge") || "Camera Supported") : (t("cam_visual_badge") || "Visual/3D Only");
      }
      if (instrEl) {
        instrEl.textContent = `${sign.instruction} (${sign.camera_notes || ""})`;
      }
      if (svgCardEl && window.renderSignSvg) {
        svgCardEl.innerHTML = `<div style="transform:scale(0.68);transform-origin:right center;">${window.renderSignSvg(sign)}</div>`;
      }

      if (refInput) refInput.value = sign.reference_source || "";
      if (notesInput) notesInput.value = sign.reviewer_notes || "";
      if (confirmCheck) confirmCheck.checked = false;
      if (auditMetaEl) {
        auditMetaEl.textContent = sign.reviewed_by
          ? `${t("admin_last_reviewed") || "Last reviewed by"} ${sign.reviewed_by} (${sign.reviewed_at || ""})`
          : (t("admin_not_reviewed_yet") || "Not yet signed off by a human reviewer.");
      }

      // Render pose metadata summary
      const pose = sign.pose || {};
      const rh = pose.right_hand || {};
      const lh = pose.left_hand || {};
      const mv = pose.movement || {};
      const fe = pose.facial_expression || {};
      if (poseGridEl) {
        poseGridEl.textContent = "";
        const cells = [
          ["Right Location", `${rh.location?.zone || "neutral"} [${(rh.location?.target || []).join(", ")}]`],
          ["Right Palm", `${rh.palm_orientation?.facing || "forward"} · wrist [${(rh.palm_orientation?.wrist_rot_deg || []).join("°, ")}°]`],
          ["Right Thumb", `${rh.thumb_position?.mode || ""} (contact: ${rh.thumb_position?.contact || "none"})`],
          ["Left Hand", `${lh.active ? `Active @ ${lh.location?.zone} (${lh.palm_orientation?.facing})` : "Neutral / Resting"} (${pose.hand_symmetry || "one_handed"})`],
          ["Movement", `${mv.type || "static"} · ${(mv.keyframes || []).length} keyframes · ${mv.duration_ms || 1200}ms`],
          ["Facial Cue", `${fe.name || "neutral"} · smile ${fe.smile ?? 0} · brow ${fe.brow_lift ?? 0}`],
        ];
        cells.forEach(([lbl, val]) => {
          const col = document.createElement("div");
          col.className = "col-md-6";
          const box = document.createElement("div");
          box.className = "p-2 rounded bg-black bg-opacity-25 border border-secondary border-opacity-25";
          const sLbl = document.createElement("strong");
          sLbl.className = "text-info d-block";
          sLbl.textContent = lbl;
          const sVal = document.createElement("span");
          sVal.className = "text-light";
          sVal.textContent = val;
          box.appendChild(sLbl);
          box.appendChild(sVal);
          col.appendChild(box);
          poseGridEl.appendChild(col);
        });
      }

      // Render finger joint angles table
      if (jointBodyEl) {
        jointBodyEl.textContent = "";
        [["Right", rh], ["Left", lh]].forEach(([sideName, hData]) => {
          if (!hData || !hData.joints) return;
          if (sideName === "Left" && !hData.active) return;
          ["thumb", "index", "middle", "ring", "pinky"].forEach((fname) => {
            const j = hData.joints[fname] || {};
            const tr = document.createElement("tr");
            [sideName, fname, `${j.mcp ?? 0}°`, `${j.pip ?? 0}°`, `${j.dip ?? 0}°`, `${j.abduction ?? 0}°`].forEach((txt) => {
              const td = document.createElement("td");
              td.textContent = txt;
              tr.appendChild(td);
            });
            jointBodyEl.appendChild(tr);
          });
        });
      }
    }

    function selectSign(key) {
      const sign = allSigns.find((s) => s.key === key);
      if (!sign) return;
      selectedKey = sign.key;
      renderSignList();
      renderSelectedDetails(sign);

      // Load exact sign pose token directly across all 4 angle viewports
      const tok = {
        display: sign.label,
        key: sign.key,
        sign_key: sign.key,
        sign_language: sign.sign_language,
        type: sign.category === "alphabet" ? "char" : "word",
        supported: true,
        repeated_from_prev: false,
      };
      anglePlayers.forEach((player, idx) => {
        player.loadSequence([tok], { loop: true });
        player.setViewAngle(angleConfigs[idx].preset);
      });
    }

    document.getElementById("adminPlayAllBtn")?.addEventListener("click", () => anglePlayers.forEach((p) => p.play()));
    document.getElementById("adminPauseAllBtn")?.addEventListener("click", () => anglePlayers.forEach((p) => p.pause()));
    document.getElementById("adminReplayAllBtn")?.addEventListener("click", () => anglePlayers.forEach((p) => p.replay()));
    const slowBtn = document.getElementById("adminSlowAllBtn");
    slowBtn?.addEventListener("click", () => {
      let active = false;
      anglePlayers.forEach((p) => {
        active = p.toggleSlowMotion();
      });
      slowBtn.classList.toggle("active", active);
    });

    document.getElementById("adminPrevSignBtn")?.addEventListener("click", () => {
      const idx = filteredSigns.findIndex((s) => s.key === selectedKey);
      if (idx > 0) selectSign(filteredSigns[idx - 1].key);
    });
    document.getElementById("adminNextSignBtn")?.addEventListener("click", () => {
      const idx = filteredSigns.findIndex((s) => s.key === selectedKey);
      if (idx >= 0 && idx < filteredSigns.length - 1) selectSign(filteredSigns[idx + 1].key);
    });

    async function submitReview(targetStatus) {
      if (!selectedKey) return;
      if (!confirmCheck?.checked) {
        window.SVToast?.(t("admin_confirm_req") || "Please check the human reviewer confirmation box.", "warning");
        confirmCheck?.focus();
        return;
      }
      const res = await window.SVFetch(`/api/admin/signs/${encodeURIComponent(selectedKey)}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          verification_status: targetStatus,
          reference_source: refInput?.value || "",
          notes: notesInput?.value || "",
          human_confirmed: true,
          reviewer_type: "human",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        window.SVToast?.(data.error || "Failed to save review.", "danger");
        return;
      }
      const rev = data.review;
      allSigns.forEach((s) => {
        if (s.key === selectedKey) {
          s.verification_status = rev.verification_status;
          s.reference_source = rev.reference_source;
          s.reviewed_by = rev.reviewer_name;
          s.reviewed_at = rev.reviewed_at;
          s.reviewer_notes = rev.notes;
        }
      });
      updateCounts();
      applyFilters();
      renderSelectedDetails(allSigns.find((s) => s.key === selectedKey));
      window.SVToast?.(`Saved review for ${selectedKey}: ${rev.verification_status}`, "success");
    }

    verifyBtn?.addEventListener("click", () => submitReview("verified"));
    unverifyBtn?.addEventListener("click", () => submitReview("unverified"));

    searchInput?.addEventListener("input", applyFilters);
    langSelect?.addEventListener("change", applyFilters);
    statusSelect?.addEventListener("change", applyFilters);
    catSelect?.addEventListener("change", applyFilters);

    updateCounts();
    applyFilters();
    if (selectedKey) selectSign(selectedKey);
  });
})();
