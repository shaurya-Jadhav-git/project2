/**
 * Live Two-Way Translator Controller:
 * 1) Sign Language -> Text -> Speech (Webcam + MediaPipe Hands + TensorFlow.js + Web Speech TTS)
 * 2) Speech -> Text -> Sign Language (Web Speech Recognition + Rotatable 3D Human Avatar)
 */
(function () {
  document.addEventListener("DOMContentLoaded", () => {
    const t = (key, vars) => (window.SVI18n ? window.SVI18n.t(key, vars) : key);
    const payload = window.SV_SIGNS_PAYLOAD || { alphabets: [], numbers: [], words: [], phrases: [], isl_signs: [] };
    const allSigns = [
      ...(payload.alphabets || []),
      ...(payload.numbers || []),
      ...(payload.words || []),
      ...(payload.phrases || []),
      ...(payload.isl_signs || []),
    ];

    // ---------------------------------------------------------
    // 1. SIGN LANGUAGE TO SPEECH
    // ---------------------------------------------------------
    const videoEl = document.getElementById("signVideo");
    const canvasEl = document.getElementById("signOverlayCanvas");
    const startCamBtn = document.getElementById("startCameraBtn");
    const stopCameraBtn = document.getElementById("stopCameraBtn");
    const clearTextBtn = document.getElementById("clearSignTextBtn");
    const speakTextBtn = document.getElementById("speakSignTextBtn");
    const repeatSpeechBtn = document.getElementById("repeatSpeechBtn");
    const stopSpeechBtn = document.getElementById("stopSpeechBtn");
    const saveHistoryBtn = document.getElementById("saveSignHistoryBtn");
    const copyTextBtn = document.getElementById("copySignTextBtn");
    const autoSpeakCheck = document.getElementById("autoSpeakSign");
    const vocabModeSelect = document.getElementById("vocabModeSelect");

    const camOverlay = document.getElementById("cameraStatusOverlay");
    const camOverlayMsg = document.getElementById("cameraOverlayMsg");
    const camLoading = document.getElementById("cameraLoadingSpinner");
    const liveSignLabel = document.getElementById("liveDetectedSign");
    const liveConfidenceBar = document.getElementById("liveConfidenceBar");
    const liveConfidenceText = document.getElementById("liveConfidenceText");
    const recognizedSentenceEl = document.getElementById("recognizedSentence");

    // Custom Sign Trainer elements
    const captureCustomBtn = document.getElementById("captureCustomSignBtn");
    const customSignNameInput = document.getElementById("customSignName");

    let stream = null;
    let handsInstance = null;
    let rafHandle = null;
    let isCameraRunning = false;
    let isProcessingFrame = false;
    let lastFeatures = null;

    let candidateKey = null;
    let candidateFrames = 0;
    let lastCommittedKey = null;
    let lastCommittedAt = 0;
    let sentenceWords = [];
    let emptyHandFrames = 0;
    let failedRecognizeFrames = 0;
    let frameTickCount = 0;
    let hasUnsavedTranslation = false;
    let unsavedTimer = null;

    async function restoreCustomSigns() {
      try {
        const res = await window.SVFetch("/api/custom-signs");
        if (res.ok) {
          const data = await res.json();
          window.SVSignClassifier?.loadCustomSigns(data.custom_signs || []);
          localStorage.setItem("sv_custom_signs", JSON.stringify(data.custom_signs || []));
          return;
        }
      } catch {}
      try {
        window.SVSignClassifier?.loadCustomSigns(
          JSON.parse(localStorage.getItem("sv_custom_signs") || "[]")
        );
      } catch {}
    }
    restoreCustomSigns();

    function markUnsavedTranslation() {
      hasUnsavedTranslation = true;
      if (unsavedTimer) clearTimeout(unsavedTimer);
      unsavedTimer = setTimeout(() => {
        if (hasUnsavedTranslation && sentenceWords.length > 0) {
          window.SVEmitCompanionEvent?.("unsaved_translation", { count: sentenceWords.length });
        }
      }, 12000);
    }

    function clearUnsavedTranslation() {
      hasUnsavedTranslation = false;
      if (unsavedTimer) {
        clearTimeout(unsavedTimer);
        unsavedTimer = null;
      }
    }

    function setOverlay(visible, message = "", loading = false) {
      if (!camOverlay) return;
      camOverlay.classList.toggle("d-none", !visible);
      if (camOverlayMsg && message) camOverlayMsg.textContent = message;
      if (camLoading) camLoading.classList.toggle("d-none", !loading);
    }

    function updateSentenceDisplay() {
      if (!recognizedSentenceEl) return;
      if (!sentenceWords.length) {
        recognizedSentenceEl.innerHTML = `<span class="sv-text-muted">${window.SVEscapeHtml(t("trans_sentence_placeholder"))}</span>`;
      } else {
        recognizedSentenceEl.textContent = sentenceWords.join(" ");
      }
    }

    async function ensureMediaPipeHands() {
      if (handsInstance) return handsInstance;
      if (typeof window.Hands === "undefined") {
        throw new Error("MediaPipe Hands library failed to load. Please check your internet connection.");
      }
      handsInstance = new window.Hands({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`
      });
      handsInstance.setOptions({
        maxNumHands: 1,
        modelComplexity: 1,
        minDetectionConfidence: 0.65,
        minTrackingConfidence: 0.6
      });
      handsInstance.onResults(onHandResults);
      return handsInstance;
    }

    function onHandResults(results) {
      if (!canvasEl || !videoEl) return;
      const ctx = canvasEl.getContext("2d");
      if (videoEl.videoWidth && canvasEl.width !== videoEl.videoWidth) {
        canvasEl.width = videoEl.videoWidth;
        canvasEl.height = videoEl.videoHeight;
      }
      ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);

      const landmarksList = results.multiHandLandmarks || [];
      frameTickCount += 1;
      if (frameTickCount % 24 === 0 && window.SVCheckVideoLighting?.(videoEl)) {
        window.SVEmitCompanionEvent?.("poor_lighting", { source: "translator" });
      }

      if (!landmarksList.length) {
        lastFeatures = null;
        candidateKey = null;
        candidateFrames = 0;
        emptyHandFrames += 1;
        if (emptyHandFrames === 25) {
          window.SVEmitCompanionEvent?.("no_hand_detected", { source: "translator" });
        }
        if (liveSignLabel) {
          liveSignLabel.textContent = t("trans_no_hand");
          liveSignLabel.className = "badge text-bg-secondary fs-6 px-3 py-2";
        }
        if (liveConfidenceBar) liveConfidenceBar.style.width = "0%";
        if (liveConfidenceText) liveConfidenceText.textContent = "0%";
        return;
      }
      emptyHandFrames = 0;

      const landmarks = landmarksList[0];
      const handedness = results.multiHandedness?.[0]?.label || "Right";
      window.SVDrawHandLandmarks(ctx, landmarks, canvasEl.width, canvasEl.height);

      const mode = vocabModeSelect ? vocabModeSelect.value : "all";
      const result = window.SVSignClassifier.classify(landmarks, mode, null, handedness);
      lastFeatures = result.features;

      const pct = Math.round((result.confidence || 0) * 100);
      if (liveConfidenceBar) liveConfidenceBar.style.width = `${pct}%`;
      if (liveConfidenceText) liveConfidenceText.textContent = `${pct}%`;

      if (!result.recognized) {
        candidateKey = null;
        candidateFrames = 0;
        failedRecognizeFrames += 1;
        if (failedRecognizeFrames === 18) {
          window.SVEmitCompanionEvent?.("repeated_failed_signs", { source: "translator" });
        }
        if (liveSignLabel) {
          liveSignLabel.textContent = t("trans_not_recognized");
          liveSignLabel.className = "badge text-bg-warning fs-6 px-3 py-2";
        }
        return;
      }
      failedRecognizeFrames = 0;

      if (liveSignLabel) {
        liveSignLabel.textContent = `${result.label}`;
        liveSignLabel.className = "badge text-bg-info fs-6 px-3 py-2";
      }

      if (candidateKey === result.key) {
        candidateFrames += 1;
      } else {
        candidateKey = result.key;
        candidateFrames = 1;
      }

      const now = Date.now();
      if (candidateFrames >= 8 && (result.key !== lastCommittedKey || now - lastCommittedAt > 2400)) {
        lastCommittedKey = result.key;
        lastCommittedAt = now;
        candidateFrames = 0;

        sentenceWords.push(result.label);
        updateSentenceDisplay();
        markUnsavedTranslation();
        window.dispatchEvent(
          new CustomEvent("sv:camera-sign-detected", {
            detail: { key: result.key, label: result.label, confidence: result.confidence || 0.85 },
          })
        );

        if (autoSpeakCheck && autoSpeakCheck.checked) {
          window.SVVoiceAssistant.speak(result.label);
        }
      }
    }

    async function processFrameLoop() {
      if (!isCameraRunning) return;
      if (videoEl && videoEl.readyState >= 2 && handsInstance && !isProcessingFrame) {
        isProcessingFrame = true;
        try {
          await handsInstance.send({ image: videoEl });
        } catch (err) {
          // Keep loop resilient across transient frame errors
        } finally {
          isProcessingFrame = false;
        }
      }
      rafHandle = requestAnimationFrame(processFrameLoop);
    }

    async function startCamera() {
      if (isCameraRunning) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setOverlay(true, t("msg_cam_api_unavail"), false);
        window.SVToast(t("msg_cam_unavail"), "danger");
        window.SVEmitCompanionEvent?.("camera_blocked", { reason: "api_unavailable" });
        return;
      }

      try {
        setOverlay(true, t("msg_cam_initializing"), true);
        startCamBtn.disabled = true;

        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false
        });
        videoEl.srcObject = stream;
        await videoEl.play();

        await ensureMediaPipeHands();
        isCameraRunning = true;
        setOverlay(false);
        stopCameraBtn.disabled = false;
        if (captureCustomBtn) captureCustomBtn.disabled = false;
        window.SVToast(t("msg_cam_active"), "success");
        processFrameLoop();
      } catch (err) {
        startCamBtn.disabled = false;
        stopCameraBtn.disabled = true;
        const msg =
          err.name === "NotAllowedError"
            ? t("msg_cam_denied")
            : err.name === "NotFoundError"
            ? t("msg_cam_not_found")
            : err.message || t("msg_cam_unavail");
        setOverlay(true, msg, false);
        window.SVToast(msg, "danger");
        window.SVEmitCompanionEvent?.("camera_blocked", { reason: err.name || "error" });
      }
    }

    function stopCamera() {
      isCameraRunning = false;
      if (rafHandle) cancelAnimationFrame(rafHandle);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        stream = null;
      }
      if (videoEl) videoEl.srcObject = null;
      if (canvasEl) {
        const ctx = canvasEl.getContext("2d");
        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
      }
      if (startCamBtn) startCamBtn.disabled = false;
      if (stopCameraBtn) stopCameraBtn.disabled = true;
      if (captureCustomBtn) captureCustomBtn.disabled = true;
      if (liveSignLabel) {
        liveSignLabel.textContent = t("trans_cam_idle");
        liveSignLabel.className = "badge text-bg-secondary fs-6 px-3 py-2";
      }
      setOverlay(true, t("trans_cam_prompt"), false);
    }

    if (startCamBtn) startCamBtn.addEventListener("click", startCamera);
    if (stopCameraBtn) stopCameraBtn.addEventListener("click", stopCamera);

    if (clearTextBtn) {
      clearTextBtn.addEventListener("click", () => {
        sentenceWords = [];
        lastCommittedKey = null;
        clearUnsavedTranslation();
        updateSentenceDisplay();
        window.SVVoiceAssistant.stop();
      });
    }

    if (speakTextBtn) {
      speakTextBtn.addEventListener("click", () => {
        const txt = sentenceWords.join(" ").trim();
        if (!txt) {
          window.SVToast(t("msg_sign_first"), "warning");
          return;
        }
        window.SVVoiceAssistant.speak(txt);
      });
    }

    if (repeatSpeechBtn) {
      repeatSpeechBtn.addEventListener("click", () => window.SVVoiceAssistant.repeat());
    }

    if (stopSpeechBtn) {
      stopSpeechBtn.addEventListener("click", () => window.SVVoiceAssistant.stop());
    }

    if (copyTextBtn) {
      copyTextBtn.addEventListener("click", async () => {
        const txt = sentenceWords.join(" ").trim();
        if (!txt) return;
        try {
          await navigator.clipboard.writeText(txt);
          window.SVToast(t("msg_copied"), "success");
        } catch {
          window.SVToast(t("msg_copy_failed"), "warning");
        }
      });
    }

    if (saveHistoryBtn) {
      saveHistoryBtn.addEventListener("click", async () => {
        const txt = sentenceWords.join(" ").trim();
        if (!txt) {
          window.SVToast(t("msg_nothing_save"), "warning");
          return;
        }
        await window.SVStorage.logHistory("sign_to_speech", "Sign Gestures", txt, 0.92);
        clearUnsavedTranslation();
        window.SVToast(t("msg_saved_history"), "success");
      });
    }

    if (captureCustomBtn) {
      captureCustomBtn.addEventListener("click", async () => {
        const name = (customSignNameInput?.value || "").trim();
        if (!name) {
          window.SVToast(t("msg_enter_sign_label"), "warning");
          return;
        }
        if (!lastFeatures) {
          window.SVToast(t("msg_show_hand_first"), "warning");
          return;
        }
        const key = name.toUpperCase();
        window.SVSignClassifier.registerCustomSign(key, name, "all", [...lastFeatures]);
        try {
          const res = await window.SVFetch("/api/custom-signs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sign_key: key,
              label: name,
              feature_vector: [...lastFeatures],
            }),
          });
          if (!res.ok) {
            throw new Error("Server rejected custom sign");
          }
        } catch {
          const items = JSON.parse(localStorage.getItem("sv_custom_signs") || "[]");
          const next = items.filter((item) => item.sign_key !== key);
          next.push({ sign_key: key, label: name, feature_vector: [...lastFeatures] });
          localStorage.setItem("sv_custom_signs", JSON.stringify(next));
        }
        customSignNameInput.value = "";
        window.SVToast(t("msg_custom_added", { name }), "success");
      });
    }

    // ---------------------------------------------------------
    // 2. SPEECH TO 3D SIGN LANGUAGE
    // ---------------------------------------------------------
    const avatarStage = document.getElementById("transAvatarStage") || document.getElementById("signAvatarCanvas");
    const micBtn = document.getElementById("startMicBtn");
    const micStatusBadge = document.getElementById("micStatusBadge");
    const speechTextInput = document.getElementById("speechTextInput");
    const translateToSignBtn = document.getElementById("translateTextToSignBtn");
    const signTokenChipsEl = document.getElementById("signTokenChips");
    const signPlanSummaryEl = document.getElementById("signPlanSummary");
    const signLanguageSelect = document.getElementById("signLanguageSelect");
    const allowFingerspellCheck = document.getElementById("allowFingerspell");
    const playAvatarBtn = document.getElementById("playAvatarBtn");
    const pauseAvatarBtn = document.getElementById("pauseAvatarBtn");
    const replayAvatarBtn = document.getElementById("replayAvatarBtn");
    const slowMoAvatarBtn = document.getElementById("slowMoAvatarBtn");
    const avatarSpeedSelect = document.getElementById("avatarSpeedSelect");

    let avatarPlayer = null;
    if (avatarStage && window.SignAvatarPlayer) {
      avatarPlayer = new window.SignAvatarPlayer(avatarStage, allSigns);
      avatarPlayer.onTokenChange = (idx) => {
        document.querySelectorAll("[data-sign-token-idx]").forEach((el) => {
          const isCurrent = Number(el.dataset.signTokenIdx) === idx;
          el.classList.toggle("border-info", isCurrent);
          el.classList.toggle("bg-primary", isCurrent);
        });
      };
    }

    // 3D Camera Angles, Zoom & Auto-Orbit
    document.querySelectorAll("[data-trans-angle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-trans-angle]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        avatarPlayer && avatarPlayer.setViewAngle(btn.dataset.transAngle);
      });
    });

    document.getElementById("transZoomInBtn")?.addEventListener("click", () => avatarPlayer && avatarPlayer.zoom(-0.25));
    document.getElementById("transZoomOutBtn")?.addEventListener("click", () => avatarPlayer && avatarPlayer.zoom(0.25));

    const autoOrbitBtn = document.getElementById("transAutoRotateBtn");
    autoOrbitBtn?.addEventListener("click", () => {
      if (!avatarPlayer) return;
      const next = !avatarPlayer.autoRotate;
      avatarPlayer.setAutoRotate(next);
      autoOrbitBtn.classList.toggle("active", next);
    });

    function renderTokenChips(tokens, plan = null) {
      if (!signTokenChipsEl) return;
      if (!tokens.length) {
        signTokenChipsEl.innerHTML = `<span class="sv-text-muted small">${window.SVEscapeHtml(t("trans_timeline_empty"))}</span>`;
        if (signPlanSummaryEl && plan && window.SVRenderPlanSummary) {
          window.SVRenderPlanSummary(signPlanSummaryEl, plan);
        }
        return;
      }
      signTokenChipsEl.innerHTML = tokens
        .map((tok, idx) => {
          if (!tok.supported) {
            return `<span class="badge rounded-pill text-bg-danger px-3 py-2" data-sign-token-idx="${idx}" title="${window.SVEscapeHtml(tok.reason || "")}">
              ${window.SVEscapeHtml(tok.display)} · ${window.SVEscapeHtml(t("trans_unavail_badge"))}
            </span>`;
          }
          const isFs = tok.kind === "fingerspell" || tok.type === "char";
          const repeatMark = tok.repeated_from_prev ? " ↻" : "";
          const badgeTag = isFs ? ` (${window.SVEscapeHtml(t("plan_fs_short")) || "FS"})` : "";
          return `<button type="button" class="btn btn-sm ${isFs ? "btn-outline-info" : "btn-outline-light"} border rounded-pill px-3" data-sign-token-idx="${idx}">
            ${window.SVEscapeHtml(tok.display)}${badgeTag}${repeatMark}
          </button>`;
        })
        .join(" ");

      signTokenChipsEl.querySelectorAll("button[data-sign-token-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (!avatarPlayer) return;
          avatarPlayer.jumpToIndex(Number(btn.dataset.signTokenIdx));
        });
      });

      if (signPlanSummaryEl && plan && window.SVRenderPlanSummary) {
        window.SVRenderPlanSummary(signPlanSummaryEl, plan);
      }
    }

    async function runSpeechToSign(text) {
      const clean = (text || "").trim();
      if (!clean) {
        window.SVToast(t("msg_enter_phrase"), "warning");
        return;
      }
      if (!avatarPlayer) return;
      const allowFs = allowFingerspellCheck ? allowFingerspellCheck.checked : true;
      const signLang = signLanguageSelect ? signLanguageSelect.value : "ASL";
      const tokens = avatarPlayer.buildSequenceFromText(clean, allowFs, signLang);
      const plan = avatarPlayer.lastPlan;
      renderTokenChips(tokens, plan);
      avatarPlayer.loadSequence(tokens);

      if (plan?.language_conflict) {
        window.SVToast(t("plan_no_mix_warn") || `Using ${signLang} only (languages cannot be mixed).`, "warning");
      }
      const hasUnsupported = tokens.some((tok) => !tok.supported);
      if (hasUnsupported) {
        window.SVToast(t("msg_some_unavail"), "warning");
      }
      await window.SVStorage.logHistory(
        "speech_to_sign",
        clean,
        tokens.map((tok) => (tok.supported ? `${tok.display}[${tok.sign_language || signLang}]` : "[Unavailable]")).join(" "),
        1.0
      );
    }

    window.addEventListener("sv:trigger-slowmo", () => {
      if (!avatarPlayer) return;
      if (!avatarPlayer.slowMotion) avatarPlayer.toggleSlowMotion();
      if (slowMoAvatarBtn) slowMoAvatarBtn.classList.toggle("active", avatarPlayer.slowMotion);
      avatarPlayer.replay();
    });

    signLanguageSelect?.addEventListener("change", () => {
      if (speechTextInput && speechTextInput.value.trim()) {
        runSpeechToSign(speechTextInput.value);
      }
    });

    if (translateToSignBtn) {
      translateToSignBtn.addEventListener("click", () => {
        runSpeechToSign(speechTextInput ? speechTextInput.value : "");
      });
    }

    if (speechTextInput) {
      speechTextInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          runSpeechToSign(speechTextInput.value);
        }
      });
    }

    if (playAvatarBtn) playAvatarBtn.addEventListener("click", () => avatarPlayer && avatarPlayer.play());
    if (pauseAvatarBtn) pauseAvatarBtn.addEventListener("click", () => avatarPlayer && avatarPlayer.pause());
    if (replayAvatarBtn) replayAvatarBtn.addEventListener("click", () => avatarPlayer && avatarPlayer.replay());
    if (slowMoAvatarBtn) {
      slowMoAvatarBtn.addEventListener("click", () => {
        if (!avatarPlayer) return;
        const active = avatarPlayer.toggleSlowMotion();
        slowMoAvatarBtn.classList.toggle("active", active);
        if (avatarSpeedSelect) {
          avatarSpeedSelect.value = active ? "0.4" : String(avatarPlayer.speed);
        }
      });
    }
    if (avatarSpeedSelect) {
      avatarSpeedSelect.addEventListener("change", (e) => {
        if (!avatarPlayer) return;
        avatarPlayer.setSpeed(e.target.value);
        if (slowMoAvatarBtn) {
          slowMoAvatarBtn.classList.toggle("active", avatarPlayer.slowMotion);
        }
      });
    }

    // Speech Recognition setup (supports EN / HI / MR via SVI18n)
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    let recognition = null;
    let isListening = false;

    function setMicUi(listening, statusText) {
      isListening = listening;
      if (micBtn) {
        micBtn.innerHTML = listening
          ? `<i class="bi bi-mic-mute-fill me-2"></i>${window.SVEscapeHtml(t("trans_btn_mic_stop"))}`
          : `<i class="bi bi-mic-fill me-2"></i>${window.SVEscapeHtml(t("trans_btn_mic"))}`;
        micBtn.classList.toggle("btn-danger", listening);
        micBtn.classList.toggle("btn-sv-primary", !listening);
      }
      if (micStatusBadge && statusText) {
        micStatusBadge.textContent = statusText;
      }
    }

    if (micBtn) {
      micBtn.addEventListener("click", () => {
        if (!SpeechRec) {
          setMicUi(false, t("trans_mic_unavail"));
          window.SVToast(t("trans_mic_unavail"), "warning");
          window.SVEmitCompanionEvent?.("mic_blocked", { reason: "unsupported" });
          return;
        }

        if (isListening && recognition) {
          recognition.stop();
          setMicUi(false, t("trans_mic_idle"));
          return;
        }

        recognition = new SpeechRec();
        recognition.lang = window.SVI18n ? window.SVI18n.getSpeechLocale() : "en-US";
        recognition.interimResults = true;
        recognition.continuous = false;

        recognition.onstart = () => {
          setMicUi(true, t("trans_mic_listening"));
        };

        recognition.onresult = (event) => {
          let transcript = "";
          let isFinal = false;
          for (let i = event.resultIndex; i < event.results.length; i++) {
            transcript += event.results[i][0].transcript;
            if (event.results[i].isFinal) isFinal = true;
          }
          if (speechTextInput) speechTextInput.value = transcript.trim();
          if (isFinal && transcript.trim()) {
            runSpeechToSign(transcript.trim());
          }
        };

        recognition.onerror = (event) => {
          const msg =
            event.error === "not-allowed"
              ? t("msg_mic_denied")
              : event.error === "no-speech"
              ? t("msg_mic_no_speech")
              : `Microphone error: ${event.error}`;
          setMicUi(false, msg);
          window.SVToast(msg, "danger");
          if (event.error === "not-allowed" || event.error === "audio-capture" || event.error === "service-not-allowed") {
            window.SVEmitCompanionEvent?.("mic_blocked", { reason: event.error });
          }
        };

        recognition.onend = () => {
          setMicUi(false, t("trans_mic_ready"));
        };

        try {
          recognition.start();
        } catch (err) {
          setMicUi(false, t("msg_mic_start_err"));
        }
      });
    }

    window.SVI18n && window.SVI18n.onChange(() => {
      updateSentenceDisplay();
      if (!isListening && micBtn) {
        setMicUi(false, t("trans_mic_ready"));
      }
    });

    window.addEventListener("beforeunload", () => {
      if (stream) stream.getTracks().forEach((tr) => tr.stop());
      if (avatarPlayer) avatarPlayer.destroy();
    });

    // Support direct ?sign=... navigation from assistant or links
    try {
      const params = new URLSearchParams(window.location.search);
      const initialSignParam = (params.get("sign") || "").trim();
      if (initialSignParam && speechTextInput) {
        speechTextInput.value = initialSignParam;
        runSpeechToSign(initialSignParam);
      }
    } catch {}
  });
})();
