/**
 * AI Voice Assistant powered by Web Speech API (SpeechSynthesis).
 * Supports voice selection, rate/pitch control, repeat, multilingual locale matching (EN/HI/MR),
 * late-loading voice discovery, mobile browser safety, and wave animation.
 */
(function () {
  const INDIC_PREFIXES = new Set(["hi", "mr"]);

  class VoiceAssistant {
    constructor() {
      this.supported =
        typeof window !== "undefined" &&
        "speechSynthesis" in window &&
        typeof window.SpeechSynthesisUtterance === "function";
      this.voices = [];
      this.voicesReady = !this.supported;
      this.lastSpoken = "";
      this._lastSpeakOpts = {};
      this.selectedVoiceName = "";
      this.rate = 1.0;
      this.pitch = 1.0;
      this._speakToken = 0;
      this._activeUtterance = null;
      this._voiceListeners = [];
      this._retryTimers = [];

      const saved = window.SVStorage ? window.SVStorage.getGuestSettings() : {};
      if (saved.preferred_voice) this.selectedVoiceName = saved.preferred_voice;
      if (saved.speech_rate) this.rate = Number(saved.speech_rate) || 1.0;
      if (saved.speech_pitch) this.pitch = Number(saved.speech_pitch) || 1.0;

      if (this.supported) {
        this.loadVoices();
        const onChanged = () => this.loadVoices({ fromEvent: true });
        if (typeof window.speechSynthesis.addEventListener === "function") {
          window.speechSynthesis.addEventListener("voiceschanged", onChanged);
        } else {
          window.speechSynthesis.onvoiceschanged = onChanged;
        }
        if (!this.voices.length) {
          this._scheduleLateVoiceProbes();
        }
      }
    }

    _scheduleLateVoiceProbes() {
      [250, 1000, 2500].forEach((delay, idx) => {
        const timer = setTimeout(() => {
          const prevCount = this.voices.length;
          this.loadVoices({ fromEvent: idx >= 1 });
          if (this.voices.length > 0 && prevCount === 0) {
            this._clearRetryTimers();
          }
        }, delay);
        this._retryTimers.push(timer);
      });
    }

    _clearRetryTimers() {
      while (this._retryTimers.length) {
        clearTimeout(this._retryTimers.pop());
      }
    }

    onVoicesChange(cb) {
      if (typeof cb === "function") {
        this._voiceListeners.push(cb);
      }
    }

    _notifyVoiceListeners() {
      const status = this.getLanguageVoiceStatus();
      this._voiceListeners.forEach((cb) => {
        try {
          cb(this.voices, status);
        } catch {}
      });
      try {
        window.dispatchEvent(
          new CustomEvent("sv:voices-updated", {
            detail: { voices: this.voices, status },
          })
        );
      } catch {}
    }

    _getActiveLocale() {
      return window.SVI18n ? window.SVI18n.getSpeechLocale() : "en-US";
    }

    loadVoices({ fromEvent = false } = {}) {
      if (!this.supported) return [];
      let rawList = [];
      try {
        rawList = window.speechSynthesis.getVoices() || [];
      } catch {
        rawList = [];
      }

      const activePrefix = this._getActiveLocale().split("-")[0].toLowerCase();
      this.voices = [...rawList].sort((a, b) => {
        const aLang = (a.lang || "").toLowerCase();
        const bLang = (b.lang || "").toLowerCase();
        const aMatch = aLang.startsWith(activePrefix) ? 0 : 1;
        const bMatch = bLang.startsWith(activePrefix) ? 0 : 1;
        if (aMatch !== bMatch) return aMatch - bMatch;
        const aIndic = INDIC_PREFIXES.has(aLang.split("-")[0]) ? 0 : 1;
        const bIndic = INDIC_PREFIXES.has(bLang.split("-")[0]) ? 0 : 1;
        const aEn = aLang.startsWith("en") ? 0 : 1;
        const bEn = bLang.startsWith("en") ? 0 : 1;
        return aEn - bEn || aIndic - bIndic || (a.name || "").localeCompare(b.name || "");
      });

      if (rawList.length > 0) {
        this.voicesReady = true;
        this._clearRetryTimers();
      } else if (fromEvent) {
        this.voicesReady = true;
      }

      this.populateVoiceSelects();
      this._notifyVoiceListeners();
      return this.voices;
    }

    _syncVoicesNow() {
      if (!this.supported) return;
      try {
        const live = window.speechSynthesis.getVoices() || [];
        if (live.length > 0 && live.length !== this.voices.length) {
          this.loadVoices({ fromEvent: true });
        }
      } catch {}
    }

    populateVoiceSelects() {
      const t = (k) => (window.SVI18n ? window.SVI18n.t(k) : k);
      const selects = document.querySelectorAll("[data-voice-select]");
      selects.forEach((select) => {
        const prev = select.value || this.selectedVoiceName;
        select.innerHTML = "";
        if (!this.voices.length) {
          const opt = document.createElement("option");
          opt.value = "";
          opt.textContent = this.supported ? t("voice_sys_opt") : t("voice_unavail_opt");
          select.appendChild(opt);
          return;
        }
        const defaultOpt = document.createElement("option");
        defaultOpt.value = "";
        defaultOpt.textContent = t("voice_auto_opt");
        select.appendChild(defaultOpt);

        this.voices.forEach((v) => {
          const opt = document.createElement("option");
          opt.value = v.name;
          opt.textContent = `${v.name} (${v.lang})`;
          if (v.name === prev) opt.selected = true;
          select.appendChild(opt);
        });
      });
    }

    _findBestVoiceForPrefix(targetLocale) {
      const normLocale = (targetLocale || "en-US").toLowerCase();
      const prefix = normLocale.split("-")[0];
      const exact = this.voices.find((v) => (v.lang || "").toLowerCase() === normLocale);
      if (exact) return exact;
      return this.voices.find((v) => (v.lang || "").toLowerCase().startsWith(prefix)) || null;
    }

    getLanguageVoiceStatus(locale, explicitVoiceName = "") {
      const targetLocale = locale || this._getActiveLocale();
      const langPrefix = targetLocale.split("-")[0].toLowerCase();

      if (!this.supported) {
        return { status: "unsupported", voice: null, effectiveLang: targetLocale, langPrefix };
      }

      this._syncVoicesNow();

      const chosenName = explicitVoiceName || this.selectedVoiceName;
      if (chosenName && this.voices.length) {
        const manual = this.voices.find((v) => v.name === chosenName);
        if (manual) {
          const manualPrefix = (manual.lang || "").split("-")[0].toLowerCase();
          // Allow manual voice when explicit per-call, matching active language, or compatible Indic script
          if (
            explicitVoiceName ||
            manualPrefix === langPrefix ||
            (INDIC_PREFIXES.has(langPrefix) && INDIC_PREFIXES.has(manualPrefix))
          ) {
            return {
              status: "ok",
              voice: manual,
              effectiveLang: manual.lang || targetLocale,
              langPrefix,
            };
          }
        }
      }

      if (!this.voices.length) {
        return {
          status: this.voicesReady ? "no_voices_listed" : "loading",
          voice: null,
          effectiveLang: targetLocale,
          langPrefix,
        };
      }

      const directMatch = this._findBestVoiceForPrefix(targetLocale);
      if (directMatch) {
        return {
          status: "ok",
          voice: directMatch,
          effectiveLang: directMatch.lang || targetLocale,
          langPrefix,
        };
      }

      if (langPrefix === "mr") {
        const hindiVoice = this._findBestVoiceForPrefix("hi-IN");
        if (hindiVoice) {
          return {
            status: "hindi_fallback",
            voice: hindiVoice,
            effectiveLang: hindiVoice.lang || "hi-IN",
            langPrefix,
          };
        }
        return { status: "missing_indic", voice: null, effectiveLang: targetLocale, langPrefix };
      }

      if (langPrefix === "hi") {
        const marathiVoice = this._findBestVoiceForPrefix("mr-IN");
        if (marathiVoice) {
          return {
            status: "marathi_fallback",
            voice: marathiVoice,
            effectiveLang: marathiVoice.lang || "mr-IN",
            langPrefix,
          };
        }
        return { status: "missing_indic", voice: null, effectiveLang: targetLocale, langPrefix };
      }

      const englishVoice = this._findBestVoiceForPrefix("en-US") || this.voices.find((v) => v.default) || this.voices[0];
      return {
        status: "ok",
        voice: englishVoice || null,
        effectiveLang: targetLocale,
        langPrefix,
      };
    }

    setSpeakingVisual(active) {
      document.querySelectorAll(".sv-wave-bars").forEach((el) => {
        el.classList.toggle("speaking", active);
      });
    }

    speak(text, opts = {}) {
      const t = (k) => (window.SVI18n ? window.SVI18n.t(k) : k);
      const clean = (text || "").trim();
      if (!clean) {
        window.SVToast && window.SVToast(t("msg_no_text_speak"), "warning");
        return false;
      }
      if (!this.supported) {
        window.SVToast && window.SVToast(t("msg_tts_unavail"), "danger");
        opts.onStatus && opts.onStatus({ status: "unsupported", lang: opts.lang || this._getActiveLocale() });
        return false;
      }

      const targetLocale = opts.lang || this._getActiveLocale();
      const resolution = this.getLanguageVoiceStatus(targetLocale, opts.voiceName || "");
      const speakToken = ++this._speakToken;

      let spokenText = clean;
      let spokenLang = resolution.effectiveLang || targetLocale;
      let chosenVoice = resolution.voice;

      if (resolution.status === "missing_indic" && opts.useFallbackAudio && opts.fallbackText) {
        const enRes = this.getLanguageVoiceStatus("en-US", "");
        spokenText = String(opts.fallbackText).trim() || clean;
        spokenLang = "en-US";
        chosenVoice = enRes.voice;
      }

      if (typeof opts.onStatus === "function") {
        opts.onStatus(resolution);
      }

      // Cancel any ongoing or queued speech cleanly before speaking the new utterance
      try {
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          window.speechSynthesis.cancel();
        }
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
      } catch {}

      const utterance = new window.SpeechSynthesisUtterance(spokenText);
      utterance.lang = spokenLang;
      if (chosenVoice) {
        utterance.voice = chosenVoice;
      }

      const rateVal = Number(opts.rate !== undefined ? opts.rate : this.rate);
      const pitchVal = Number(opts.pitch !== undefined ? opts.pitch : this.pitch);
      utterance.rate = Number.isFinite(rateVal) ? Math.max(0.5, Math.min(2.0, rateVal)) : 1.0;
      utterance.pitch = Number.isFinite(pitchVal) ? Math.max(0.5, Math.min(2.0, pitchVal)) : 1.0;

      // Retain strong reference so mobile/Chromium GC never cancels mid-speech
      this._activeUtterance = utterance;

      utterance.onstart = () => {
        if (speakToken !== this._speakToken) return;
        this.setSpeakingVisual(true);
        if (typeof opts.onStart === "function") opts.onStart();
      };

      utterance.onend = () => {
        if (speakToken !== this._speakToken) return;
        this._activeUtterance = null;
        this.setSpeakingVisual(false);
        if (typeof opts.onEnd === "function") opts.onEnd();
      };

      utterance.onerror = (event) => {
        if (speakToken !== this._speakToken) return;
        this._activeUtterance = null;
        this.setSpeakingVisual(false);
        const errCode = event && event.error ? String(event.error).toLowerCase() : "";
        if (errCode === "canceled" || errCode === "interrupted") {
          return;
        }
        if (typeof opts.onError === "function") {
          opts.onError(errCode, resolution);
        }
      };

      this.lastSpoken = clean;
      this._lastSpeakOpts = { ...opts };

      // Invoke speak() synchronously inside user-tap gesture for mobile Safari/Chrome
      try {
        window.speechSynthesis.speak(utterance);
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
      } catch {
        this._activeUtterance = null;
        this.setSpeakingVisual(false);
        if (typeof opts.onError === "function") opts.onError("synthesis-failed", resolution);
        return false;
      }

      return true;
    }

    repeat() {
      const t = (k) => (window.SVI18n ? window.SVI18n.t(k) : k);
      if (!this.lastSpoken) {
        window.SVToast && window.SVToast(t("msg_nothing_repeat"), "info");
        return false;
      }
      return this.speak(this.lastSpoken, this._lastSpeakOpts || {});
    }

    stop() {
      this._speakToken += 1;
      this._activeUtterance = null;
      if (this.supported) {
        try {
          window.speechSynthesis.cancel();
        } catch {}
      }
      this.setSpeakingVisual(false);
    }
  }

  window.SVVoiceAssistant = new VoiceAssistant();

  document.addEventListener("DOMContentLoaded", () => {
    window.SVVoiceAssistant.populateVoiceSelects();
    window.SVI18n && window.SVI18n.onChange(() => window.SVVoiceAssistant.loadVoices({ fromEvent: true }));

    document.querySelectorAll("[data-voice-select]").forEach((sel) => {
      sel.addEventListener("change", (e) => {
        window.SVVoiceAssistant.selectedVoiceName = e.target.value;
        window.SVStorage && window.SVStorage.saveGuestSettings({ preferred_voice: e.target.value });
        window.SVVoiceAssistant._notifyVoiceListeners();
      });
    });

    document.querySelectorAll("[data-voice-rate]").forEach((range) => {
      range.value = window.SVVoiceAssistant.rate;
      range.addEventListener("input", (e) => {
        const val = parseFloat(e.target.value);
        window.SVVoiceAssistant.rate = val;
        const label = document.getElementById(range.dataset.labelTarget || "");
        if (label) label.textContent = `${val.toFixed(1)}x`;
        window.SVStorage && window.SVStorage.saveGuestSettings({ speech_rate: val });
      });
    });
  });
})();
