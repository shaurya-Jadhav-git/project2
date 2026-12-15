/**
 * Unified Offline-Capable Text-to-Sign Planner for SILENT VOICE.
 * - Strictly keeps each planned sentence in a single sign_language ('ASL' or 'ISL').
 * - Priority: known phrases -> known words/numbers/aliases -> fingerspelling -> unavailable.
 * - Uses ONLY existing catalog sign keys (never invents poses).
 * - Flags repeated consecutive signs/letters for smooth re-articulation transitions.
 * - Reports signed, fingerspelled, unavailable items, plus explicit grammar disclaimer.
 */
(function () {
  const SIGN_LANGUAGES = ["ASL", "ISL"];
  const STRIP_RE = /^[\s.,!?;:"'()\[\]{}।\-]+|[\s.,!?;:"'()\[\]{}।\-]+$/g;

  const BASE_WORD_ALIASES = {
    HI: "HELLO",
    THANKS: "THANK YOU",
    "नमस्ते": "HELLO",
    "नमस्कार": "HELLO",
    "धन्यवाद": "THANK YOU",
    "शुक्रिया": "THANK YOU",
    "आभार": "THANK YOU",
    "हाँ": "YES",
    "हां": "YES",
    "होय": "YES",
    "हो": "YES",
    "नहीं": "NO",
    "नाही": "NO",
    "कृपया": "PLEASE",
    "मदद": "HELP",
    "सहायता": "HELP",
    "मदत": "HELP",
    "प्यार": "LOVE",
    "प्रेम": "LOVE",
    "माफ": "SORRY",
    "माफ़": "SORRY",
    "क्षमा": "SORRY",
    "पानी": "WATER",
    "पाणी": "WATER",
    "जल": "WATER",
    "भोजन": "FOOD",
    "खाना": "FOOD",
    "अन्न": "FOOD",
    "जेवण": "FOOD",
    "अच्छा": "GOOD",
    "बढ़िया": "GOOD",
    "चांगले": "GOOD",
    "छान": "GOOD",
    "रुकें": "STOP",
    "रुको": "STOP",
    "थांबा": "STOP",
    "थांब": "STOP",
    "अस्पताल": "HOSPITAL",
    "डॉक्टर": "HOSPITAL",
    "रुग्णालय": "HOSPITAL",
    "आपातकाल": "EMERGENCY",
    "आणीबाणी": "EMERGENCY",
    "शिक्षा": "EDUCATION",
    "स्कूल": "EDUCATION",
    "शाळा": "EDUCATION",
    "शिक्षण": "EDUCATION",
    NAMASTE: "HELLO",
    NAMASKAR: "HELLO",
    DHANYAWAD: "THANK YOU",
    SHUKRIYA: "THANK YOU",
    MADAT: "HELP",
    MADAD: "HELP",
    PAANI: "WATER",
    PANI: "WATER",
    HOY: "YES",
    NAHI: "NO",
  };

  const BASE_PHRASE_ALIASES = {
    "I LOVE YOU": "LOVE",
    "THANK YOU": "THANK YOU",
    "EXCUSE ME": "EXCUSE ME",
    "GOOD MORNING": "GOOD MORNING",
    "HOW ARE YOU": "HOW ARE YOU",
    "माफ करा": "SORRY",
  };

  function t(key, vars) {
    if (window.SVI18n) {
      const val = window.SVI18n.t(key, vars);
      if (val !== key) return val;
    }
    return null;
  }

  function resolveCatalogPayload(customPayload) {
    if (customPayload && Array.isArray(customPayload.words)) return customPayload;
    if (window.SV_SIGNS_PAYLOAD && Array.isArray(window.SV_SIGNS_PAYLOAD.words)) {
      return window.SV_SIGNS_PAYLOAD;
    }
    try {
      const cached = JSON.parse(localStorage.getItem("sv_offline_assistant_kb_v1") || "null");
      if (cached && Array.isArray(cached.words)) return cached;
    } catch {}
    return {
      alphabets: "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((ch) => ({
        key: ch, label: ch, category: "alphabet", sign_language: "ASL", verification_status: "unverified",
      })),
      numbers: "0123456789".split("").map((n) => ({
        key: n, label: n, category: "number", sign_language: "ASL", verification_status: "unverified",
      })),
      words: [],
      phrases: [],
      isl_signs: [],
    };
  }

  function buildIndexes(targetLang, catalogPayload) {
    const payload = resolveCatalogPayload(catalogPayload);
    const combined = [
      ...(payload.phrases || []),
      ...(payload.words || []),
      ...(payload.numbers || []),
      ...(payload.alphabets || []),
      ...(payload.isl_signs || []),
    ];
    const langItems = combined.filter((s) => (s.sign_language || "ASL").toUpperCase() === targetLang);
    const byKey = new Map();
    const phrases = new Map();
    const words = new Map();
    const alphabets = new Map();

    langItems.forEach((s) => {
      const kUp = String(s.key || "").toUpperCase();
      byKey.set(kUp, s);
      if (s.category === "alphabet") {
        alphabets.set(kUp, s);
        return;
      }
      if (kUp.includes(" ")) phrases.set(kUp, s);
      else words.set(kUp, s);

      (s.aliases || []).forEach((al) => {
        const alUp = String(al || "").trim().toUpperCase();
        if (!alUp) return;
        if (alUp.includes(" ")) {
          if (!phrases.has(alUp)) phrases.set(alUp, s);
        } else if (!words.has(alUp)) {
          words.set(alUp, s);
        }
      });
    });

    if (targetLang === "ASL") {
      Object.entries(BASE_PHRASE_ALIASES).forEach(([al, target]) => {
        if (byKey.has(target) && !phrases.has(al)) phrases.set(al, byKey.get(target));
      });
      Object.entries(BASE_WORD_ALIASES).forEach(([al, target]) => {
        if (byKey.has(target) && !words.has(al)) words.set(al, byKey.get(target));
      });
    }

    return { byKey, phrases, words, alphabets };
  }

  function cleanTok(raw) {
    return String(raw || "").replace(STRIP_RE, "").trim();
  }

  function planTextToSigns(text, options = {}) {
    const rawLang = String(options.signLanguage || options.sign_language || "ASL").trim().toUpperCase();
    const targetLang = SIGN_LANGUAGES.includes(rawLang) ? rawLang : "ASL";
    const allowFs = options.allowFingerspell !== undefined ? Boolean(options.allowFingerspell) : true;
    const rawText = String(text || "").trim();

    const mentioned = new Set((rawText.match(/\b(ASL|ISL)\b/gi) || []).map((m) => m.toUpperCase()));
    const languageConflict = mentioned.size > 1 || (mentioned.size === 1 && !mentioned.has(targetLang));
    const notes = [];
    if (mentioned.size > 1) {
      notes.push(`Mixed languages (${Array.from(mentioned).join(", ")}) ignored; planned strictly in ${targetLang}.`);
    } else if (mentioned.size === 1 && !mentioned.has(targetLang)) {
      notes.push(`Input referenced ${Array.from(mentioned)[0]}; kept strictly in ${targetLang}.`);
    }

    const otherLang = targetLang === "ISL" ? "ASL" : "ISL";
    const idx = buildIndexes(targetLang, options.catalogPayload);
    const otherIdx = buildIndexes(otherLang, options.catalogPayload);

    const rawWords = rawText ? rawText.split(/\s+/) : [];
    const cleaned = rawWords.map(cleanTok);

    const tokens = [];
    const signed = [];
    const fingerspelled = [];
    const unavailable = [];

    function pushToken(tok) {
      let prevSupported = null;
      for (let p = tokens.length - 1; p >= 0; p--) {
        if (tokens[p].supported) {
          prevSupported = tokens[p];
          break;
        }
      }
      const isRepeated = Boolean(tok.supported && prevSupported && prevSupported.sign_key === tok.sign_key);
      tok.index = tokens.length;
      tok.repeated_from_prev = isRepeated;
      tok.transition_mode = isRepeated ? "rearticulate_bounce" : "smooth_blend";
      tok.transition_ms = isRepeated ? 280 : 240;
      tok.hold_ms = tok.kind === "fingerspell" ? 850 : 1150;
      // Preserve `key` & `type` compatibility with existing SignAvatarPlayer
      tok.key = tok.sign_key;
      tok.type = tok.kind === "fingerspell" ? "char" : tok.kind === "unavailable" ? "unsupported" : "word";
      tokens.push(tok);
    }

    let i = 0;
    while (i < rawWords.length) {
      const c = cleaned[i];
      if (!c) {
        i += 1;
        continue;
      }

      // 1) Phrase match (4, 3, 2 words)
      let matchedPhrase = null;
      let matchedSpan = 0;
      for (const span of [4, 3, 2]) {
        if (i + span <= rawWords.length) {
          const slice = cleaned.slice(i, i + span).filter(Boolean);
          if (slice.length !== span) continue;
          const cand = slice.join(" ").toUpperCase();
          if (idx.phrases.has(cand)) {
            matchedPhrase = { entry: idx.phrases.get(cand), display: slice.join(" ") };
            matchedSpan = span;
            break;
          }
        }
      }
      if (matchedPhrase) {
        const s = matchedPhrase.entry;
        pushToken({
          display: matchedPhrase.display,
          source_word: matchedPhrase.display,
          sign_key: s.key,
          sign_language: targetLang,
          verification_status: s.verification_status || "unverified",
          status: "signed",
          kind: "phrase",
          supported: true,
        });
        signed.push({ text: matchedPhrase.display, sign_key: s.key, kind: "phrase" });
        i += matchedSpan;
        continue;
      }

      const up = c.toUpperCase();

      // 2) Single word / number / alias
      if (idx.words.has(up)) {
        const s = idx.words.get(up);
        const kind = s.category === "number" ? "number" : "word";
        pushToken({
          display: c,
          source_word: c,
          sign_key: s.key,
          sign_language: targetLang,
          verification_status: s.verification_status || "unverified",
          status: "signed",
          kind,
          supported: true,
        });
        signed.push({ text: c, sign_key: s.key, kind });
        i += 1;
        continue;
      }

      // 3) Fingerspelling using existing alphabet/number keys in targetLang only
      if (allowFs && /^[A-Z0-9]+$/.test(up)) {
        const chars = up.split("");
        const allValid = chars.every((ch) => idx.alphabets.has(ch) || idx.words.has(ch));
        if (allValid) {
          const letters = [];
          chars.forEach((ch) => {
            const s = idx.alphabets.get(ch) || idx.words.get(ch);
            pushToken({
              display: ch,
              source_word: c,
              sign_key: s.key,
              sign_language: targetLang,
              verification_status: s.verification_status || "unverified",
              status: "fingerspelled",
              kind: "fingerspell",
              supported: true,
            });
            letters.push(s.key);
          });
          fingerspelled.push({ text: c, letters });
          i += 1;
          continue;
        }
      }

      // 4) Unavailable
      let reason;
      if (otherIdx.words.has(up) || otherIdx.phrases.has(up)) {
        reason = `Available in ${otherLang}, not ${targetLang} (no mixing).`;
      } else if (!allowFs && /^[A-Z0-9]+$/.test(up)) {
        reason = `Fingerspelling disabled; no word sign in ${targetLang}.`;
      } else {
        reason = `Unavailable in ${targetLang}.`;
      }
      pushToken({
        display: c,
        source_word: c,
        sign_key: null,
        sign_language: targetLang,
        verification_status: null,
        status: "unavailable",
        kind: "unavailable",
        supported: false,
        reason,
      });
      unavailable.push({ text: c, reason });
      i += 1;
    }

    const grammarDisclaimer =
      t("plan_grammar_disclaimer") ||
      "Not full sign language grammar: maps known phrases, words, and fingerspelling in word order.";

    return {
      input_text: rawText,
      sign_language: targetLang,
      allow_fingerspell: allowFs,
      grammar_disclaimer: grammarDisclaimer,
      language_conflict: languageConflict,
      notes,
      signed,
      fingerspelled,
      unavailable,
      sign_keys: tokens.filter((tk) => tk.sign_key).map((tk) => tk.sign_key),
      tokens,
    };
  }

  function renderPlanSummaryDom(containerEl, plan) {
    if (!containerEl || !plan) return;
    containerEl.textContent = "";

    const header = document.createElement("div");
    header.className = "d-flex flex-wrap align-items-center gap-2 mb-1 small";

    const langBadge = document.createElement("span");
    langBadge.className = "badge text-bg-info";
    langBadge.textContent = plan.sign_language || "ASL";
    header.appendChild(langBadge);

    const signedTxt = (plan.signed || []).map((s) => `${s.text} (${s.sign_key})`).join(", ") || (t("plan_none") || "None");
    const fsTxt = (plan.fingerspelled || []).map((f) => `${f.text} [${(f.letters || []).join("-")}]`).join(", ") || (t("plan_none") || "None");
    const unavailTxt = (plan.unavailable || []).map((u) => u.text).join(", ") || (t("plan_none") || "None");

    const addBucket = (lblKey, fallbackLbl, val, cls) => {
      const span = document.createElement("span");
      span.className = `badge border ${cls} fw-normal`;
      span.textContent = `${t(lblKey) || fallbackLbl}: ${val}`;
      header.appendChild(span);
    };

    addBucket("plan_signed_lbl", "Signed", signedTxt, "border-success text-white bg-success bg-opacity-25");
    addBucket("plan_fs_lbl", "Fingerspelled", fsTxt, "border-info text-white bg-info bg-opacity-25");
    addBucket("plan_unavail_lbl", "Unavailable", unavailTxt, "border-danger text-white bg-danger bg-opacity-25");
    containerEl.appendChild(header);

    if (Array.isArray(plan.notes) && plan.notes.length) {
      const noteEl = document.createElement("div");
      noteEl.className = "small text-warning";
      noteEl.textContent = plan.notes.join(" ");
      containerEl.appendChild(noteEl);
    }

    const disc = document.createElement("div");
    disc.className = "small sv-text-muted";
    disc.textContent = t("plan_grammar_disclaimer") || plan.grammar_disclaimer;
    containerEl.appendChild(disc);
  }

  window.SVPlanTextToSigns = planTextToSigns;
  window.SVRenderPlanSummary = renderPlanSummaryDom;
})();
