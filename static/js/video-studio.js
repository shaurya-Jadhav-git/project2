/**
 * SILENT VOICE Video Studio Controller
 * - Token estimation + explicit confirmation + Abort/Refund
 * - AI short script generation + live editable planner breakdown
 * - Honest MediaRecorder & canvas.captureStream detection (WebM / MP4)
 * - Composited 720x540 video rendering with captions, unverified-sign badge, & optional Web Audio cues
 * - Video history save/delete/re-render
 */
(function () {
  document.addEventListener("DOMContentLoaded", async () => {
    const t = (k, vars) => (window.SVI18n ? window.SVI18n.t(k, vars) : k);
    const payload = window.SV_SIGNS_PAYLOAD || { alphabets: [], numbers: [], words: [], phrases: [], isl_signs: [] };
    const allSigns = [
      ...(payload.words || []),
      ...(payload.phrases || []),
      ...(payload.alphabets || []),
      ...(payload.numbers || []),
      ...(payload.isl_signs || []),
    ];
    const vCfg = window.SV_VIDEO_CONFIG || {
      daily_video_limit: 5,
      max_script_words: 25,
      max_duration_seconds: 45,
      max_prompt_chars: 300,
    };
    const isAuth = Boolean(window.SV_IS_AUTHENTICATED);

    const supportAlert = document.getElementById("vsSupportAlert");
    const quotaBadge = document.getElementById("vsDailyQuotaBadge");
    const balanceBadge = document.getElementById("vsTokenBalanceBadge");
    const promptInput = document.getElementById("vsPromptInput");
    const langSelect = document.getElementById("vsSignLangSelect");
    const formatSelect = document.getElementById("vsFormatSelect");
    const speedSelect = document.getElementById("vsSpeedSelect");
    const captionsCheck = document.getElementById("vsCaptionsCheck");
    const audioCheck = document.getElementById("vsAudioCheck");
    const fsCheck = document.getElementById("vsFingerspellCheck");

    const estimateBtn = document.getElementById("vsEstimateBtn");
    const abortJobBtn = document.getElementById("vsAbortJobBtn");
    const confirmCard = document.getElementById("vsConfirmCard");
    const estimateDetails = document.getElementById("vsEstimateDetails");
    const confirmGenBtn = document.getElementById("vsConfirmGenerateBtn");
    const cancelEstimateBtn = document.getElementById("vsCancelEstimateBtn");

    const scriptEditor = document.getElementById("vsScriptEditor");
    const lengthStats = document.getElementById("vsLengthStats");
    const lengthWarning = document.getElementById("vsLengthWarning");
    const unverifiedAlert = document.getElementById("vsUnverifiedAlert");
    const stageUnverifiedBadge = document.getElementById("vsStageUnverifiedBadge");
    const planScriptBtn = document.getElementById("vsPlanScriptBtn");
    const saveHistoryBtn = document.getElementById("vsSaveHistoryBtn");
    const tokenChipsEl = document.getElementById("vsTokenChips");
    const planSummaryEl = document.getElementById("vsPlanSummary");
    const historyListEl = document.getElementById("vsHistoryList");

    const avatarStage = document.getElementById("vsAvatarStage");
    const cameraToggleBtn = document.getElementById("vsCameraToggleBtn");
    const cameraIncludeCheck = document.getElementById("vsCameraIncludeCheck");
    const cameraStatus = document.getElementById("vsCameraStatus");
    const cameraPip = document.getElementById("vsCameraPip");
    const cameraPreview = document.getElementById("vsCameraPreview");
    const playPreviewBtn = document.getElementById("vsPlayPreviewBtn");
    const recordBtn = document.getElementById("vsRecordBtn");
    const stopRecordBtn = document.getElementById("vsStopRecordBtn");
    const recordStatusEl = document.getElementById("vsRecordStatus");
    const exportCard = document.getElementById("vsExportResultCard");
    const exportMetaBadge = document.getElementById("vsExportMetaBadge");
    const exportVerifyNote = document.getElementById("vsExportVerifyNote");
    const outputVideoEl = document.getElementById("vsOutputVideo");
    const downloadLink = document.getElementById("vsDownloadLink");

    let avatarPlayer = null;
    if (avatarStage && window.SignAvatarPlayer) {
      avatarPlayer = new window.SignAvatarPlayer(avatarStage, allSigns, { loopDemo: false, recordable: true });
    }

    document.querySelectorAll("[data-vs-angle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-vs-angle]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        avatarPlayer?.setViewAngle(btn.dataset.vsAngle);
      });
    });

    let activeProjectId = null;
    let activeReservedRequestId = null;
    let generateAbortController = null;
    let currentPlan = null;
    let lastProjects = [];
    let lastExportHasUnverified = null;
    let lastBlobUrl = null;
    let mediaRecorder = null;
    let isRecording = false;
    let recordRaf = null;
    let recordSafetyTimer = null;
    let cameraStream = null;

    function renderCameraStatus() {
      if (!cameraStatus) return;
      if (!cameraStream) {
        cameraStatus.textContent = t("vs_camera_off");
        return;
      }
      cameraStatus.textContent = t(cameraIncludeCheck?.checked ? "vs_camera_included" : "vs_camera_preview_only");
    }

    function stopLiveCamera() {
      if (cameraStream) {
        cameraStream.getTracks().forEach((track) => track.stop());
        cameraStream = null;
      }
      if (cameraPreview) {
        cameraPreview.pause();
        cameraPreview.srcObject = null;
      }
      cameraPip?.classList.add("d-none");
      if (cameraToggleBtn) {
        cameraToggleBtn.textContent = t("vs_camera_start");
        cameraToggleBtn.disabled = false;
      }
      renderCameraStatus();
    }

    async function startLiveCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (cameraStatus) cameraStatus.textContent = t("vs_camera_error", { message: "Camera access is not available in this browser." });
        return;
      }
      cameraToggleBtn.disabled = true;
      if (cameraStatus) cameraStatus.textContent = t("msg_cam_loading");
      try {
        cameraStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
          audio: false,
        });
        cameraPreview.srcObject = cameraStream;
        await cameraPreview.play();
        cameraPip?.classList.remove("d-none");
        cameraToggleBtn.textContent = t("vs_camera_stop");
        renderCameraStatus();
      } catch (error) {
        stopLiveCamera();
        const message = error?.message || "Permission was denied.";
        if (cameraStatus) cameraStatus.textContent = t("vs_camera_error", { message });
        window.SVToast?.(t("vs_camera_error", { message }), "warning");
      } finally {
        cameraToggleBtn.disabled = false;
      }
    }

    cameraToggleBtn?.addEventListener("click", () => {
      if (cameraStream) stopLiveCamera();
      else startLiveCamera();
    });
    cameraIncludeCheck?.addEventListener("change", renderCameraStatus);
    window.addEventListener("pagehide", stopLiveCamera);

    // ---------------------------------------------------------
    // 1. Browser MediaRecorder & Format Capability Detection
    // ---------------------------------------------------------
    function detectCapabilities() {
      const hasRecorder = typeof window !== "undefined" && typeof window.MediaRecorder === "function";
      const dummyCanvas = document.createElement("canvas");
      const hasCaptureStream = typeof dummyCanvas.captureStream === "function";
      const AudioCtx = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
      const hasAudioCtx = Boolean(AudioCtx);

      const webmCandidates = [
        { mime: "video/webm;codecs=vp9,opus", audio: true },
        { mime: "video/webm;codecs=vp8,opus", audio: true },
        { mime: "video/webm;codecs=vp9", audio: false },
        { mime: "video/webm;codecs=vp8", audio: false },
        { mime: "video/webm", audio: false },
      ];
      const mp4Candidates = [
        { mime: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", audio: true },
        { mime: "video/mp4;codecs=avc1", audio: false },
        { mime: "video/mp4", audio: false },
      ];

      let webmMime = null;
      let mp4Mime = null;
      if (hasRecorder && typeof window.MediaRecorder.isTypeSupported === "function") {
        const wHit = webmCandidates.find((c) => window.MediaRecorder.isTypeSupported(c.mime));
        webmMime = wHit ? wHit.mime : "video/webm";
        const mHit = mp4Candidates.find((c) => window.MediaRecorder.isTypeSupported(c.mime));
        mp4Mime = mHit ? mHit.mime : null;
      } else if (hasRecorder) {
        webmMime = "video/webm";
      }

      const supported = Boolean(hasRecorder && hasCaptureStream && (webmMime || mp4Mime));
      return { supported, hasRecorder, hasCaptureStream, hasAudioCtx, webmMime, mp4Mime };
    }

    const caps = detectCapabilities();
    if (formatSelect) {
      const mp4Opt = formatSelect.querySelector('option[value="mp4"]');
      if (mp4Opt) {
        mp4Opt.textContent = caps.mp4Mime ? "MP4 (Supported)" : "MP4 (Unsupported -> WebM)";
      }
    }
    function renderSupportAlert() {
      if (!supportAlert) return;
      if (!caps.supported) {
        supportAlert.className = "alert alert-danger mb-4";
        supportAlert.textContent = t("vs_rec_unavail_msg");
        if (recordBtn) recordBtn.disabled = true;
      } else {
        supportAlert.className = "alert alert-info mb-4";
        const fmts = [caps.webmMime ? "WebM" : null, caps.mp4Mime ? "MP4" : null].filter(Boolean).join(", ");
        const audioKey = caps.hasAudioCtx ? "vs_rec_audio_note" : "vs_rec_no_audio_note";
        supportAlert.textContent = t("vs_rec_ready_msg", {
          formats: fmts,
          audio: t(audioKey),
        });
      }
    }
    renderSupportAlert();

    // ---------------------------------------------------------
    // 2. Plan, Unverified Labeling, Length Validation
    // ---------------------------------------------------------
    function estimateDurationSec(tokens, speed) {
      if (!Array.isArray(tokens) || !tokens.length) return 0;
      const s = Math.max(0.5, Number(speed) || 1.0);
      const totalMs = tokens.reduce((acc, tk) => acc + (tk.hold_ms || (tk.kind === "fingerspell" ? 850 : 1150)), 0);
      return Number(((totalMs / 1000) / s + 0.5).toFixed(1));
    }

    function updateScriptPlanAndBadges(overridePlan = null) {
      const text = (scriptEditor?.value || "").trim();
      const lang = langSelect?.value || "ASL";
      const allowFs = fsCheck ? fsCheck.checked : true;
      const speed = Number(speedSelect?.value || 1.0);

      let plan = overridePlan;
      if (!plan && typeof window.SVPlanTextToSigns === "function") {
        plan = window.SVPlanTextToSigns(text, { signLanguage: lang, allowFingerspell: allowFs });
      }
      currentPlan = plan;

      const words = text ? text.split(/\s+/).filter(Boolean) : [];
      const estSec = plan ? estimateDurationSec(plan.tokens, speed) : 0;
      const tooManyWords = words.length > vCfg.max_script_words;
      const tooLongDur = estSec > vCfg.max_duration_seconds;

      if (lengthStats) {
        lengthStats.textContent = `${words.length} / ${vCfg.max_script_words} words · ~${estSec}s / ${vCfg.max_duration_seconds}s`;
      }
      if (lengthWarning) {
        if (tooManyWords || tooLongDur) {
          lengthWarning.classList.remove("d-none");
          lengthWarning.textContent = tooManyWords
            ? `Script exceeds max length (${words.length} > ${vCfg.max_script_words} words). Trim script before saving or recording.`
            : `Estimated duration (~${estSec}s) exceeds ${vCfg.max_duration_seconds}s limit. Increase speed or shorten script.`;
        } else {
          lengthWarning.classList.add("d-none");
        }
      }

      const tokens = (plan && plan.tokens) || [];
      const playableCount = tokens.filter((tk) => tk.supported && tk.sign_key).length;
      if (recordBtn) {
        recordBtn.disabled = !caps.supported || tooManyWords || tooLongDur || playableCount === 0 || isRecording;
      }

      const unverifiedKeys = Array.from(
        new Set(
          tokens
            .filter((tk) => tk.supported && tk.sign_key && tk.verification_status !== "verified")
            .map((tk) => tk.sign_key)
        )
      );
      const hasUnverified = unverifiedKeys.length > 0;
      if (unverifiedAlert) {
        if (hasUnverified) {
          unverifiedAlert.classList.remove("d-none");
          unverifiedAlert.textContent = t("vs_unverified_banner", { keys: unverifiedKeys.join(", ") });
        } else {
          unverifiedAlert.classList.add("d-none");
        }
      }
      stageUnverifiedBadge?.classList.toggle("d-none", !hasUnverified);

      if (tokenChipsEl) {
        tokenChipsEl.textContent = "";
        tokens.forEach((tk, idx) => {
          if (!tk.supported) {
            const sp = document.createElement("span");
            sp.className = "badge rounded-pill text-bg-danger px-2 py-1";
            sp.textContent = `${tk.display} · Unavailable`;
            tokenChipsEl.appendChild(sp);
          } else {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `btn btn-sm ${tk.kind === "fingerspell" ? "btn-outline-info" : "btn-outline-light"} border rounded-pill px-2 py-0`;
            const unvMark = tk.verification_status !== "verified" ? " [Unverified]" : "";
            btn.textContent = `${tk.display}${tk.repeated_from_prev ? " ↻" : ""}${unvMark}`;
            btn.addEventListener("click", () => avatarPlayer?.jumpToIndex(idx));
            tokenChipsEl.appendChild(btn);
          }
        });
      }
      if (planSummaryEl && plan && window.SVRenderPlanSummary) {
        window.SVRenderPlanSummary(planSummaryEl, plan);
      }

      if (avatarPlayer && tokens.length) {
        avatarPlayer.setSpeed(speed);
        avatarPlayer.lastPlan = plan;
      }
    }

    function previewOnStage() {
      updateScriptPlanAndBadges();
      if (!avatarPlayer || !currentPlan?.tokens?.length) return;
      avatarPlayer.setSpeed(Number(speedSelect?.value || 1.0));
      avatarPlayer.lastPlan = currentPlan;
      avatarPlayer.loadSequence(currentPlan.tokens, { loop: false });
      if (audioCheck?.checked) {
        window.SVVoiceAssistant?.speak(scriptEditor?.value || "");
      }
    }

    scriptEditor?.addEventListener("input", () => updateScriptPlanAndBadges());
    langSelect?.addEventListener("change", () => updateScriptPlanAndBadges());
    fsCheck?.addEventListener("change", () => updateScriptPlanAndBadges());
    speedSelect?.addEventListener("change", () => updateScriptPlanAndBadges());
    planScriptBtn?.addEventListener("click", previewOnStage);
    playPreviewBtn?.addEventListener("click", previewOnStage);

    // ---------------------------------------------------------
    // 3. Token Estimate, Confirmation & Generate/Cancel-Refund
    // ---------------------------------------------------------
    async function refreshWalletAndHistory() {
      if (!isAuth) return;
      try {
        const [bRes, hRes] = await Promise.all([
          fetch("/api/tokens/balance"),
          fetch("/api/video-studio/history"),
        ]);
        if (bRes.ok) {
          const bal = await bRes.json();
          if (balanceBadge) balanceBadge.textContent = `${bal.balance} tokens`;
          if (Number(bal.balance) <= 5) {
            window.SVEmitCompanionEvent?.("low_tokens", { balance: bal.balance });
          }
        }
        if (hRes.ok) {
          const hist = await hRes.json();
          if (quotaBadge) quotaBadge.textContent = `Videos today: ${hist.videos_used_today} / ${hist.daily_video_limit}`;
          lastProjects = hist.projects || [];
          renderHistory(lastProjects);
        }
      } catch {}
    }

    estimateBtn?.addEventListener("click", async () => {
      const prompt = (promptInput?.value || "").trim();
      if (!prompt) {
        window.SVToast?.("Enter a video request prompt first.", "warning");
        return;
      }
      const res = await window.SVFetch("/api/video-studio/estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          sign_language: langSelect?.value || "ASL",
          allow_fingerspell: Boolean(fsCheck?.checked),
          include_captions: Boolean(captionsCheck?.checked),
          include_audio: Boolean(audioCheck?.checked),
          preferred_format: formatSelect?.value || "webm",
          speed: Number(speedSelect?.value || 1.0),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        window.SVToast?.(data.error || "Estimate failed.", "danger");
        return;
      }
      if (estimateDetails) {
        estimateDetails.textContent =
          `Estimated cost: ${data.estimated_tokens} tokens · Your balance: ${data.balance} · Daily videos: ${data.videos_used_today}/${data.daily_video_limit} · Max length: ${data.max_script_words} words / ${data.max_duration_seconds}s.`;
      }
      if (confirmGenBtn) {
        confirmGenBtn.disabled = !data.can_afford || !data.within_daily_limit;
      }
      confirmCard?.classList.remove("d-none");
      if (!data.can_afford) window.SVToast?.("Insufficient AI tokens or daily cap reached.", "warning");
      else if (!data.within_daily_limit) window.SVToast?.("Daily video limit reached.", "warning");
    });

    cancelEstimateBtn?.addEventListener("click", () => {
      confirmCard?.classList.add("d-none");
    });

    async function abortAndRefundActiveJob() {
      if (generateAbortController) {
        try { generateAbortController.abort(); } catch {}
      }
      if (!activeReservedRequestId) return;
      const reqId = activeReservedRequestId;
      activeReservedRequestId = null;
      const res = await window.SVFetch("/api/video-studio/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_id: reqId, reason: "user_cancelled_studio" }),
      });
      if (res.ok) {
        const d = await res.json();
        window.SVToast?.(`Cancelled. Refunded tokens; balance: ${d.balance}.`, "info");
      }
      abortJobBtn?.classList.add("d-none");
      await refreshWalletAndHistory();
    }

    abortJobBtn?.addEventListener("click", abortAndRefundActiveJob);

    confirmGenBtn?.addEventListener("click", async () => {
      const prompt = (promptInput?.value || "").trim();
      if (!prompt) return;
      confirmGenBtn.disabled = true;
      abortJobBtn?.classList.remove("d-none");

      const bodyPayload = {
        prompt,
        sign_language: langSelect?.value || "ASL",
        allow_fingerspell: Boolean(fsCheck?.checked),
        include_captions: Boolean(captionsCheck?.checked),
        include_audio: Boolean(audioCheck?.checked),
        preferred_format: formatSelect?.value || "webm",
        speed: Number(speedSelect?.value || 1.0),
        confirmed: true,
      };

      try {
        const rRes = await window.SVFetch("/api/video-studio/reserve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bodyPayload),
        });
        const rData = await rRes.json();
        if (!rRes.ok) {
          window.SVToast?.(rData.error || "Could not reserve tokens.", "danger");
          return;
        }
        activeReservedRequestId = rData.request_id;
        generateAbortController = new AbortController();

        const gRes = await window.SVFetch("/api/video-studio/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: generateAbortController.signal,
          body: JSON.stringify({ ...bodyPayload, request_id: activeReservedRequestId }),
        });
        const gData = await gRes.json();
        activeReservedRequestId = null;
        if (!gRes.ok) {
          window.SVToast?.(gData.error || "Script generation failed; tokens refunded.", "danger");
          return;
        }
        confirmCard?.classList.add("d-none");
        activeProjectId = gData.project?.id || null;
        if (scriptEditor) scriptEditor.value = gData.script_text || "";
        updateScriptPlanAndBadges(gData.sign_plan);
        previewOnStage();
        window.SVToast?.(`Script generated (-${gData.usage_tokens} tokens).`, "success");
      } catch (err) {
        if (err?.name !== "AbortError") {
          window.SVToast?.("Generation interrupted; check balance/refunds.", "warning");
        }
      } finally {
        confirmGenBtn.disabled = false;
        abortJobBtn?.classList.add("d-none");
        await refreshWalletAndHistory();
      }
    });

    // ---------------------------------------------------------
    // 4. Video History Save / Delete / Load & Re-render
    // ---------------------------------------------------------
    function renderHistory(projects) {
      if (!historyListEl) return;
      historyListEl.textContent = "";
      if (!projects.length) {
        const empty = document.createElement("span");
        empty.className = "small sv-text-muted";
        empty.textContent = t("vs_history_empty") !== "vs_history_empty" ? t("vs_history_empty") : "No saved video scripts yet.";
        historyListEl.appendChild(empty);
        return;
      }

      projects.forEach((p) => {
        const row = document.createElement("div");
        row.className = "p-3 rounded-4 bg-dark bg-opacity-50 border border-info border-opacity-25 d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-2";

        const info = document.createElement("div");
        const meta = document.createElement("div");
        meta.className = "d-flex flex-wrap gap-1 mb-1";

        const lb = document.createElement("span");
        lb.className = "badge text-bg-info";
        lb.textContent = p.sign_language;
        meta.appendChild(lb);

        if (p.has_unverified_signs) {
          const ub = document.createElement("span");
          ub.className = "badge text-bg-warning text-dark";
          ub.textContent = "Unverified Signs";
          meta.appendChild(ub);
        } else {
          const vb = document.createElement("span");
          vb.className = "badge text-bg-success";
          vb.textContent = "Verified";
          meta.appendChild(vb);
        }

        const scr = document.createElement("div");
        scr.className = "fw-semibold text-white small";
        scr.textContent = p.script_text;

        const sub = document.createElement("div");
        sub.className = "small sv-text-muted";
        sub.textContent = `Prompt: ${p.prompt} · ${(p.sign_keys || []).join(", ")}`;

        info.appendChild(meta);
        info.appendChild(scr);
        info.appendChild(sub);

        const btns = document.createElement("div");
        btns.className = "d-flex gap-1 flex-shrink-0";

        const loadBtn = document.createElement("button");
        loadBtn.type = "button";
        loadBtn.className = "btn btn-sm btn-sv-outline";
        loadBtn.textContent = t("vs_btn_load_rerender") !== "vs_btn_load_rerender" ? t("vs_btn_load_rerender") : "Load & Re-render";
        loadBtn.addEventListener("click", () => {
          activeProjectId = p.id;
          if (promptInput) promptInput.value = p.prompt || "";
          if (scriptEditor) scriptEditor.value = p.script_text || "";
          if (langSelect) langSelect.value = p.sign_language || "ASL";
          if (captionsCheck) captionsCheck.checked = Boolean(p.include_captions);
          if (audioCheck) audioCheck.checked = Boolean(p.include_audio);
          if (formatSelect) formatSelect.value = p.preferred_format || "webm";
          if (speedSelect) speedSelect.value = String(p.speed || 1);
          updateScriptPlanAndBadges(p.sign_plan);
          previewOnStage();
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn btn-sm btn-outline-danger";
        delBtn.setAttribute("aria-label", "Delete saved video");
        const icon = document.createElement("i");
        icon.className = "bi bi-trash3";
        delBtn.appendChild(icon);
        delBtn.addEventListener("click", async () => {
          const r = await window.SVFetch(`/api/video-studio/history/${p.id}`, { method: "DELETE" });
          if (r.ok) {
            if (activeProjectId === p.id) activeProjectId = null;
            await refreshWalletAndHistory();
          }
        });

        btns.appendChild(loadBtn);
        btns.appendChild(delBtn);
        row.appendChild(info);
        row.appendChild(btns);
        historyListEl.appendChild(row);
      });
    }

    async function saveCurrentProjectToHistory() {
      if (!isAuth) return null;
      const scriptText = (scriptEditor?.value || "").trim();
      if (!scriptText) return null;
      const res = await window.SVFetch("/api/video-studio/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project_id: activeProjectId,
          prompt: (promptInput?.value || "").trim() || scriptText,
          script_text: scriptText,
          sign_language: langSelect?.value || "ASL",
          allow_fingerspell: Boolean(fsCheck?.checked),
          include_captions: Boolean(captionsCheck?.checked),
          include_audio: Boolean(audioCheck?.checked),
          preferred_format: formatSelect?.value || "webm",
          speed: Number(speedSelect?.value || 1.0),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        window.SVToast?.(data.error || "Could not save video history.", "warning");
        return null;
      }
      activeProjectId = data.project?.id || activeProjectId;
      await refreshWalletAndHistory();
      return data.project;
    }

    saveHistoryBtn?.addEventListener("click", async () => {
      const saved = await saveCurrentProjectToHistory();
      if (saved) window.SVToast?.("Saved script & settings to Video History.", "success");
    });

    // ---------------------------------------------------------
    // 5. MediaRecorder Composited Canvas Rendering & Download
    // ---------------------------------------------------------
    const compCanvas = document.createElement("canvas");
    compCanvas.width = 720;
    compCanvas.height = 540;
    const compCtx = compCanvas.getContext("2d");

    function paintCompositedFrame() {
      if (!compCtx) return;
      const w = compCanvas.width;
      const h = compCanvas.height;

      const grad = compCtx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, "#050b1d");
      grad.addColorStop(1, "#0e1d42");
      compCtx.fillStyle = grad;
      compCtx.fillRect(0, 0, w, h);

      const avCanvas = avatarPlayer?.getCanvasElement();
      if (avCanvas && avCanvas.width > 0 && avCanvas.height > 0) {
        const targetH = captionsCheck?.checked ? 360 : h;
        try {
          compCtx.drawImage(avCanvas, 0, 0, w, targetH);
        } catch {}
      }

      // Top overlay badge (language + unverified sign label)
      const lang = currentPlan?.sign_language || langSelect?.value || "ASL";
      const tokens = currentPlan?.tokens || [];
      const hasUnverified = tokens.some((tk) => tk.supported && tk.sign_key && tk.verification_status !== "verified");
      compCtx.fillStyle = hasUnverified ? "rgba(245, 158, 11, 0.92)" : "rgba(16, 185, 129, 0.92)";
      compCtx.fillRect(16, 14, hasUnverified ? 275 : 195, 28);
      compCtx.fillStyle = "#081023";
      compCtx.font = "bold 14px system-ui, sans-serif";
      compCtx.fillText(
        hasUnverified ? `${lang} · UNVERIFIED SIGNS` : `${lang} · VERIFIED SIGNS`,
        26,
        33
      );

      if (
        cameraIncludeCheck?.checked &&
        cameraStream &&
        cameraPreview?.readyState >= 2 &&
        cameraPreview.videoWidth > 0 &&
        cameraPreview.videoHeight > 0
      ) {
        const pipX = w - 214;
        const pipY = 176;
        const pipW = 198;
        const pipH = 164;
        const videoY = pipY + 22;
        const videoH = pipH - 22;
        const sourceRatio = cameraPreview.videoWidth / cameraPreview.videoHeight;
        const targetRatio = pipW / videoH;
        let sx = 0;
        let sy = 0;
        let sw = cameraPreview.videoWidth;
        let sh = cameraPreview.videoHeight;
        if (sourceRatio > targetRatio) {
          sw = sh * targetRatio;
          sx = (cameraPreview.videoWidth - sw) / 2;
        } else {
          sh = sw / targetRatio;
          sy = (cameraPreview.videoHeight - sh) / 2;
        }

        compCtx.fillStyle = "rgba(2, 6, 23, 0.96)";
        compCtx.fillRect(pipX, pipY, pipW, pipH);
        compCtx.save();
        compCtx.beginPath();
        compCtx.rect(pipX, videoY, pipW, videoH);
        compCtx.clip();
        compCtx.translate(pipX + pipW, videoY);
        compCtx.scale(-1, 1);
        compCtx.drawImage(cameraPreview, sx, sy, sw, sh, 0, 0, pipW, videoH);
        compCtx.restore();
        compCtx.strokeStyle = "rgba(125, 211, 252, 0.95)";
        compCtx.lineWidth = 3;
        compCtx.strokeRect(pipX, pipY, pipW, pipH);
        compCtx.fillStyle = "#ffffff";
        compCtx.font = "bold 12px system-ui, sans-serif";
        compCtx.fillText(t("vs_camera_live"), pipX + 8, pipY + 16);
      }

      // Burn-in Captions bar (kept safely above native HTML5 video scrubber overlay)
      if (captionsCheck?.checked) {
        compCtx.fillStyle = "rgba(4, 9, 22, 0.94)";
        compCtx.fillRect(0, 360, w, 180);
        compCtx.strokeStyle = "rgba(56, 189, 248, 0.5)";
        compCtx.lineWidth = 2;
        compCtx.beginPath();
        compCtx.moveTo(0, 360);
        compCtx.lineTo(w, 360);
        compCtx.stroke();

        const curTok = avatarPlayer?.getActiveToken();
        const signTitle = curTok
          ? `${curTok.display}${curTok.kind === "fingerspell" ? " (Fingerspell)" : " (Sign)"}`
          : "Preparing...";
        compCtx.fillStyle = "#7dd3fc";
        compCtx.font = "bold 20px system-ui, sans-serif";
        compCtx.fillText(signTitle, 24, 390);

        const fullScript = (scriptEditor?.value || "").trim().slice(0, 90);
        compCtx.fillStyle = "#ffffff";
        compCtx.font = "16px system-ui, sans-serif";
        compCtx.fillText(fullScript, 24, 420);
      }
    }

    function stopRecordingFlow() {
      if (recordRaf) {
        cancelAnimationFrame(recordRaf);
        recordRaf = null;
      }
      if (recordSafetyTimer) {
        clearTimeout(recordSafetyTimer);
        recordSafetyTimer = null;
      }
      if (mediaRecorder && mediaRecorder.state !== "inactive") {
        try {
          if (typeof mediaRecorder.requestData === "function") mediaRecorder.requestData();
        } catch {}
        try { mediaRecorder.stop(); } catch {}
      }
      isRecording = false;
      if (stopRecordBtn) stopRecordBtn.classList.add("d-none");
      updateScriptPlanAndBadges(currentPlan);
    }

    stopRecordBtn?.addEventListener("click", stopRecordingFlow);

    recordBtn?.addEventListener("click", async () => {
      updateScriptPlanAndBadges();
      if (!caps.supported || !avatarPlayer || !currentPlan?.tokens?.length) return;
      const playable = currentPlan.tokens.filter((tk) => tk.supported && tk.sign_key);
      if (!playable.length) {
        window.SVToast?.("No signable tokens in script.", "warning");
        return;
      }

      isRecording = true;
      recordBtn.disabled = true;
      stopRecordBtn?.classList.remove("d-none");
      if (recordStatusEl) recordStatusEl.textContent = "Rendering & recording video...";

      const speed = Number(speedSelect?.value || 1.0);
      avatarPlayer.setSpeed(speed);
      avatarPlayer.lastPlan = currentPlan;

      // Paint an initial frame before starting MediaRecorder
      paintCompositedFrame();
      const videoStream = compCanvas.captureStream(24);
      const tracks = [...videoStream.getVideoTracks()];

      let audioCtx = null;
      let audioDest = null;
      if (audioCheck?.checked && caps.hasAudioCtx) {
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          audioCtx = new AC();
          audioDest = audioCtx.createMediaStreamDestination();
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          gain.gain.value = 0.004;
          osc.frequency.value = 440;
          osc.connect(gain);
          gain.connect(audioDest);
          osc.start();
          tracks.push(...audioDest.stream.getAudioTracks());
        } catch {}
      }

      const combinedStream = new MediaStream(tracks);
      const wantMp4 = (formatSelect?.value || "webm") === "mp4";
      let chosenMime = wantMp4 && caps.mp4Mime ? caps.mp4Mime : caps.webmMime;
      if (wantMp4 && !caps.mp4Mime) {
        window.SVToast?.("MP4 recording unsupported in this browser; exporting WebM instead.", "info");
      }

      let recorder = null;
      try {
        recorder = chosenMime
          ? new window.MediaRecorder(combinedStream, { mimeType: chosenMime })
          : new window.MediaRecorder(combinedStream);
      } catch {
        // Fallback without audio track or explicit mimeType
        try {
          recorder = new window.MediaRecorder(new MediaStream(videoStream.getVideoTracks()));
          chosenMime = recorder.mimeType || "video/webm";
        } catch (err) {
          isRecording = false;
          stopRecordBtn?.classList.add("d-none");
          if (recordStatusEl) recordStatusEl.textContent = `Recording failed to initialize: ${err.message}`;
          updateScriptPlanAndBadges(currentPlan);
          return;
        }
      }

      mediaRecorder = recorder;
      const chunks = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        if (audioCtx) {
          try { await audioCtx.close(); } catch {}
        }
        tracks.forEach((tr) => {
          try { tr.stop(); } catch {}
        });
        const actualType = recorder.mimeType || chosenMime || "video/webm";
        const blob = new Blob(chunks, { type: actualType });
        if (!blob || blob.size === 0) {
          if (recordStatusEl) recordStatusEl.textContent = "Recording failed: produced an empty video blob.";
          return;
        }

        if (lastBlobUrl) URL.revokeObjectURL(lastBlobUrl);
        lastBlobUrl = URL.createObjectURL(blob);

        const ext = actualType.includes("mp4") ? "mp4" : "webm";
        const langTag = (currentPlan?.sign_language || "ASL").toLowerCase();
        const hasUnv = playable.some((tk) => tk.verification_status !== "verified");
        const fileName = `silent-voice-${langTag}${hasUnv ? "-unverified" : ""}.${ext}`;

        if (outputVideoEl) outputVideoEl.src = lastBlobUrl;
        if (downloadLink) {
          downloadLink.href = lastBlobUrl;
          downloadLink.download = fileName;
        }
        if (exportMetaBadge) {
          exportMetaBadge.textContent = `${ext.toUpperCase()} · ${(blob.size / 1024).toFixed(1)} KB`;
        }
        if (exportVerifyNote) {
          lastExportHasUnverified = hasUnv;
          exportVerifyNote.textContent = hasUnv
            ? t("vs_export_unverified_note")
            : t("vs_export_verified_note");
        }
        exportCard?.classList.remove("d-none");
        if (recordStatusEl) recordStatusEl.textContent = `Ready: ${fileName} (${blob.size} bytes)`;

        if (isAuth) {
          await saveCurrentProjectToHistory();
        }
      };

      const pumpFrames = () => {
        if (!isRecording) return;
        paintCompositedFrame();
        recordRaf = requestAnimationFrame(pumpFrames);
      };

      avatarPlayer.onFinish = () => {
        setTimeout(() => stopRecordingFlow(), 320);
      };

      recorder.start(150);
      pumpFrames();
      avatarPlayer.loadSequence(currentPlan.tokens, { loop: false });

      if (audioCheck?.checked) {
        window.SVVoiceAssistant?.speak(scriptEditor?.value || "");
      }

      const maxMs = Math.min((vCfg.max_duration_seconds + 2) * 1000, Math.max(2500, estimateDurationSec(currentPlan.tokens, speed) * 1000 + 1800));
      recordSafetyTimer = setTimeout(() => stopRecordingFlow(), maxMs);
    });

    // Support ?prompt=... arrival from assistant
    try {
      const params = new URLSearchParams(window.location.search);
      const qPrompt = (params.get("prompt") || "").trim();
      if (qPrompt && promptInput) {
        promptInput.value = qPrompt;
      }
    } catch {}

    window.SVI18n?.onChange(() => {
      renderSupportAlert();
      updateScriptPlanAndBadges(currentPlan);
      renderHistory(lastProjects);
      if (exportVerifyNote && lastExportHasUnverified !== null) {
        exportVerifyNote.textContent = lastExportHasUnverified
          ? t("vs_export_unverified_note")
          : t("vs_export_verified_note");
      }
    });

    function submitVideoFeedback(rating) {
      const keys = currentPlan?.sign_keys || [];
      window.SVSubmitFeedback?.({
        targetType: "video",
        rating,
        targetRef: String(activeProjectId || "studio-render"),
        signKey: keys[0] || "",
        signLanguage: currentPlan?.sign_language || langSelect?.value || "ASL",
        sourceText: scriptEditor?.value || promptInput?.value || "",
      });
    }
    document.getElementById("vsFeedbackUpBtn")?.addEventListener("click", () => submitVideoFeedback("up"));
    document.getElementById("vsFeedbackDownBtn")?.addEventListener("click", () => submitVideoFeedback("down"));
    document.getElementById("vsFeedbackWrongBtn")?.addEventListener("click", () => submitVideoFeedback("wrong_sign"));

    await refreshWalletAndHistory();
    updateScriptPlanAndBadges();
  });
})();
