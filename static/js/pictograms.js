/**
 * Quick Communication / Pictogram Interactive Controller.
 * - Speaks every tapped card's full translated message with zero setup
 * - Auto-Speak is ON by default and persists user opt-out across sessions
 * - Matches active language (English, Hindi, Marathi), handles late/missing voices & offline mode
 */
(function () {
  const AUTO_SPEAK_STORAGE_KEY = "sv_picto_autospeak";

  function readAutoSpeakPref() {
    try {
      const raw = localStorage.getItem(AUTO_SPEAK_STORAGE_KEY);
      if (raw === "false") return false;
      if (raw === "true") return true;
      if (window.SVStorage && typeof window.SVStorage.getGuestSettings === "function") {
        const guest = window.SVStorage.getGuestSettings();
        if (typeof guest.picto_auto_speak === "boolean") {
          return guest.picto_auto_speak;
        }
      }
    } catch {}
    return true;
  }

  function writeAutoSpeakPref(enabled) {
    const val = Boolean(enabled);
    try {
      localStorage.setItem(AUTO_SPEAK_STORAGE_KEY, val ? "true" : "false");
    } catch {}
    try {
      if (window.SVStorage && typeof window.SVStorage.saveGuestSettings === "function") {
        window.SVStorage.saveGuestSettings({ picto_auto_speak: val });
      }
    } catch {}
  }

  function getCardContent(btn) {
    const id = btn.dataset.pictoId || "";
    const fallback = {
      label: btn.dataset.origLabel || btn.dataset.label || "",
      category: btn.dataset.origCategory || btn.dataset.category || "Quick Communication",
      phrase: btn.dataset.origPhrase || btn.dataset.phrase || btn.dataset.label || "",
    };
    const localized =
      window.SVI18n && id
        ? window.SVI18n.getPictogram(id, fallback)
        : {
            label: btn.dataset.label || fallback.label,
            category: btn.dataset.category || fallback.category,
            phrase: btn.dataset.phrase || fallback.phrase,
          };
    return {
      id,
      label: localized.label || fallback.label,
      category: localized.category || fallback.category,
      phrase: localized.phrase || localized.label || fallback.phrase,
      englishPhrase: fallback.phrase || fallback.label,
    };
  }

  document.addEventListener("DOMContentLoaded", () => {
    const t = (key, vars) => (window.SVI18n ? window.SVI18n.t(key, vars) : key);
    const displayBox = document.getElementById("pictogramActiveMessage");
    const displayCategory = document.getElementById("pictogramActiveCategory");
    const repeatBtn = document.getElementById("pictogramRepeatBtn");
    const autoSpeakToggle = document.getElementById("pictogramAutoSpeak");
    const offlineBadge = document.getElementById("pictogramOfflineBadge");
    const voiceNotice = document.getElementById("pictogramVoiceNotice");
    const voiceNoticeText = document.getElementById("pictogramVoiceNoticeText");
    const fallbackSpeakBtn = document.getElementById("pictogramFallbackSpeakBtn");
    const filterButtons = document.querySelectorAll("[data-picto-filter]");
    const pictoCards = document.querySelectorAll("[data-picto-card]");

    // Initialize Auto-Speak toggle (ON by default; remembers if user turned it off)
    if (autoSpeakToggle) {
      autoSpeakToggle.checked = readAutoSpeakPref();
      autoSpeakToggle.addEventListener("change", () => {
        const enabled = Boolean(autoSpeakToggle.checked);
        writeAutoSpeakPref(enabled);
        if (!enabled && window.SVVoiceAssistant) {
          window.SVVoiceAssistant.stop();
        }
      });
    }

    // Cache pictogram dataset locally for offline safety
    const items = [];
    pictoCards.forEach((btn) => {
      items.push({
        id: btn.dataset.pictoId || "",
        label: btn.dataset.origLabel || btn.dataset.label,
        phrase: btn.dataset.origPhrase || btn.dataset.phrase,
        category: btn.dataset.categoryKey || btn.dataset.category,
      });
    });
    if (items.length) {
      try {
        localStorage.setItem("sv_offline_pictograms", JSON.stringify(items));
      } catch {}
    }

    let currentCardBtn = null;
    let currentContent = null;
    let lastSpeechError = "";

    function updateOfflineStatus() {
      const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
      if (offlineBadge) {
        offlineBadge.classList.toggle("d-none", !isOffline);
      } else if (displayCategory && !currentContent && isOffline) {
        displayCategory.textContent = t("picto_offline_badge") || "Offline Pictogram Mode";
      }
    }
    updateOfflineStatus();
    window.addEventListener("online", updateOfflineStatus);
    window.addEventListener("offline", updateOfflineStatus);

    function renderVoiceNotice(resolution = null) {
      if (!voiceNotice || !voiceNoticeText) return;
      const va = window.SVVoiceAssistant;
      if (!va) {
        voiceNotice.classList.add("d-none");
        return;
      }

      const locale = window.SVI18n ? window.SVI18n.getSpeechLocale() : "en-US";
      const res = resolution || va.getLanguageVoiceStatus(locale);
      const langPrefix = res.langPrefix || locale.split("-")[0].toLowerCase();

      if (res.status === "unsupported") {
        voiceNoticeText.textContent = t("msg_tts_unavail");
        voiceNotice.className = "alert alert-warning d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4";
        if (fallbackSpeakBtn) fallbackSpeakBtn.classList.add("d-none");
        return;
      }

      if (res.status === "hindi_fallback") {
        voiceNoticeText.textContent = t("picto_voice_mr_hi_fallback");
        voiceNotice.className = "alert alert-info d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4";
        if (fallbackSpeakBtn) fallbackSpeakBtn.classList.add("d-none");
        return;
      }

      if (res.status === "marathi_fallback") {
        voiceNoticeText.textContent = t("picto_voice_hi_mr_fallback");
        voiceNotice.className = "alert alert-info d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4";
        if (fallbackSpeakBtn) fallbackSpeakBtn.classList.add("d-none");
        return;
      }

      if (res.status === "missing_indic" || (lastSpeechError && (langPrefix === "hi" || langPrefix === "mr"))) {
        voiceNoticeText.textContent = t("picto_voice_missing_indic");
        voiceNotice.className = "alert alert-warning d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4";
        if (fallbackSpeakBtn) {
          fallbackSpeakBtn.classList.toggle("d-none", !currentContent || !currentContent.englishPhrase);
        }
        return;
      }

      if (lastSpeechError) {
        voiceNoticeText.textContent = t("picto_voice_error");
        voiceNotice.className = "alert alert-warning d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4";
        if (fallbackSpeakBtn) fallbackSpeakBtn.classList.add("d-none");
        return;
      }

      voiceNotice.classList.add("d-none");
      if (fallbackSpeakBtn) fallbackSpeakBtn.classList.add("d-none");
    }

    function speakCardContent(content, { useFallbackAudio = false } = {}) {
      if (!content || !window.SVVoiceAssistant) return;
      lastSpeechError = "";
      const locale = window.SVI18n ? window.SVI18n.getSpeechLocale() : "en-US";
      window.SVVoiceAssistant.speak(content.phrase, {
        lang: locale,
        fallbackText: content.englishPhrase,
        useFallbackAudio,
        onStatus: (res) => renderVoiceNotice(res),
        onStart: () => {
          pictoCards.forEach((c) => c.classList.toggle("is-speaking", c === currentCardBtn));
        },
        onEnd: () => {
          pictoCards.forEach((c) => c.classList.remove("is-speaking"));
        },
        onError: (errCode, res) => {
          pictoCards.forEach((c) => c.classList.remove("is-speaking"));
          lastSpeechError = errCode || "error";
          renderVoiceNotice(res);
          if (!voiceNotice && window.SVToast) {
            const key =
              res && (res.langPrefix === "hi" || res.langPrefix === "mr")
                ? "picto_voice_missing_indic"
                : "picto_voice_error";
            window.SVToast(t(key), "warning");
          }
        },
      });
    }

    function selectAndDisplayCard(btn) {
      const content = getCardContent(btn);
      currentCardBtn = btn;
      currentContent = content;

      pictoCards.forEach((card) => {
        const active = card === btn;
        card.classList.toggle("is-active", active);
        card.setAttribute("aria-pressed", active ? "true" : "false");
      });

      if (displayBox) displayBox.textContent = content.phrase;
      if (displayCategory) displayCategory.textContent = content.category;
      if (repeatBtn) repeatBtn.disabled = false;
      return content;
    }

    pictoCards.forEach((btn) => {
      btn.setAttribute("aria-pressed", "false");
      btn.addEventListener("click", () => {
        const content = selectAndDisplayCard(btn);
        const shouldAutoSpeak = autoSpeakToggle ? autoSpeakToggle.checked : true;

        if (shouldAutoSpeak) {
          speakCardContent(content);
        } else {
          renderVoiceNotice();
        }

        if (window.SVStorage && typeof window.SVStorage.logHistory === "function") {
          window.SVStorage.logHistory("pictogram", content.label, content.phrase, 1.0);
        }
      });
    });

    if (repeatBtn) {
      repeatBtn.addEventListener("click", () => {
        if (currentContent) {
          speakCardContent(currentContent);
        } else if (window.SVVoiceAssistant) {
          window.SVVoiceAssistant.repeat();
        }
      });
    }

    if (fallbackSpeakBtn) {
      fallbackSpeakBtn.addEventListener("click", () => {
        if (currentContent) {
          speakCardContent(currentContent, { useFallbackAudio: true });
        }
      });
    }

    filterButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const filter = btn.dataset.pictoFilter;
        filterButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");

        pictoCards.forEach((card) => {
          const wrapper = card.closest("[data-picto-col]") || card;
          const cardCat = card.dataset.categoryKey || card.dataset.category;
          const show = filter === "all" || cardCat === filter;
          wrapper.classList.toggle("d-none", !show);
        });
      });
    });

    if (window.SVI18n && typeof window.SVI18n.onChange === "function") {
      window.SVI18n.onChange(() => {
        lastSpeechError = "";
        if (currentCardBtn) {
          selectAndDisplayCard(currentCardBtn);
        }
        renderVoiceNotice();
      });
    }

    if (window.SVVoiceAssistant && typeof window.SVVoiceAssistant.onVoicesChange === "function") {
      window.SVVoiceAssistant.onVoicesChange((_voices, status) => {
        renderVoiceNotice(status);
      });
    }

    renderVoiceNotice();
  });
})();
