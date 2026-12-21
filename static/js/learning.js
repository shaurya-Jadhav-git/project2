/**
 * AI Learning Mode Controller:
 * - Renders A-Z, 0-9, Daily Words, and Beginner Lessons with SVG hand guides + 3D Avatar Demo
 * - Practice with Webcam modal using MediaPipe Hands + TensorFlow.js classifier
 * - Real-time Correct / Try Again feedback + mastery & favorite persistence + EN/HI/MR i18n
 */
(function () {
  document.addEventListener("DOMContentLoaded", async () => {
    const t = (key, vars) => (window.SVI18n ? window.SVI18n.t(key, vars) : key);
    const locSign = (s) => (window.SVI18n ? window.SVI18n.getSignLocalization(s) : s);
    const locLesson = (l) => (window.SVI18n ? window.SVI18n.getLessonLocalization(l) : l);

    const payload = window.SV_SIGNS_PAYLOAD || { alphabets: [], numbers: [], words: [], lessons: [], phrases: [], isl_signs: [] };
    const allSigns = [
      ...(payload.alphabets || []),
      ...(payload.numbers || []),
      ...(payload.words || []),
      ...(payload.phrases || []),
      ...(payload.isl_signs || []),
    ];
    const signMap = new Map(allSigns.map((s) => [s.key.toUpperCase(), s]));

    let progressMap = {};
    let favoritesSet = new Set();

    async function loadUserLearningState() {
      try {
        progressMap = JSON.parse(localStorage.getItem("sv_guest_progress") || "{}");
        const favs = JSON.parse(localStorage.getItem("sv_guest_favorites") || "[]");
        favoritesSet = new Set(favs.map((f) => f.sign_key));
      } catch {}

      try {
        const [pRes, fRes] = await Promise.all([
          fetch("/api/learning/progress"),
          fetch("/api/favorites")
        ]);
        if (pRes.ok) {
          const pData = await pRes.json();
          (pData.progress || []).forEach((item) => {
            progressMap[item.sign_key] = item;
          });
        }
        if (fRes.ok) {
          const fData = await fRes.json();
          favoritesSet = new Set((fData.favorites || []).map((f) => f.sign_key));
        }
      } catch {}
    }

    function updateProgressSummary() {
      const completedCount = allSigns.filter((s) => progressMap[s.key]?.completed).length;
      const total = allSigns.length || 1;
      const pct = Math.round((completedCount / total) * 100);
      const countEl = document.getElementById("learningCompletedCount");
      const barEl = document.getElementById("learningOverallBar");
      const pctEl = document.getElementById("learningOverallPct");
      if (countEl) countEl.textContent = t("learn_signs_mastered", { done: completedCount, total });
      if (barEl) barEl.style.width = `${pct}%`;
      if (pctEl) pctEl.textContent = `${pct}%`;
    }

    function translateDifficulty(diff) {
      if ((diff || "").toLowerCase() === "intermediate") return t("learn_diff_intermediate");
      return t("learn_diff_beginner");
    }

    function renderGrid(containerId, items) {
      const container = document.getElementById(containerId);
      if (!container) return;
      container.innerHTML = items
        .map((rawSign) => {
          const sign = locSign(rawSign);
          const prog = progressMap[sign.key];
          const mastered = prog && prog.completed;
          const isFav = favoritesSet.has(sign.key);
          const masteryBadge = mastered
            ? `<span class="badge text-bg-success"><i class="bi bi-check-circle me-1"></i>${window.SVEscapeHtml(t("learn_mastered"))}</span>`
            : `<span class="badge text-bg-dark border border-secondary">${window.SVEscapeHtml(translateDifficulty(sign.difficulty))}</span>`;

          const isVerified = sign.verification_status === "verified";
          const langBadge = `<span class="badge text-bg-dark border border-info border-opacity-50">${window.SVEscapeHtml(sign.sign_language || "ASL")}</span>`;
          const verBadge = isVerified
            ? `<span class="badge text-bg-success"><i class="bi bi-patch-check-fill me-1"></i>${window.SVEscapeHtml(t("ver_verified") || "Verified")}</span>`
            : `<span class="badge text-bg-warning text-dark"><i class="bi bi-hourglass-split me-1"></i>${window.SVEscapeHtml(t("ver_unverified") || "Unverified")}</span>`;
          const camBadge = sign.camera_supported
            ? `<span class="badge bg-info bg-opacity-25 text-info border border-info border-opacity-50">${window.SVEscapeHtml(t("cam_supported_badge") || "Camera")}</span>`
            : `<span class="badge bg-secondary bg-opacity-25 text-light border border-secondary border-opacity-50">${window.SVEscapeHtml(t("cam_visual_badge") || "3D Only")}</span>`;

          return `
            <div class="col-sm-6 col-md-4 col-lg-3">
              <div class="sv-sign-card">
                <div class="d-flex justify-content-between align-items-center mb-2">
                  <div class="d-flex flex-wrap gap-1">${masteryBadge} ${langBadge}</div>
                  <button type="button" class="btn btn-sm btn-link p-0 text-warning sv-fav-btn" data-sign-key="${window.SVEscapeHtml(sign.key)}" data-category="${window.SVEscapeHtml(sign.category)}" aria-label="Toggle favorite ${window.SVEscapeHtml(sign.label)}">
                    <i class="bi ${isFav ? "bi-star-fill" : "bi-star"} fs-5"></i>
                  </button>
                </div>
                <div class="sv-sign-preview">${window.renderSignSvg(sign)}</div>
                <div class="d-flex justify-content-between align-items-center gap-1 mb-1">
                  <h2 class="h5 fw-bold text-white mb-0">${window.SVEscapeHtml(sign.label)}</h2>
                  ${verBadge}
                </div>
                <div class="mb-2">${camBadge}</div>
                <p class="sv-text-muted small flex-grow-1 mb-3">${window.SVEscapeHtml(sign.instruction)}</p>
                <div class="d-flex gap-2">
                  <button type="button" class="btn btn-sm btn-sv-primary flex-grow-1 sv-practice-btn" data-sign-key="${window.SVEscapeHtml(sign.key)}">
                    <i class="bi bi-badge-3d me-1"></i>${window.SVEscapeHtml(t("learn_btn_practice"))}
                  </button>
                  <button type="button" class="btn btn-sm btn-sv-outline sv-hear-btn" data-speak="${window.SVEscapeHtml(sign.label)}" title="Hear pronunciation">
                    <i class="bi bi-volume-up"></i>
                  </button>
                </div>
              </div>
            </div>
          `;
        })
        .join("");
    }

    function renderLessons() {
      const container = document.getElementById("lessonsGrid");
      if (!container) return;
      container.innerHTML = (payload.lessons || [])
        .map((rawLesson) => {
          const lesson = locLesson(rawLesson);
          const done = lesson.signs.filter((k) => progressMap[k]?.completed).length;
          const pct = Math.round((done / Math.max(1, lesson.signs.length)) * 100);
          const chips = lesson.signs
            .map((k) => {
              const s = signMap.get(k);
              const sLoc = s ? locSign(s) : null;
              const ok = progressMap[k]?.completed;
              return `<button type="button" class="btn btn-sm ${ok ? "btn-success" : "btn-outline-info"} rounded-pill sv-practice-btn" data-sign-key="${window.SVEscapeHtml(k)}">
                ${ok ? '<i class="bi bi-check2 me-1"></i>' : ""}${window.SVEscapeHtml(sLoc ? sLoc.label : k)}
              </button>`;
            })
            .join(" ");

          return `
            <div class="col-md-6" data-lesson-id="${window.SVEscapeHtml(lesson.id)}">
              <div class="sv-card p-4 h-100 d-flex flex-column">
                <div class="d-flex justify-content-between align-items-center mb-2">
                  <span class="sv-pill">${window.SVEscapeHtml(lesson.level)}</span>
                  <span class="small fw-bold text-info">${done}/${lesson.signs.length} ${window.SVEscapeHtml(t("learn_done_suffix"))}</span>
                </div>
                <h2 class="h4 fw-bold text-white mb-2">${window.SVEscapeHtml(lesson.title)}</h2>
                <p class="sv-text-muted small mb-3">${window.SVEscapeHtml(lesson.description)}</p>
                <div class="progress bg-dark mb-3" style="height: 8px;">
                  <div class="progress-bar bg-info" style="width: ${pct}%"></div>
                </div>
                <div class="d-flex flex-wrap gap-2 mt-auto">${chips}</div>
              </div>
            </div>
          `;
        })
        .join("");
    }

    function renderAllLearningViews() {
      renderLessons();
      renderGrid("alphabetsGrid", payload.alphabets || []);
      renderGrid("numbersGrid", payload.numbers || []);
      renderGrid("wordsGrid", payload.words || []);
      updateProgressSummary();
      window.dispatchEvent(new CustomEvent("sv:learning-rendered"));
    }

    await loadUserLearningState();
    renderAllLearningViews();

    const firstUnfinished = (payload.lessons || []).find((ls) => {
      const done = (ls.signs || []).filter((k) => progressMap[k]?.completed).length;
      return done > 0 && done < (ls.signs || []).length;
    });
    if (firstUnfinished) {
      window.SVEmitCompanionEvent?.("unfinished_lesson", {
        lesson_id: firstUnfinished.id,
        lesson_title: firstUnfinished.title,
      });
    }

    window.SVI18n && window.SVI18n.onChange(() => {
      renderAllLearningViews();
    });

    // Event delegation for favorite, hear, and practice buttons
    document.body.addEventListener("click", async (e) => {
      const favBtn = e.target.closest(".sv-fav-btn");
      if (favBtn) {
        const key = favBtn.dataset.signKey;
        const cat = favBtn.dataset.category;
        const res = await window.SVStorage.toggleFavorite(key, cat);
        if (res.favorited) favoritesSet.add(key);
        else favoritesSet.delete(key);
        renderAllLearningViews();
        window.SVToast(res.favorited ? t("msg_fav_added", { key }) : t("msg_fav_removed", { key }), "info");
        return;
      }

      const hearBtn = e.target.closest(".sv-hear-btn");
      if (hearBtn) {
        window.SVVoiceAssistant.speak(hearBtn.dataset.speak);
        return;
      }

      const practiceBtn = e.target.closest(".sv-practice-btn");
      if (practiceBtn) {
        const key = practiceBtn.dataset.signKey;
        openPracticeModal(signMap.get(key.toUpperCase()));
      }
    });

    // ---------------------------------------------------------
    // PRACTICE MODAL (3D AVATAR + WEBCAM + MEDIAPIPE + FEEDBACK)
    // ---------------------------------------------------------
    const modalEl = document.getElementById("practiceSignModal");
    const bsModal = modalEl && window.bootstrap ? new window.bootstrap.Modal(modalEl) : null;
    const pTitle = document.getElementById("practiceModalTitle");
    const pInstruction = document.getElementById("practiceInstruction");
    const pSvgBox = document.getElementById("practiceSvgPreview");
    const pFeedback = document.getElementById("practiceFeedbackBox");
    const pMatchBar = document.getElementById("practiceMatchBar");
    const pVideo = document.getElementById("practiceVideo");
    const pCanvas = document.getElementById("practiceCanvas");
    const pStartBtn = document.getElementById("practiceStartCamBtn");
    const pMarkDoneBtn = document.getElementById("practiceMarkDoneBtn");
    const pAvatarStage = document.getElementById("practiceAvatar3dStage");
    const pAvatarReplayBtn = document.getElementById("practiceAvatarReplayBtn");
    const pAvatarSlowBtn = document.getElementById("practiceAvatarSlowBtn");

    let activeSign = null;
    let practiceAvatar = null;
    let pStream = null;
    let pHands = null;
    let pRunning = false;
    let pProcessing = false;
    let pRaf = null;
    let matchHoldCount = 0;
    let alreadyScoredSuccess = false;
    let pEmptyHandFrames = 0;
    let pFailedMatchFrames = 0;
    let pFrameTicks = 0;

    function ensurePracticeAvatar() {
      if (!pAvatarStage || !window.SignAvatarPlayer) return null;
      if (!practiceAvatar) {
        practiceAvatar = new window.SignAvatarPlayer(pAvatarStage, allSigns, { loopDemo: true });
      }
      return practiceAvatar;
    }

    document.querySelectorAll("[data-learn-angle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-learn-angle]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        practiceAvatar && practiceAvatar.setViewAngle(btn.dataset.learnAngle);
      });
    });

    pAvatarReplayBtn?.addEventListener("click", () => {
      practiceAvatar && practiceAvatar.replay();
    });

    pAvatarSlowBtn?.addEventListener("click", () => {
      if (!practiceAvatar) return;
      const active = practiceAvatar.toggleSlowMotion();
      pAvatarSlowBtn.classList.toggle("active", active);
    });

    function openPracticeModal(rawSign) {
      if (!rawSign || !bsModal) return;
      const sign = locSign(rawSign);
      activeSign = sign;
      alreadyScoredSuccess = false;
      matchHoldCount = 0;

      pTitle.textContent = `${t("learn_btn_practice")}: "${sign.label}"`;
      pInstruction.textContent = sign.instruction;
      const metaRow = document.getElementById("practiceMetaRow");
      if (metaRow) {
        const verified = sign.verification_status === "verified";
        metaRow.innerHTML = `
          <span class="badge text-bg-info">${window.SVEscapeHtml(sign.sign_language || "ASL")}</span>
          <span class="badge ${verified ? "text-bg-success" : "text-bg-warning text-dark"}">
            ${window.SVEscapeHtml(verified ? (t("ver_verified") || "Verified") : (t("ver_unverified") || "Unverified (awaiting human review)"))}
          </span>
          <span class="small sv-text-muted">${window.SVEscapeHtml(sign.reference_source || "")}</span>
        `;
      }
      pSvgBox.innerHTML = window.renderSignSvg(sign);
      pMatchBar.style.width = "0%";

      if (sign.camera_supported) {
        pFeedback.className = "alert alert-info mb-3";
        pFeedback.textContent = t("learn_modal_prompt");
        pStartBtn.disabled = false;
      } else {
        pFeedback.className = "alert alert-secondary mb-3";
        pFeedback.textContent = sign.camera_notes
          ? `${t("learn_modal_motion_note")} (${sign.camera_notes})`
          : t("learn_modal_motion_note");
        pStartBtn.disabled = true;
      }

      modalEl.inert = false;
      bsModal.show();
    }

    if (modalEl) {
      modalEl.addEventListener("shown.bs.modal", () => {
        modalEl.inert = false;
        const av = ensurePracticeAvatar();
        if (av && activeSign) {
          av.demonstrateSign(activeSign.key, { loop: true });
        }
      });
      modalEl.addEventListener("hidden.bs.modal", () => {
        modalEl.inert = true;
        stopPracticeCamera();
        if (practiceAvatar) practiceAvatar.pause();
      });
    }

    async function startPracticeCamera() {
      if (!activeSign || pRunning) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        pFeedback.className = "alert alert-danger mb-3";
        pFeedback.textContent = t("msg_cam_unavail");
        window.SVEmitCompanionEvent?.("camera_blocked", { source: "learning" });
        return;
      }
      try {
        pFeedback.className = "alert alert-info mb-3";
        pFeedback.textContent = t("msg_cam_loading");
        pStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
        pVideo.srcObject = pStream;
        await pVideo.play();

        if (!pHands) {
          if (typeof window.Hands === "undefined") {
            throw new Error("MediaPipe Hands failed to load.");
          }
          pHands = new window.Hands({
            locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`
          });
          pHands.setOptions({ maxNumHands: 1, modelComplexity: 1, minDetectionConfidence: 0.65, minTrackingConfidence: 0.6 });
          pHands.onResults(onPracticeResults);
        }

        pRunning = true;
        pStartBtn.disabled = true;
        pFeedback.textContent = t("msg_cam_show_sign", { label: activeSign.label });
        practiceLoop();
      } catch (err) {
        pFeedback.className = "alert alert-danger mb-3";
        pFeedback.textContent = err.message || "Could not access camera.";
        window.SVEmitCompanionEvent?.("camera_blocked", { source: "learning", reason: err.name || "error" });
      }
    }

    async function practiceLoop() {
      if (!pRunning) return;
      if (pVideo.readyState >= 2 && pHands && !pProcessing) {
        pProcessing = true;
        try {
          await pHands.send({ image: pVideo });
        } catch {} finally {
          pProcessing = false;
        }
      }
      pRaf = requestAnimationFrame(practiceLoop);
    }

    async function onPracticeResults(results) {
      if (!pCanvas || !pVideo || !activeSign) return;
      const ctx = pCanvas.getContext("2d");
      if (pVideo.videoWidth && pCanvas.width !== pVideo.videoWidth) {
        pCanvas.width = pVideo.videoWidth;
        pCanvas.height = pVideo.videoHeight;
      }
      ctx.clearRect(0, 0, pCanvas.width, pCanvas.height);

      const list = results.multiHandLandmarks || [];
      pFrameTicks += 1;
      if (pFrameTicks % 24 === 0 && window.SVCheckVideoLighting?.(pVideo)) {
        window.SVEmitCompanionEvent?.("poor_lighting", { source: "learning" });
      }
      if (!list.length) {
        pEmptyHandFrames += 1;
        if (pEmptyHandFrames === 25) {
          window.SVEmitCompanionEvent?.("no_hand_detected", { source: "learning" });
        }
        pMatchBar.style.width = "0%";
        pFeedback.className = "alert alert-secondary mb-3";
        pFeedback.textContent = t("learn_modal_no_hand");
        return;
      }
      pEmptyHandFrames = 0;

      const handedness = results.multiHandedness?.[0]?.label || "Right";
      window.SVDrawHandLandmarks(ctx, list[0], pCanvas.width, pCanvas.height);
      const res = window.SVSignClassifier.scoreSpecificSign(list[0], activeSign.key, handedness);
      const pct = Math.round((res.confidence || 0) * 100);
      pMatchBar.style.width = `${pct}%`;

      if (res.matched) {
        pFailedMatchFrames = 0;
        matchHoldCount += 1;
        if (matchHoldCount === 5) {
          window.dispatchEvent(
            new CustomEvent("sv:camera-sign-detected", {
              detail: { key: activeSign.key, label: activeSign.label, confidence: res.confidence || 0.85 },
            })
          );
        }
        if (matchHoldCount >= 5) {
          pFeedback.className = "alert alert-success fw-bold mb-3";
          pFeedback.innerHTML = `<i class="bi bi-check-circle-fill me-2"></i>${window.SVEscapeHtml(t("learn_modal_correct", { label: activeSign.label, pct }))}`;
          if (!alreadyScoredSuccess) {
            alreadyScoredSuccess = true;
            await window.SVStorage.recordLearning(activeSign.key, activeSign.category, true);
            await loadUserLearningState();
            renderAllLearningViews();
            window.SVVoiceAssistant.speak(`Correct! ${activeSign.label}`);
          }
        }
      } else {
        matchHoldCount = 0;
        pFailedMatchFrames += 1;
        if (pFailedMatchFrames === 12) {
          window.SVEmitCompanionEvent?.("repeated_failed_signs", { source: "learning", sign_key: activeSign.key });
        }
        pFeedback.className = "alert alert-warning mb-3";
        pFeedback.innerHTML = `<i class="bi bi-arrow-repeat me-2"></i>${window.SVEscapeHtml(t("learn_modal_try_again", { label: activeSign.label, pct }))}`;
      }
    }

    function stopPracticeCamera() {
      pRunning = false;
      if (pRaf) cancelAnimationFrame(pRaf);
      if (pStream) {
        pStream.getTracks().forEach((tr) => tr.stop());
        pStream = null;
      }
      if (pVideo) pVideo.srcObject = null;
      if (pCanvas) pCanvas.getContext("2d").clearRect(0, 0, pCanvas.width, pCanvas.height);
      if (pStartBtn) pStartBtn.disabled = false;
    }

    if (pStartBtn) pStartBtn.addEventListener("click", startPracticeCamera);
    if (pMarkDoneBtn) {
      pMarkDoneBtn.addEventListener("click", async () => {
        if (!activeSign) return;
        await window.SVStorage.recordLearning(activeSign.key, activeSign.category, true);
        await loadUserLearningState();
        renderAllLearningViews();
        pFeedback.className = "alert alert-success fw-bold mb-3";
        pFeedback.innerHTML = `<i class="bi bi-check-circle-fill me-2"></i>${window.SVEscapeHtml(t("learn_modal_marked", { label: activeSign.label }))}`;
        window.SVToast(t("msg_prog_saved", { label: activeSign.label }), "success");
      });
    }

    window.SVOpenLesson = function (lessonId) {
      const tabBtn = document.getElementById("tab-lessons");
      if (tabBtn && window.bootstrap?.Tab) {
        new window.bootstrap.Tab(tabBtn).show();
      }
      const card = document.querySelector(`[data-lesson-id="${CSS.escape(String(lessonId))}"]`);
      if (card) {
        card.scrollIntoView({ behavior: "smooth", block: "center" });
        const inner = card.querySelector(".sv-card");
        if (inner) {
          inner.classList.add("border-info");
          setTimeout(() => inner.classList.remove("border-info"), 2400);
        }
        const firstPractice = card.querySelector(".sv-practice-btn");
        if (firstPractice) firstPractice.focus({ preventScroll: true });
      }
    };

    window.SVOpenSignPractice = function (signKey) {
      const s = signMap.get(String(signKey || "").toUpperCase());
      if (s) openPracticeModal(s);
    };

    window.addEventListener("sv:trigger-slowmo", () => {
      if (practiceAvatar) {
        if (!practiceAvatar.slowMotion) practiceAvatar.toggleSlowMotion();
        pAvatarSlowBtn?.classList.toggle("active", practiceAvatar.slowMotion);
        practiceAvatar.replay();
      }
    });

    try {
      const params = new URLSearchParams(window.location.search);
      const qLesson = (params.get("lesson") || "").trim();
      const qSign = (params.get("sign") || "").trim();
      if (qLesson) window.SVOpenLesson(qLesson);
      if (qSign) window.SVOpenSignPractice(qSign);
    } catch {}
  });
})();
