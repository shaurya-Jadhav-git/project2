/**
 * AI Voice Assistant powered by Web Speech API (SpeechSynthesis).
 * Supports voice selection, rate/pitch control, repeat, multilingual locale matching, and wave animation.
 */
(function () {
  class VoiceAssistant {
    constructor() {
      this.supported = typeof window !== "undefined" && "speechSynthesis" in window;
      this.voices = [];
      this.lastSpoken = "";
      this.selectedVoiceName = "";
      this.rate = 1.0;
      this.pitch = 1.0;

      const saved = window.SVStorage ? window.SVStorage.getGuestSettings() : {};
      if (saved.preferred_voice) this.selectedVoiceName = saved.preferred_voice;
      if (saved.speech_rate) this.rate = Number(saved.speech_rate) || 1.0;
      if (saved.speech_pitch) this.pitch = Number(saved.speech_pitch) || 1.0;

      if (this.supported) {
        this.loadVoices();
        window.speechSynthesis.onvoiceschanged = () => this.loadVoices();
      }
    }

    loadVoices() {
      if (!this.supported) return [];
      const list = window.speechSynthesis.getVoices() || [];
      this.voices = [...list].sort((a, b) => {
        const aEn = a.lang.toLowerCase().startsWith("en") ? 0 : 1;
        const bEn = b.lang.toLowerCase().startsWith("en") ? 0 : 1;
        return aEn - bEn || a.name.localeCompare(b.name);
      });
      this.populateVoiceSelects();
      return this.voices;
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
        return false;
      }

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(clean);
      const targetLocale = opts.lang || (window.SVI18n ? window.SVI18n.getSpeechLocale() : "en-US");
      utterance.lang = targetLocale;

      const voiceName = opts.voiceName || this.selectedVoiceName;
      if (voiceName) {
        const match = this.voices.find((v) => v.name === voiceName);
        if (match) utterance.voice = match;
      } else if (this.voices.length) {
        const langPrefix = targetLocale.split("-")[0].toLowerCase();
        const hasDevanagari = /[\u0900-\u097F]/.test(clean);
        const autoVoice = hasDevanagari
          ? this.voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix)) ||
            this.voices.find((v) => v.lang.toLowerCase().startsWith("hi")) ||
            this.voices.find((v) => v.lang.toLowerCase().startsWith("mr"))
          : this.voices.find((v) => v.lang.toLowerCase().startsWith("en"));
        if (autoVoice) utterance.voice = autoVoice;
      }

      utterance.rate = opts.rate || this.rate || 1.0;
      utterance.pitch = opts.pitch || this.pitch || 1.0;

      utterance.onstart = () => this.setSpeakingVisual(true);
      utterance.onend = () => this.setSpeakingVisual(false);
      utterance.onerror = () => this.setSpeakingVisual(false);

      this.lastSpoken = clean;
      window.speechSynthesis.speak(utterance);
      return true;
    }

    repeat() {
      const t = (k) => (window.SVI18n ? window.SVI18n.t(k) : k);
      if (!this.lastSpoken) {
        window.SVToast && window.SVToast(t("msg_nothing_repeat"), "info");
        return false;
      }
      return this.speak(this.lastSpoken);
    }

    stop() {
      if (this.supported) {
        window.speechSynthesis.cancel();
      }
      this.setSpeakingVisual(false);
    }
  }

  window.SVVoiceAssistant = new VoiceAssistant();

  document.addEventListener("DOMContentLoaded", () => {
    window.SVVoiceAssistant.populateVoiceSelects();
    window.SVI18n && window.SVI18n.onChange(() => window.SVVoiceAssistant.populateVoiceSelects());

    document.querySelectorAll("[data-voice-select]").forEach((sel) => {
      sel.addEventListener("change", (e) => {
        window.SVVoiceAssistant.selectedVoiceName = e.target.value;
        window.SVStorage.saveGuestSettings({ preferred_voice: e.target.value });
      });
    });

    document.querySelectorAll("[data-voice-rate]").forEach((range) => {
      range.value = window.SVVoiceAssistant.rate;
      range.addEventListener("input", (e) => {
        const val = parseFloat(e.target.value);
        window.SVVoiceAssistant.rate = val;
        const label = document.getElementById(range.dataset.labelTarget || "");
        if (label) label.textContent = `${val.toFixed(1)}x`;
        window.SVStorage.saveGuestSettings({ speech_rate: val });
      });
    });
  });
})();
