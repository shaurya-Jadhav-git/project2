/**
 * Admin Improvement Queue, Knowledge Rollback, 54-Question Eval Gate & Provider Terms Console.
 * Uses strict DOM createElement + textContent (zero raw HTML sinks).
 */
(function () {
  document.addEventListener("DOMContentLoaded", async () => {
    const t = (k, vars) => (window.SVI18n ? window.SVI18n.t(k, vars) : k);

    const consentCountEl = document.getElementById("impConsentCount");
    const feedbackCountsEl = document.getElementById("impFeedbackCounts");
    const pendingCountEl = document.getElementById("impPendingCount");
    const activeVerEl = document.getElementById("impActiveVer");
    const queueListEl = document.getElementById("impQueueList");
    const versionsListEl = document.getElementById("impVersionsList");
    const feedbackListEl = document.getElementById("impFeedbackList");
    const runScoreBtn = document.getElementById("impRunScoringBtn");
    const rollbackV0Btn = document.getElementById("impRollbackBaselineBtn");
    const evalForm = document.getElementById("impEvalForm");
    const evalResultBox = document.getElementById("impEvalResultBox");
    const evalHistoryListEl = document.getElementById("impEvalHistoryList");
    const termsCheckBtn = document.getElementById("termsCheckBtn");
    const termsResultBox = document.getElementById("impTermsResultBox");
    let lastOverviewData = null;

    function renderQueue(suggestions) {
      if (!queueListEl) return;
      queueListEl.textContent = "";
      if (!suggestions.length) {
        const em = document.createElement("div");
        em.className = "small sv-text-muted";
        em.textContent = t("imp_empty_queue");
        queueListEl.appendChild(em);
        return;
      }
      suggestions.forEach((s) => {
        const card = document.createElement("div");
        card.className = "p-3 rounded-4 bg-dark bg-opacity-50 border border-info border-opacity-25";

        const top = document.createElement("div");
        top.className = "d-flex flex-wrap justify-content-between align-items-center gap-2 mb-1";
        const badges = document.createElement("div");
        badges.className = "d-flex flex-wrap gap-1";

        const typeB = document.createElement("span");
        typeB.className = "badge text-bg-info text-dark";
        typeB.textContent = s.suggestion_type;
        badges.appendChild(typeB);

        const stB = document.createElement("span");
        stB.className = `badge ${s.status === "approved" ? "text-bg-success" : s.status === "pending" ? "text-bg-warning text-dark" : "text-bg-secondary"}`;
        stB.textContent = `${s.status} · score ${Number(s.reviewer_score || 0).toFixed(2)}`;
        badges.appendChild(stB);

        top.appendChild(badges);
        card.appendChild(top);

        const title = document.createElement("div");
        title.className = "fw-bold text-white small";
        title.textContent = `${s.target_key} -> ${s.proposed_text}`;
        card.appendChild(title);

        if (s.rationale) {
          const rat = document.createElement("div");
          rat.className = "small sv-text-muted";
          rat.textContent = s.rationale;
          card.appendChild(rat);
        }

        if (s.status === "pending") {
          const btns = document.createElement("div");
          btns.className = "d-flex gap-2 mt-2";

          const appBtn = document.createElement("button");
          appBtn.type = "button";
          appBtn.className = "btn btn-sm btn-success";
          appBtn.textContent = t("imp_btn_approve");
          appBtn.addEventListener("click", async () => {
            const r = await window.SVFetch(`/api/admin/improvements/suggestions/${s.id}/approve`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ review_note: "Approved via admin queue" }),
            });
            if (r.ok) {
              window.SVToast?.(t("imp_approved_toast"), "success");
              await loadOverview();
            }
          });

          const rejBtn = document.createElement("button");
          rejBtn.type = "button";
          rejBtn.className = "btn btn-sm btn-outline-danger";
          rejBtn.textContent = t("imp_btn_reject");
          rejBtn.addEventListener("click", async () => {
            const r = await window.SVFetch(`/api/admin/improvements/suggestions/${s.id}/reject`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ review_note: "Rejected via admin queue" }),
            });
            if (r.ok) {
              window.SVToast?.(t("imp_rejected_toast"), "info");
              await loadOverview();
            }
          });

          btns.appendChild(appBtn);
          btns.appendChild(rejBtn);
          card.appendChild(btns);
        }
        queueListEl.appendChild(card);
      });
    }

    function renderVersions(versions) {
      if (!versionsListEl) return;
      versionsListEl.textContent = "";
      if (!versions.length) {
        const em = document.createElement("div");
        em.className = "small sv-text-muted";
        em.textContent = t("imp_empty_versions");
        versionsListEl.appendChild(em);
        return;
      }
      versions.forEach((v) => {
        const row = document.createElement("div");
        row.className = "p-2 rounded-3 bg-dark bg-opacity-50 border border-secondary border-opacity-25 d-flex justify-content-between align-items-center gap-2";
        const left = document.createElement("div");
        left.className = "small text-light";
        left.textContent = `v${v.version} (${v.action}) · ${v.summary}`;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn btn-sm btn-outline-warning flex-shrink-0";
        btn.textContent = t("imp_btn_rollback", { ver: v.version });
        btn.addEventListener("click", async () => {
          const r = await window.SVFetch("/api/admin/improvements/rollback", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ target_version: v.version, reason: `Rollback to v${v.version}` }),
          });
          if (r.ok) {
            window.SVToast?.(t("imp_rollback_toast", { ver: v.version }), "info");
            await loadOverview();
          }
        });
        row.appendChild(left);
        row.appendChild(btn);
        versionsListEl.appendChild(row);
      });
    }

    function renderFeedback(reports) {
      if (!feedbackListEl) return;
      feedbackListEl.textContent = "";
      if (!reports.length) {
        const em = document.createElement("div");
        em.className = "small sv-text-muted";
        em.textContent = t("imp_empty_feedback");
        feedbackListEl.appendChild(em);
        return;
      }
      reports.forEach((f) => {
        const row = document.createElement("div");
        row.className = "p-2 rounded-3 bg-dark bg-opacity-50 border border-secondary border-opacity-25 small";
        const tag = `${f.target_type} · ${f.rating}${f.sign_key ? ` (${f.sign_key} / ${f.sign_language})` : ""}`;
        row.textContent = `${tag}: ${f.source_text || f.comment || "(no text)"}`;
        feedbackListEl.appendChild(row);
      });
    }

    function renderEvalHistory(runs) {
      if (!evalHistoryListEl) return;
      evalHistoryListEl.textContent = "";
      runs.forEach((r) => {
        const row = document.createElement("div");
        row.className = `p-2 rounded-3 border ${r.blocked ? "border-danger text-danger" : "border-success text-success"} bg-dark bg-opacity-50`;
        row.textContent = `${r.candidate_tag}: ${r.passed_cases}/${r.total_cases} (${Number(r.candidate_score).toFixed(3)}) vs ${Number(r.baseline_score).toFixed(3)} · ${r.blocked ? "BLOCKED" : "PASSED"}`;
        evalHistoryListEl.appendChild(row);
      });
    }

    async function loadOverview() {
      const res = await fetch("/api/admin/improvements/overview");
      if (!res.ok) return;
      const data = await res.json();
      lastOverviewData = data;
      if (consentCountEl) consentCountEl.textContent = String(data.consenting_users || 0);
      const fs = data.feedback_summary || {};
      if (feedbackCountsEl) feedbackCountsEl.textContent = `${fs.up || 0} / ${fs.down || 0} / ${fs.wrong_sign || 0}`;
      const pending = (data.suggestions || []).filter((s) => s.status === "pending").length;
      if (pendingCountEl) pendingCountEl.textContent = String(pending);
      if (activeVerEl) activeVerEl.textContent = `v${data.active_snapshot?.version || 0}`;
      renderQueue(data.suggestions || []);
      renderVersions(data.versions || []);
      renderFeedback(data.feedback_reports || []);
      renderEvalHistory(data.eval_runs || []);
    }

    window.SVI18n?.onChange(() => {
      if (!lastOverviewData) return;
      renderQueue(lastOverviewData.suggestions || []);
      renderVersions(lastOverviewData.versions || []);
      renderFeedback(lastOverviewData.feedback_reports || []);
      renderEvalHistory(lastOverviewData.eval_runs || []);
    });

    runScoreBtn?.addEventListener("click", async () => {
      runScoreBtn.disabled = true;
      try {
        const res = await window.SVFetch("/api/admin/improvements/score-chats", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sample_limit: 12 }),
        });
        const d = await res.json();
        window.SVToast?.(d.message || `Created ${(d.created_suggestions || []).length} pending suggestion(s).`, res.ok ? "success" : "danger");
        await loadOverview();
      } finally {
        runScoreBtn.disabled = false;
      }
    });

    rollbackV0Btn?.addEventListener("click", async () => {
      const res = await window.SVFetch("/api/admin/improvements/rollback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target_version: 0, reason: "Rollback to baseline v0" }),
      });
      if (res.ok) {
        window.SVToast?.(t("imp_rollback_v0_toast"), "info");
        await loadOverview();
      }
    });

    evalForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!evalResultBox) return;
      const res = await window.SVFetch("/api/admin/improvements/eval-gate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidate_tag: document.getElementById("evalTagInput")?.value || "candidate",
          primary_model: document.getElementById("evalPrimaryInput")?.value || "sv-primary-v1",
          system_prompt_override: document.getElementById("evalPromptInput")?.value || "",
        }),
      });
      const d = await res.json();
      evalResultBox.className = `alert ${d.blocked ? "alert-danger" : "alert-success"} py-2 small mt-3`;
      evalResultBox.textContent = d.blocked
        ? d.block_reason
        : `Passed (${d.eval_run?.passed_cases}/${d.eval_run?.total_cases}, score ${Number(d.candidate_score).toFixed(3)} >= baseline ${Number(d.baseline_score).toFixed(3)}).`;
      evalResultBox.classList.remove("d-none");
      await loadOverview();
    });

    termsCheckBtn?.addEventListener("click", async () => {
      if (!termsResultBox) return;
      const res = await window.SVFetch("/api/admin/improvements/training-terms-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider_name: document.getElementById("termsProviderSelect")?.value || "gemini",
          terms_reviewed: Boolean(document.getElementById("termsReviewedCheck")?.checked),
          written_permission_ref: document.getElementById("termsPermRefInput")?.value || "",
        }),
      });
      const d = await res.json();
      termsResultBox.className = `alert ${d.allowed ? "alert-success" : "alert-danger"} py-2 small mt-3`;
      termsResultBox.textContent = d.allowed ? `Allowed (${d.provider}): ${d.policy_summary}` : `${d.blocking_reason} (${d.terms_url || "no terms URL"})`;
      termsResultBox.classList.remove("d-none");
    });

    await loadOverview();
  });
})();
