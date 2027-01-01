/**
 * Global Live Floating Signing Avatar Companion (loaded on every page via base.html).
 * - Single floating SignAvatarPlayer instance per page using the user's chosen avatar style.
 * - Draggable (pointer + arrow keys), shrinkable to a small bubble, persistent across pages.
 * - Moves aside to avoid covering camera controls, emergency pictogram cards, and form fields.
 * - Guides page-by-page with 1-line summaries and interactive step-by-step walkthroughs (Skip/Repeat/Stop).
 * - Speaks up for 10 event conditions + stuck prompt ("Do you need help?") with cooldown, dismissal memory,
 *   Quiet mode, and active-signing protection.
 * - Supports large tap choices, voice, camera sign replies, and an optional small type button.
 * - Resolves common tips, walkthroughs, and Q&A from fixed offline JSON rules first; calls /api/assistant/chat
 *   only when rules cannot answer. Strict XSS-safe textContent + allow-listed actions.
 */
(function () {
  const STATE_KEY = "sv_companion_state_v2";
  const POS_KEY = "sv_companion_pos_v2";
  const OFFLINE_KB_KEY = "sv_offline_assistant_kb_v1";
  const RULES_CACHE_KEY = "sv_companion_rules_v1";
  const RULES_URL = "/static/data/assistant_rules.json";
  const TIP_COOLDOWN_MS = 15000;

  const ALLOWED_PAGE_ROUTES = Object.freeze({
    home: "/",
    about: "/about",
    features: "/features",
    translator: "/translator",
    learning: "/learning",
    pictograms: "/pictograms",
    video_studio: "/video-studio",
    dashboard: "/dashboard",
    contact: "/contact",
    auth: "/auth",
    offline: "/offline",
  });

  const ALLOWED_ACTIONS = new Set([
    "open_page",
    "start_lesson",
    "show_sign",
    "speak_phrase",
    "add_favorite",
  ]);

  const PROTECTED_SELECTORS = [
    "#startCameraBtn",
    "#stopCameraBtn",
    "#practiceStartCamBtn",
    "#practiceMarkDoneBtn",
    "#captureCustomSignBtn",
    "#vsRecordBtn",
    "#vsStopRecordBtn",
    "#signVideo",
    "#practiceVideo",
    ".sv-video-stage",
    "#pictogramActiveMessage",
    "#pictogramRepeatBtn",
    "[data-picto-card]",
    "input:not([type='hidden'])",
    "textarea",
    "select",
    "button[type='submit']",
    ".nav-pills .nav-link",
    "#authTabs",
    ".sv-navbar",
  ].join(", ");

  // Embedded fallback mirror of assistant_rules.json + sign catalog for instant/offline first-paint
  const BUILTIN_OFFLINE_KB = {
    words: [
      { key: "HELLO", label: "Hello", category: "word", instruction: "Open palm raised near the forehead or temple and wave gently outward." },
      { key: "THANK YOU", label: "Thank You", category: "word", instruction: "Flat hand starts near chin and moves smoothly forward toward the listener." },
      { key: "YES", label: "Yes", category: "word", instruction: "Closed fist nodding slightly up and down like a head nod." },
      { key: "NO", label: "No", category: "word", instruction: "Index and middle fingers tap down onto the thumb tip." },
      { key: "PLEASE", label: "Please", category: "word", instruction: "Place an open flat palm against your chest and move it in a gentle circle." },
      { key: "HELP", label: "Help", category: "word", instruction: "Thumbs-up fist resting on an open supporting palm, lifting gently upward." },
      { key: "LOVE", label: "I Love You", category: "word", instruction: "Extend thumb, index finger, and pinky finger while folding middle and ring fingers." },
      { key: "SORRY", label: "Sorry", category: "word", instruction: "Make a closed fist and rub it in a small circle over your chest." },
      { key: "WATER", label: "Water", category: "word", instruction: "Form a 'W' with three fingers and tap your index finger gently near your chin." },
      { key: "FOOD", label: "Food", category: "word", instruction: "Bring clustered fingertips toward your mouth twice." },
      { key: "GOOD", label: "Good", category: "word", instruction: "Extend your thumb upward or bring flat hand from chin onto open palm." },
      { key: "STOP", label: "Stop", category: "word", instruction: "Hold your flat hand upright with palm facing forward." },
      { key: "HOSPITAL", label: "Hospital", category: "word", instruction: "Extend two fingers and trace a small cross on your upper arm." },
      { key: "EMERGENCY", label: "Emergency", category: "word", instruction: "Shake an open palm rapidly side to side to signal urgency." },
      { key: "EDUCATION", label: "School / Learn", category: "word", instruction: "Bring fingers from open palm upward toward your forehead to represent learning." },
    ],
    alphabets: "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((ch) => ({
      key: ch,
      label: ch,
      category: "alphabet",
      instruction: `ASL letter ${ch} in Learning Mode (/learning).`,
    })),
    numbers: "0123456789".split("").map((n) => ({
      key: n,
      label: n,
      category: "number",
      instruction: `ASL number ${n} in Learning Mode (/learning).`,
    })),
    lessons: [
      { id: "lesson-1", title: "First Greetings & Politeness", signs: ["HELLO", "THANK YOU", "PLEASE", "YES", "NO"] },
      { id: "lesson-2", title: "Numbers 0 to 5", signs: ["0", "1", "2", "3", "4", "5"] },
      { id: "lesson-3", title: "Core Alphabets", signs: ["A", "B", "C", "D", "F", "I", "L", "O", "V", "Y"] },
      { id: "lesson-4", title: "Urgent & Daily Needs", signs: ["HELP", "WATER", "FOOD", "GOOD", "STOP", "LOVE"] },
    ],
    pictograms: [
      { id: "yes", label: "Yes", category: "Yes / No", phrase: "Yes, I agree." },
      { id: "no", label: "No", category: "Yes / No", phrase: "No, thank you." },
      { id: "help", label: "Help Me", category: "Help", phrase: "Excuse me, I need help please." },
      { id: "thank_you", label: "Thank You", category: "Thank You", phrase: "Thank you very much for your patience." },
      { id: "emergency", label: "Emergency", category: "Emergency", phrase: "This is an emergency! Please call for immediate assistance." },
      { id: "food_water", label: "Food & Water", category: "Food and Water", phrase: "I would like some food and water, please." },
      { id: "hospital", label: "Hospital / Doctor", category: "Hospital", phrase: "I need medical attention or directions to the nearest hospital." },
      { id: "education", label: "Education / School", category: "Education", phrase: "Please repeat or write down the lesson notes." },
    ],
    help: {
      home: "Preview the 3D signing avatar here or launch Translator, Lessons, and Video Studio.",
      translator: "Use your webcam for Sign-to-Speech or type/speak words for 3D signing.",
      learning: "Practice free lessons, A–Z, and 0–9 signs with 3D demos and webcam checks.",
      pictograms: "Tap large emergency or daily phrase cards to display and speak offline.",
      video_studio: "Request a short script, confirm tokens, and record WebM/MP4 sign videos.",
      offline: "You are viewing cached offline access; pictograms and fixed tips work locally.",
      dashboard: "Choose your avatar style, voice, high-contrast theme, tokens, and history.",
      features: "Compare real-time sign recognition, speech-to-sign, and offline tools.",
      about: "Learn how Signexa protects camera privacy and builds honest sign tools.",
      contact: "Send feedback, accessibility suggestions, or support questions to our team.",
      auth: "Sign in or create a free account to sync progress, avatar, and daily tokens.",
      admin_signs: "Inspect signs from four 3D angles and record human verification sign-off.",
    },
  };

  function getLang() {
    const raw = (window.SVI18n && window.SVI18n.getLang && window.SVI18n.getLang()) || "en";
    return raw === "hi" || raw === "mr" ? raw : "en";
  }

  function t(key, vars) {
    return window.SVI18n ? window.SVI18n.t(key, vars) : key;
  }

  function locText(objOrStr, fallback = "") {
    if (!objOrStr) return fallback;
    if (typeof objOrStr === "string") return objOrStr;
    const lang = getLang();
    return objOrStr[lang] || objOrStr.en || fallback;
  }

  function getCachedKB() {
    try {
      const raw = localStorage.getItem(OFFLINE_KB_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.words)) {
          return { ...BUILTIN_OFFLINE_KB, ...parsed };
        }
      }
    } catch {}
    return BUILTIN_OFFLINE_KB;
  }

  function refreshOfflineKB() {
    if (window.SV_SIGNS_PAYLOAD && Array.isArray(window.SV_SIGNS_PAYLOAD.words)) {
      try {
        localStorage.setItem(
          OFFLINE_KB_KEY,
          JSON.stringify({ ...BUILTIN_OFFLINE_KB, ...window.SV_SIGNS_PAYLOAD })
        );
      } catch {}
      return;
    }
    if (navigator.onLine) {
      fetch("/api/signs")
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data && Array.isArray(data.words)) {
            try {
              localStorage.setItem(
                OFFLINE_KB_KEY,
                JSON.stringify({ ...BUILTIN_OFFLINE_KB, ...data })
              );
            } catch {}
          }
        })
        .catch(() => {});
    }
  }

  function getCachedRules() {
    try {
      const raw = localStorage.getItem(RULES_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.page_summaries && parsed.event_tips) return parsed;
      }
    } catch {}
    return {
      page_summaries: Object.fromEntries(
        Object.entries(BUILTIN_OFFLINE_KB.help).map(([k, v]) => [k, { sign_key: "HELLO", en: v, hi: v, mr: v }])
      ),
      walkthroughs: {},
      event_tips: {},
      sign_reply_map: {},
      quick_qa_rules: [],
    };
  }

  async function loadRulesFromJson() {
    try {
      const res = await fetch(RULES_URL, { cache: "no-cache" });
      if (res.ok) {
        const data = await res.json();
        if (data && data.page_summaries) {
          try {
            localStorage.setItem(RULES_CACHE_KEY, JSON.stringify(data));
          } catch {}
          return data;
        }
      }
    } catch {}
    return getCachedRules();
  }

  function sanitizeActionClient(action) {
    if (!action || typeof action !== "object") return null;
    if ("pose" in action || "poses" in action || "joints" in action || "keyframes" in action || "rHand" in action || "lHand" in action) {
      return null;
    }
    const type = String(action.type || "").trim();
    if (!ALLOWED_ACTIONS.has(type)) return null;

    const kb = getCachedKB();
    const allSigns = [
      ...(kb.words || []),
      ...(kb.alphabets || []),
      ...(kb.numbers || []),
      ...(kb.phrases || []),
      ...(kb.isl_signs || []),
    ];
    const signByKey = new Map(allSigns.map((s) => [String(s.key).toUpperCase(), s]));

    if (type === "open_page") {
      const page = String(action.page || "").trim().toLowerCase();
      if (!Object.prototype.hasOwnProperty.call(ALLOWED_PAGE_ROUTES, page)) return null;
      return { type: "open_page", page, path: ALLOWED_PAGE_ROUTES[page], requires_confirm: false };
    }
    if (type === "start_lesson") {
      const lid = String(action.lesson_id || "").trim().toLowerCase();
      if (!kb.lessons.some((l) => l.id === lid)) return null;
      return { type: "start_lesson", lesson_id: lid, requires_confirm: false };
    }
    if (type === "show_sign") {
      const skey = String(action.sign_key || "").trim().toUpperCase();
      const sign = signByKey.get(skey);
      if (!sign) return null;
      return {
        type: "show_sign",
        sign_key: skey,
        sign_language: sign.sign_language || "ASL",
        label: sign.label || skey,
        requires_confirm: false,
      };
    }
    if (type === "speak_phrase") {
      const phrase = String(action.phrase || "").trim().slice(0, 200);
      if (!phrase) return null;
      return { type: "speak_phrase", phrase, requires_confirm: false };
    }
    if (type === "add_favorite") {
      const skey = String(action.sign_key || "").trim().toUpperCase();
      const sign = signByKey.get(skey);
      if (!sign) return null;
      return {
        type: "add_favorite",
        sign_key: skey,
        category: sign.category || "word",
        label: sign.label || skey,
        requires_confirm: true,
      };
    }
    return null;
  }

  function matchFixedRuleReply(query, activePage, rules, isOfflineMode) {
    const kb = getCachedKB();
    const q = String(query || "").trim();
    const qLower = q.toLowerCase();
    const qUpper = q.toUpperCase();
    const lang = getLang();
    const allSigns = [...(kb.words || []), ...(kb.alphabets || []), ...(kb.numbers || []), ...(kb.phrases || []), ...(kb.isl_signs || [])];

    // 1. Fixed quick QA rules from assistant_rules.json (0 AI tokens, offline-ready)
    const qaList = Array.isArray(rules?.quick_qa_rules) ? rules.quick_qa_rules : [];
    for (const rule of qaList) {
      const patterns = Array.isArray(rule.patterns) ? rule.patterns : [];
      if (patterns.some((pat) => qLower.includes(String(pat).toLowerCase()))) {
        return {
          matched: true,
          answer: locText(rule, rule.en || ""),
          sign_key: rule.sign_key || null,
          actions: (Array.isArray(rule.actions) ? rule.actions : []).map(sanitizeActionClient).filter(Boolean),
          start_walkthrough: rule.start_walkthrough || null,
        };
      }
    }

    // 2. Direct page navigation requests
    if (/\b(open|go to|visit|show|take me)\b/i.test(qLower)) {
      if (qLower.includes("video")) {
        const s = rules?.page_summaries?.video_studio;
        return {
          matched: true,
          answer: locText(s, BUILTIN_OFFLINE_KB.help.video_studio),
          sign_key: s?.sign_key || "PLEASE",
          actions: [sanitizeActionClient({ type: "open_page", page: "video_studio" })].filter(Boolean),
        };
      }
      for (const pageKey of Object.keys(ALLOWED_PAGE_ROUTES)) {
        if (qLower.includes(pageKey.replace("_", " ")) || qLower.includes(pageKey) || (pageKey === "pictograms" && qLower.includes("emergency"))) {
          const s = rules?.page_summaries?.[pageKey];
          return {
            matched: true,
            answer: locText(s, BUILTIN_OFFLINE_KB.help[pageKey] || ""),
            sign_key: s?.sign_key || "HELLO",
            actions: [sanitizeActionClient({ type: "open_page", page: pageKey })].filter(Boolean),
          };
        }
      }
    }

    // 3. Known sign lookup (word / phrase / letter / number)
    let matchedSign = kb.words.find((s) => new RegExp(`\\b${s.key.replace(/\s+/g, "\\s+")}\\b`, "i").test(qUpper));
    if (!matchedSign) {
      const mLetter = q.match(/\b(?:letter|alphabet|character|number|digit|sign(?:\s+for)?)\s+['"]?([A-Za-z0-9])['"]?\b/i);
      const single = q.length === 1 ? qUpper : null;
      const tk = mLetter ? mLetter[1].toUpperCase() : single;
      if (tk) matchedSign = allSigns.find((s) => s.key.toUpperCase() === tk);
    }
    if (matchedSign) {
      const actions = [{ type: "show_sign", sign_key: matchedSign.key }];
      if (/\b(fav|favorite|favourite|star|save)\b/i.test(q)) {
        actions.push({ type: "add_favorite", sign_key: matchedSign.key });
      }
      const prefix = isOfflineMode ? `${t("ast_offline_notice")} ` : "";
      return {
        matched: true,
        answer: `${prefix}${matchedSign.label}: ${matchedSign.instruction}`,
        sign_key: matchedSign.key,
        actions: actions.map(sanitizeActionClient).filter(Boolean),
      };
    }

    // 4. Honest unverified sign / fingerspell fallback
    const mSignFor = q.match(/\b(?:how\s+(?:do\s+i|to)\s+sign|sign\s+for)\s+['"]?([A-Za-z0-9_-]{1,24})/i);
    if (mSignFor) {
      const term = mSignFor[1] || "";
      const clean = term.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
      return {
        matched: true,
        answer: `'${term}' is unverified/unavailable here.${clean ? ` Fingerspell: ${clean.split("").join("-")}.` : ""}`,
        sign_key: clean[0] || "HELP",
        actions: [],
      };
    }

    // 5. Lesson launch
    const mLesson = qLower.match(/\blesson\s*([1-4])\b/);
    if (mLesson || (qLower.includes("lesson") && qLower.includes("start"))) {
      const lid = mLesson ? `lesson-${mLesson[1]}` : "lesson-1";
      const lesson = kb.lessons.find((l) => l.id === lid);
      if (lesson) {
        return {
          matched: true,
          answer: `${lesson.title}: ${lesson.signs.join(", ")}`,
          sign_key: "EDUCATION",
          actions: [sanitizeActionClient({ type: "start_lesson", lesson_id: lesson.id })].filter(Boolean),
        };
      }
    }

    // 6. Offline / Guest catch-all
    if (lang && isOfflineMode) {
      const summary = rules?.page_summaries?.[activePage];
      const msg = locText(summary, BUILTIN_OFFLINE_KB.help[activePage] || BUILTIN_OFFLINE_KB.help.home);
      return {
        matched: false,
        answer: `${t("ast_offline_notice")} ${msg}`,
        sign_key: summary?.sign_key || "STOP",
        actions: [],
      };
    }

    return { matched: false };
  }

  function buildLocalGroundedReply(query, activePage, isOfflineMode) {
    const rules = getCachedRules();
    const res = matchFixedRuleReply(query, activePage, rules, isOfflineMode);
    if (res.matched || isOfflineMode) {
      const text = res.answer || `${t("ast_offline_notice")} ${BUILTIN_OFFLINE_KB.help[activePage] || BUILTIN_OFFLINE_KB.help.home}`;
      const plan = typeof window.SVPlanTextToSigns === "function"
        ? window.SVPlanTextToSigns(text, { signLanguage: "ASL", allowFingerspell: true, catalogPayload: getCachedKB() })
        : null;
      return { answer: text, sign_plan: plan, actions: res.actions || [] };
    }
    const pageHelp = locText(rules?.page_summaries?.[activePage], BUILTIN_OFFLINE_KB.help[activePage] || BUILTIN_OFFLINE_KB.help.home);
    const full = !window.SV_IS_AUTHENTICATED ? `${pageHelp} ${t("ast_guest_hint")}` : pageHelp;
    return {
      answer: full,
      sign_plan: typeof window.SVPlanTextToSigns === "function"
        ? window.SVPlanTextToSigns(full, { signLanguage: "ASL", allowFingerspell: true, catalogPayload: getCachedKB() })
        : null,
      actions: [],
    };
  }

  document.addEventListener("DOMContentLoaded", async () => {
    if (window.__svCompanionMounted) return;

    const root = document.getElementById("svFloatingAssistant");
    const toggleBtn = document.getElementById("svAssistantToggleBtn");
    const bubbleDot = document.getElementById("svCompanionBubbleDot");
    const card = document.getElementById("svAvatarCompanionCard");
    const header = document.getElementById("svAssistantHeader");
    const minBtn = document.getElementById("svAssistantMinBtn");
    const resetPosBtn = document.getElementById("svAssistantResetPosBtn");
    const quietBtn = document.getElementById("svCompanionQuietBtn");
    const soundBtn = document.getElementById("svCompanionSoundBtn");
    const offlineBadge = document.getElementById("svAssistantOfflineBadge");
    const pageLabel = document.getElementById("svAssistantPageLabel");
    const avatarWrap = document.getElementById("svAssistantAvatarWrap");
    const miniAvatarHost = document.getElementById("svAssistantMiniAvatar");
    const captionEl = document.getElementById("svCompanionCaption");
    const planLineEl = document.getElementById("svCompanionPlanLine");
    const feedbackUpBtn = document.getElementById("svFeedbackUpBtn");
    const feedbackDownBtn = document.getElementById("svFeedbackDownBtn");
    const feedbackWrongBtn = document.getElementById("svFeedbackWrongSignBtn");
    const dismissTipBtn = document.getElementById("svCompanionDismissTipBtn");
    const tipActionsEl = document.getElementById("svCompanionTipActions");
    const walkBarEl = document.getElementById("svCompanionWalkBar");
    const walkStepEl = document.getElementById("svCompanionWalkStep");
    const walkRepeatBtn = document.getElementById("svWalkRepeatBtn");
    const walkSkipBtn = document.getElementById("svWalkSkipBtn");
    const walkStopBtn = document.getElementById("svWalkStopBtn");
    const choicesEl = document.getElementById("svCompanionChoices");
    const micBtn = document.getElementById("svAssistantMicBtn");
    const signReplyBtn = document.getElementById("svCompanionSignReplyBtn");
    const typeToggleBtn = document.getElementById("svCompanionTypeToggleBtn");
    const typeRowEl = document.getElementById("svCompanionTypeRow");
    const form = document.getElementById("svAssistantForm");
    const inputEl = document.getElementById("svAssistantInput");
    const sendBtn = document.getElementById("svAssistantSendBtn");

    if (!root || !toggleBtn || !card || !miniAvatarHost || !captionEl) return;
    window.__svCompanionMounted = true;

    const activePage = String(window.SV_ACTIVE_PAGE || "home").toLowerCase() || "home";
    const isAuth = Boolean(window.SV_IS_AUTHENTICATED);

    const earlyEvents = [];
    let rules = getCachedRules();
    let rulesReady = true;
    window.__svCompanionReady = true;
    window.addEventListener("sv:companion-event", (ev) => {
      if (!ev?.detail?.type) return;
      if (!rulesReady) {
        earlyEvents.push(ev.detail);
      } else {
        handleCompanionEvent(ev.detail.type, ev.detail);
      }
    });

    refreshOfflineKB();

    function loadState() {
      try {
        const s = JSON.parse(localStorage.getItem(STATE_KEY) || "null");
        if (s && typeof s === "object") return s;
      } catch {}
      return {
        shrunk: window.innerWidth <= 768,
        quiet: false,
        autoSpeak: false,
        walkthrough: null,
        dismissedTips: [],
        lastTipAt: 0,
      };
    }

    const state = loadState();
    if (!Array.isArray(state.dismissedTips)) state.dismissedTips = [];
    const dismissedSet = new Set(state.dismissedTips);

    function persistState() {
      state.dismissedTips = Array.from(dismissedSet);
      try {
        localStorage.setItem(STATE_KEY, JSON.stringify(state));
      } catch {}
    }

    // Initialize SINGLE floating SignAvatarPlayer instance using user's chosen avatar
    let avatarPlayer = null;
    function getCompanionAvatar() {
      if (avatarPlayer) return avatarPlayer;
      if (!window.SignAvatarPlayer || !miniAvatarHost) return null;
      const kb = getCachedKB();
      const allSigns = [
        ...(kb.words || []),
        ...(kb.alphabets || []),
        ...(kb.numbers || []),
        ...(kb.phrases || []),
        ...(kb.isl_signs || []),
      ];
      avatarPlayer = new window.SignAvatarPlayer(miniAvatarHost, allSigns, {
        loopDemo: false,
        compactHud: true,
        avatarStyle: window.SV_USER_AVATAR || window.SVStorage?.getGuestSettings?.().avatar_style || "cyber",
      });
      avatarPlayer.onFinish = () => {
        if (pendingDeferredTip) {
          const nextTip = pendingDeferredTip;
          pendingDeferredTip = null;
          setTimeout(() => handleCompanionEvent(nextTip.type, nextTip.detail), 250);
        }
      };
      window.SVCompanionAvatarPlayer = avatarPlayer;
      return avatarPlayer;
    }

    let activeTipId = null;
    let activeTargetEl = null;
    let stepCleanupFn = null;
    let pendingDeferredTip = null;
    let isSending = false;
    let lastUserQueryAt = 0;
    let stuckTimer = null;
    let lastCaptionText = "";
    let lastSignPlan = null;
    let userExpandedInSession = false;

    function updateHeaderBadges() {
      if (pageLabel) {
        pageLabel.textContent = t(`ast_page_${activePage}`) || activePage;
      }
      const offline = !navigator.onLine;
      offlineBadge?.classList.toggle("d-none", !offline);
      if (quietBtn) {
        quietBtn.setAttribute("aria-pressed", state.quiet ? "true" : "false");
        quietBtn.classList.toggle("btn-warning", state.quiet);
        quietBtn.classList.toggle("text-dark", state.quiet);
        quietBtn.classList.toggle("btn-outline-light", !state.quiet);
        const icon = quietBtn.querySelector("i");
        if (icon) icon.className = state.quiet ? "bi bi-bell-slash-fill" : "bi bi-bell-slash";
      }
      if (soundBtn) {
        soundBtn.setAttribute("aria-pressed", state.autoSpeak ? "true" : "false");
        soundBtn.classList.toggle("btn-info", state.autoSpeak);
        soundBtn.classList.toggle("text-dark", state.autoSpeak);
        soundBtn.classList.toggle("btn-outline-info", !state.autoSpeak);
        const icon = soundBtn.querySelector("i");
        if (icon) icon.className = state.autoSpeak ? "bi bi-volume-up-fill" : "bi bi-volume-mute";
      }
    }

    function signOnCompanion(textOrKeys, forcedKey = null) {
      const av = getCompanionAvatar();
      if (!av) return;
      const chosen = window.SV_USER_AVATAR || window.SVStorage?.getGuestSettings?.().avatar_style;
      if (chosen && av.avatarStyle !== chosen) av.setAvatarStyle(chosen);

      const kb = getCachedKB();
      const allSigns = [...(kb.words || []), ...(kb.alphabets || []), ...(kb.numbers || []), ...(kb.phrases || []), ...(kb.isl_signs || [])];
      const validKeys = new Set(allSigns.map((s) => String(s.key).toUpperCase()));

      if (forcedKey && validKeys.has(String(forcedKey).toUpperCase())) {
        av.demonstrateSign(String(forcedKey).toUpperCase(), { loop: false, signLanguage: "ASL" });
      }
      if (typeof window.SVPlanTextToSigns === "function" && textOrKeys) {
        const plan = window.SVPlanTextToSigns(String(textOrKeys), { signLanguage: "ASL", allowFingerspell: true, catalogPayload: kb });
        lastSignPlan = plan;
        const safeTokens = (plan?.tokens || []).filter((tk) => tk && tk.supported && tk.sign_key && validKeys.has(String(tk.sign_key).toUpperCase()));
        if (!forcedKey && safeTokens.length) {
          av.lastPlan = { ...plan, tokens: safeTokens };
          av.loadSequence(safeTokens.slice(0, 6), { loop: false });
        }
        if (planLineEl && plan) {
          const signedTxt = (plan.signed || []).map((s) => s.sign_key).join(", ");
          const fsTxt = (plan.fingerspelled || []).map((f) => f.text).join(", ");
          if (signedTxt || fsTxt) {
            planLineEl.classList.remove("d-none");
            planLineEl.textContent = `${signedTxt ? `${t("plan_signed_lbl") || "Signed"}: ${signedTxt}` : ""}${fsTxt ? ` · ${t("plan_fs_short") || "FS"}: ${fsTxt}` : ""} · ${t("plan_short_grammar") || "Not full sign grammar"}`;
          } else if (forcedKey) {
            planLineEl.classList.remove("d-none");
            planLineEl.textContent = `${t("plan_signed_lbl") || "Signed"}: ${forcedKey}`;
          } else {
            planLineEl.classList.add("d-none");
          }
        }
      }
    }

    function presentMessage({ text, signKey = null, isTip = false, tipId = null, tipAction = null, actions = [], speak = true }) {
      const cleanText = String(text || "").trim();
      lastCaptionText = cleanText;
      captionEl.textContent = cleanText;

      if (isTip && tipId) {
        activeTipId = tipId;
        dismissTipBtn?.classList.remove("d-none");
        if (state.shrunk) bubbleDot?.classList.remove("d-none");
      } else {
        activeTipId = null;
        dismissTipBtn?.classList.add("d-none");
      }

      if (tipActionsEl) {
        tipActionsEl.textContent = "";
        if (tipAction) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "btn btn-sm btn-warning fw-semibold w-100 sv-companion-choice-btn";
          btn.textContent = locText(tipAction.label, "Fix Now");
          btn.addEventListener("click", () => runTipAction(tipAction, tipId));
          tipActionsEl.appendChild(btn);
          tipActionsEl.classList.remove("d-none");
        } else {
          tipActionsEl.classList.add("d-none");
        }
      }

      if (actions && actions.length) {
        renderActionChoices(actions);
      }

      signOnCompanion(cleanText, signKey);
      if (speak && state.autoSpeak && !state.quiet && cleanText) {
        window.SVVoiceAssistant?.speak(cleanText);
      }
      scheduleAvoidObstacles();
    }

    function renderDefaultChoices() {
      if (!choicesEl || state.walkthrough) return;
      choicesEl.textContent = "";

      const wtId = getDefaultWalkthroughForPage();
      const wt = rules?.walkthroughs?.[wtId];
      const guideBtn = document.createElement("button");
      guideBtn.type = "button";
      guideBtn.id = "svCompanionGuideBtn";
      guideBtn.className = "btn btn-sm btn-sv-primary sv-companion-choice-btn";
      guideBtn.textContent = wt ? locText(wt.title, t("ast_guide_me") || "Guide Me") : (t("ast_guide_me") || "Guide Me");
      guideBtn.addEventListener("click", () => startWalkthrough(wtId));
      choicesEl.appendChild(guideBtn);

      const helpBtn = document.createElement("button");
      helpBtn.type = "button";
      helpBtn.className = "btn btn-sm btn-sv-outline sv-companion-choice-btn";
      helpBtn.textContent = activePage === "pictograms"
        ? (t("ast_sug_offline") || "Offline Info")
        : (t("ast_quick_picto_btn") || "Emergency Cards");
      helpBtn.addEventListener("click", () => {
        if (activePage === "pictograms") {
          handleUserQuery("how does offline work");
        } else {
          executeAction({ type: "open_page", page: "pictograms" }, true);
        }
      });
      choicesEl.appendChild(helpBtn);
    }

    function renderActionChoices(rawActions) {
      if (!choicesEl) return;
      const safe = (rawActions || []).map(sanitizeActionClient).filter(Boolean);
      if (!safe.length) {
        renderDefaultChoices();
        return;
      }
      choicesEl.textContent = "";
      safe.forEach((act) => {
        if (act.requires_confirm) {
          const cBtn = document.createElement("button");
          cBtn.type = "button";
          cBtn.className = "btn btn-sm btn-warning sv-companion-choice-btn";
          cBtn.textContent = actionButtonLabel(act);
          cBtn.addEventListener("click", () => {
            executeAction(act, true);
            renderDefaultChoices();
          });

          const cancelBtn = document.createElement("button");
          cancelBtn.type = "button";
          cancelBtn.className = "btn btn-sm btn-outline-light sv-companion-choice-btn";
          cancelBtn.textContent = t("ast_cancel_btn") || "Cancel";
          cancelBtn.addEventListener("click", () => renderDefaultChoices());

          choicesEl.appendChild(cBtn);
          choicesEl.appendChild(cancelBtn);
        } else {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "btn btn-sm btn-sv-outline sv-companion-choice-btn";
          btn.textContent = actionButtonLabel(act);
          btn.addEventListener("click", () => executeAction(act, true));
          choicesEl.appendChild(btn);
        }
      });
    }

    function actionButtonLabel(action) {
      if (action.type === "open_page") return t("ast_act_open_page", { page: t(`ast_page_${action.page}`) || action.page });
      if (action.type === "start_lesson") return t("ast_act_start_lesson", { lesson: action.lesson_id });
      if (action.type === "show_sign") return t("ast_act_show_sign", { label: action.label });
      if (action.type === "speak_phrase") return t("ast_act_speak");
      if (action.type === "add_favorite") return t("ast_act_fav_confirm", { label: action.label });
      return action.type;
    }

    function executeAction(rawAction, confirmed = false) {
      const action = sanitizeActionClient(rawAction);
      if (!action) return false;
      if (action.type === "open_page") {
        window.location.href = action.path;
        return true;
      }
      if (action.type === "start_lesson") {
        if (typeof window.SVOpenLesson === "function") {
          window.SVOpenLesson(action.lesson_id);
        } else {
          window.location.href = `/learning?lesson=${encodeURIComponent(action.lesson_id)}`;
        }
        return true;
      }
      if (action.type === "show_sign") {
        signOnCompanion(action.label, action.sign_key);
        return true;
      }
      if (action.type === "speak_phrase") {
        window.SVVoiceAssistant?.speak(action.phrase);
        return true;
      }
      if (action.type === "add_favorite") {
        if (!confirmed) return false;
        window.SVStorage?.toggleFavorite(action.sign_key, action.category).then(() => {
          window.SVToast?.(t("ast_act_fav_done", { label: action.label }), "success");
        });
        return true;
      }
      return false;
    }

    function runTipAction(tipAction, tipId) {
      if (!tipAction) return;
      if (tipId) dismissedSet.add(tipId);
      activeTipId = null;
      dismissTipBtn?.classList.add("d-none");
      tipActionsEl?.classList.add("d-none");
      persistState();

      if (tipAction.type === "open_page") {
        executeAction({ type: "open_page", page: tipAction.page }, true);
        return;
      }
      if (tipAction.type === "start_lesson_or_open") {
        executeAction({ type: "start_lesson", lesson_id: tipAction.lesson_id || "lesson-1" }, true);
        return;
      }
      if (tipAction.type === "start_walkthrough") {
        const wtId = tipAction.walkthrough_id === "auto" ? getDefaultWalkthroughForPage() : tipAction.walkthrough_id;
        startWalkthrough(wtId);
        return;
      }
      if (tipAction.type === "trigger_slowmo_or_learn") {
        window.dispatchEvent(new CustomEvent("sv:trigger-slowmo"));
        getCompanionAvatar()?.toggleSlowMotion?.();
        return;
      }
      if (tipAction.type === "click_selector" || tipAction.type === "focus_selector") {
        const target = findFirstVisible(tipAction.selector);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "center" });
          if (tipAction.type === "click_selector") target.click();
          else target.focus({ preventScroll: false });
          return;
        }
        if (tipAction.fallback_page) {
          executeAction({ type: "open_page", page: tipAction.fallback_page }, true);
        }
      }
    }

    // ---------------------------------------------------------
    // WALKTHROUGH ENGINE (Step-by-step highlight + Skip / Repeat / Stop)
    // ---------------------------------------------------------
    function getDefaultWalkthroughForPage() {
      if (activePage === "translator") return "translator_speech_to_sign";
      if (activePage === "pictograms") return "emergency_picto";
      if (activePage === "video_studio") return "video_studio_create";
      return "learn_first_sign";
    }

    function clearHighlightAndListener() {
      if (activeTargetEl) {
        activeTargetEl.classList.remove("sv-walkthrough-highlight");
        activeTargetEl = null;
      }
      if (typeof stepCleanupFn === "function") {
        stepCleanupFn();
        stepCleanupFn = null;
      }
    }

    function findFirstVisible(selectorStr) {
      if (!selectorStr) return null;
      const parts = String(selectorStr).split(",").map((s) => s.trim()).filter(Boolean);
      for (const sel of parts) {
        try {
          const matches = document.querySelectorAll(sel);
          for (const el of matches) {
            if (!el || root.contains(el)) continue;
            const st = window.getComputedStyle(el);
            if (st.display === "none" || st.visibility === "hidden") continue;
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) return el;
          }
        } catch {}
      }
      return null;
    }

    function startWalkthrough(wtId) {
      const chosenId = wtId === "auto" ? getDefaultWalkthroughForPage() : wtId;
      const wt = rules?.walkthroughs?.[chosenId];
      if (!wt || !Array.isArray(wt.steps) || !wt.steps.length) return false;
      clearHighlightAndListener();
      let stepIdx = 0;
      const s0 = wt.steps[0];
      if (s0.page && s0.page.startsWith("any_except:")) {
        const excluded = s0.page.split(":")[1];
        if (activePage === excluded && wt.steps.length > 1) stepIdx = 1;
      }
      state.walkthrough = { id: chosenId, stepIndex: stepIdx };
      if (state.shrunk) setShrunkState(false);
      persistState();
      runCurrentWalkthroughStep();
      return true;
    }

    function stopWalkthrough(announce = true) {
      clearHighlightAndListener();
      state.walkthrough = null;
      persistState();
      walkBarEl?.classList.add("d-none");
      renderDefaultChoices();
      if (announce) showPageSummary(false);
      scheduleAvoidObstacles();
    }

    function advanceWalkthroughStep() {
      if (!state.walkthrough) return;
      const wt = rules?.walkthroughs?.[state.walkthrough.id];
      if (!wt) return stopWalkthrough(false);
      const nextIdx = state.walkthrough.stepIndex + 1;
      clearHighlightAndListener();
      if (nextIdx >= wt.steps.length) {
        const done = wt.complete || { en: "Walkthrough complete!", sign_key: "THANK YOU" };
        state.walkthrough = null;
        persistState();
        walkBarEl?.classList.add("d-none");
        renderDefaultChoices();
        presentMessage({ text: locText(done, "Done!"), signKey: done.sign_key || "THANK YOU" });
        return;
      }
      state.walkthrough.stepIndex = nextIdx;
      persistState();
      runCurrentWalkthroughStep();
    }

    function runCurrentWalkthroughStep() {
      if (!state.walkthrough) {
        walkBarEl?.classList.add("d-none");
        return;
      }
      const wt = rules?.walkthroughs?.[state.walkthrough.id];
      if (!wt || !Array.isArray(wt.steps)) return stopWalkthrough(false);

      let idx = state.walkthrough.stepIndex;
      let step = wt.steps[idx];
      if (!step) return stopWalkthrough(false);

      // Auto-skip navigation step if already on the target page
      if (step.page && step.page.startsWith("any_except:") && activePage === step.page.split(":")[1]) {
        idx += 1;
        state.walkthrough.stepIndex = idx;
        persistState();
        step = wt.steps[idx];
        if (!step) return advanceWalkthroughStep();
      }

      // If current page differs from step's page, bring user cleanly to step 0 nav link
      if (step.page && !step.page.startsWith("any_except:") && activePage !== step.page) {
        state.walkthrough.stepIndex = 0;
        persistState();
        step = wt.steps[0];
      }

      walkBarEl?.classList.remove("d-none");
      if (walkStepEl) walkStepEl.textContent = `${idx + 1} / ${wt.steps.length}`;
      if (choicesEl) choicesEl.textContent = "";

      clearHighlightAndListener();
      const target = findFirstVisible(step.selector);
      if (target) {
        activeTargetEl = target;
        target.classList.add("sv-walkthrough-highlight");
        try {
          target.scrollIntoView({ behavior: "smooth", block: "center" });
        } catch {}

        const waitSpec = step.wait_for || { event: "click" };
        const handler = () => {
          if (waitSpec.event === "input") {
            const minLen = waitSpec.min_length || 2;
            if ((target.value || "").trim().length < minLen) return;
          }
          setTimeout(() => advanceWalkthroughStep(), 180);
        };
        const evtName = waitSpec.event === "input" ? "input" : "click";
        if (waitSpec.event !== "navigate") {
          target.addEventListener(evtName, handler);
          stepCleanupFn = () => target.removeEventListener(evtName, handler);
        }
      } else {
        activeTargetEl = null;
      }

      presentMessage({ text: locText(step.caption), signKey: step.sign_key || "HELP" });
      scheduleAvoidObstacles(false);
    }

    window.addEventListener("sv:learning-rendered", () => {
      if (state.walkthrough && !activeTargetEl) {
        runCurrentWalkthroughStep();
      }
    });

    walkRepeatBtn?.addEventListener("click", () => {
      if (state.walkthrough) runCurrentWalkthroughStep();
    });
    walkSkipBtn?.addEventListener("click", () => advanceWalkthroughStep());
    walkStopBtn?.addEventListener("click", () => stopWalkthrough(true));

    // ---------------------------------------------------------
    // COLLISION AVOIDANCE & BESIDE-TARGET PLACEMENT
    // ---------------------------------------------------------
    function rectsOverlap(a, b, margin = 8) {
      return !(
        a.right + margin <= b.left ||
        a.left - margin >= b.right ||
        a.bottom + margin <= b.top ||
        a.top - margin >= b.bottom
      );
    }

    function getVisibleProtectedRects() {
      const rects = [];
      document.querySelectorAll(PROTECTED_SELECTORS).forEach((el) => {
        if (!el || root.contains(el)) return;
        const st = window.getComputedStyle(el);
        if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return;
        if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) return;
        rects.push(r);
      });
      return rects;
    }

    function applyXY(x, y) {
      const rect = root.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const w = rect.width || (state.shrunk ? 132 : 300);
      const h = rect.height || (state.shrunk ? 46 : 330);
      const nav = document.querySelector(".sv-navbar");
      const navBottom = nav ? Math.max(0, nav.getBoundingClientRect().bottom) : 0;

      const clampedX = Math.max(8, Math.min(vw - w - 8, x));
      const clampedY = Math.max(navBottom + 8, Math.min(vh - h - 8, y));
      root.style.left = `${Math.round(clampedX)}px`;
      root.style.top = `${Math.round(clampedY)}px`;
      root.style.right = "auto";
      root.style.bottom = "auto";
      return { left: clampedX, top: clampedY, right: clampedX + w, bottom: clampedY + h, width: w, height: h };
    }

    function findClearVerticalBands(obstacles, cx, w, minTop, maxBottom, margin = 8) {
      const blocked = [];
      for (const obs of obstacles) {
        if (obs.right + margin <= cx || obs.left - margin >= cx + w) continue;
        const tVal = Math.max(minTop, Math.floor(obs.top - margin));
        const bVal = Math.min(maxBottom, Math.ceil(obs.bottom + margin));
        if (bVal > tVal) blocked.push([tVal, bVal]);
      }
      blocked.sort((a, b) => a[0] - b[0]);
      const merged = [];
      for (const iv of blocked) {
        if (!merged.length || iv[0] > merged[merged.length - 1][1]) merged.push([iv[0], iv[1]]);
        else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], iv[1]);
      }
      const free = [];
      let cursor = minTop;
      for (const [bt, bb] of merged) {
        if (bt > cursor) free.push({ top: cursor, bottom: bt, height: bt - cursor });
        cursor = Math.max(cursor, bb);
      }
      if (maxBottom > cursor) free.push({ top: cursor, bottom: maxBottom, height: maxBottom - cursor });
      return free;
    }

    function avoidObstacles(allowAutoCompact = true) {
      if (!state.shrunk) {
        card.classList.remove("is-compact");
        card.style.maxHeight = "";
      }

      const rect = root.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const w = Math.min(rect.width || (state.shrunk ? 132 : 318), vw - 16);
      const h = rect.height || (state.shrunk ? 46 : 330);
      const nav = document.querySelector(".sv-navbar");
      const navBottom = nav ? Math.max(0, nav.getBoundingClientRect().bottom) : 0;
      const minTop = Math.round(navBottom + 8);
      const maxBottom = Math.max(minTop + 50, vh - 8);

      const obstacles = getVisibleProtectedRects();
      if (activeTargetEl) {
        const tr = activeTargetEl.getBoundingClientRect();
        if (tr.width > 0 && tr.height > 0) obstacles.push(tr);
      }
      const hitsAny = (box) => obstacles.some((obs) => rectsOverlap(box, obs, 6));

      // If walkthrough target is highlighted, try placing companion cleanly beside it first!
      if (activeTargetEl && !state.shrunk) {
        const tr = activeTargetEl.getBoundingClientRect();
        const targetCandidates = [
          [tr.right + 14, Math.min(maxBottom - h, Math.max(minTop, tr.top))],
          [tr.left - w - 14, Math.min(maxBottom - h, Math.max(minTop, tr.top))],
          [Math.min(vw - w - 12, Math.max(8, tr.left)), tr.top - h - 14],
          [Math.min(vw - w - 12, Math.max(8, tr.left)), tr.bottom + 14],
          [vw - w - 12, minTop],
          [12, minTop],
          [vw - w - 12, maxBottom - h],
        ];
        for (const [tx, ty] of targetCandidates) {
          const cx = Math.max(8, Math.min(vw - w - 8, tx));
          const cy = Math.max(minTop, Math.min(maxBottom - h, ty));
          const box = { left: cx, top: cy, right: cx + w, bottom: cy + h };
          if (box.top >= minTop - 1 && box.bottom <= maxBottom + 1 && !hitsAny(box)) {
            applyXY(cx, cy);
            return;
          }
        }
      }

      const curX = root.style.left ? parseFloat(root.style.left) : vw - w - 14;
      const curY = root.style.top ? parseFloat(root.style.top) : vh - h - 14;
      const clampedX = Math.max(8, Math.min(vw - w - 8, curX));
      const clampedY = Math.max(minTop, Math.min(Math.max(minTop, maxBottom - h), curY));
      const curBox = { left: clampedX, top: clampedY, right: clampedX + w, bottom: clampedY + h };
      if (!activeTargetEl && curBox.top >= minTop - 1 && curBox.bottom <= maxBottom + 1 && !hitsAny(curBox)) {
        applyXY(clampedX, clampedY);
        return;
      }

      const cornerCandidates = [
        [vw - w - 12, vh - h - 12],
        [12, vh - h - 12],
        [vw - w - 12, minTop],
        [12, minTop],
        [vw - w - 12, Math.max(minTop, (vh - h) / 2)],
        [12, Math.max(minTop, (vh - h) / 2)],
      ];
      for (const [cx, cy] of cornerCandidates) {
        const candX = Math.max(8, Math.min(vw - w - 8, cx));
        const candY = Math.max(minTop, Math.min(Math.max(minTop, maxBottom - h), cy));
        const box = { left: candX, top: candY, right: candX + w, bottom: candY + h };
        if (box.top >= minTop - 1 && box.bottom <= maxBottom + 1 && !hitsAny(box)) {
          applyXY(candX, candY);
          return;
        }
      }

      const rightX = Math.max(8, vw - w - 12);
      const leftX = 12;
      const midX = Math.max(8, Math.round((vw - w) / 2));
      const xList = Math.abs(rightX - leftX) < 16 ? [midX] : [rightX, leftX, midX];
      let best = null;
      for (const cx of xList) {
        for (const band of findClearVerticalBands(obstacles, cx, w, minTop, maxBottom, 8)) {
          const score = band.height + (band.bottom >= maxBottom - 20 ? 18 : 0);
          if (!best || score > best.score) best = { cx, band, score };
        }
      }

      if (best && best.band.height > 0) {
        if (!state.shrunk && best.band.height < h + 4) {
          card.classList.add("is-compact");
          card.style.maxHeight = `${Math.max(96, Math.floor(best.band.height - 2))}px`;
        }
        const finalRect = root.getBoundingClientRect();
        const placedH = Math.min(finalRect.height || h, Math.floor(best.band.height));
        const placedY = best.band.bottom >= maxBottom - 20
          ? Math.max(best.band.top, best.band.bottom - placedH)
          : best.band.top;
        const placedBox = { left: best.cx, top: placedY, right: best.cx + w, bottom: placedY + placedH };
        if (!state.shrunk && (best.band.height < 140 || hitsAny(placedBox)) && allowAutoCompact) {
          setShrunkState(true, false);
          avoidObstacles(false);
          return;
        }
        if (!hitsAny(placedBox)) {
          applyXY(best.cx, placedY);
          return;
        }
        // Try strictly forcing compact height inside the band so it never collides
        if (!state.shrunk && best.band.height >= 120) {
          card.classList.add("is-compact");
          card.style.maxHeight = `${Math.floor(best.band.height - 2)}px`;
          applyXY(best.cx, best.band.top);
          return;
        }
      }

      if (!state.shrunk && allowAutoCompact && !userExpandedInSession) {
        setShrunkState(true, false);
        avoidObstacles(false);
        return;
      }
      applyXY(clampedX, clampedY);
    }

    let avoidRaf = null;
    function scheduleAvoidObstacles(allowAutoCompact = true) {
      if (avoidRaf) cancelAnimationFrame(avoidRaf);
      avoidRaf = requestAnimationFrame(() => avoidObstacles(allowAutoCompact && !userExpandedInSession));
    }

    function setShrunkState(shrunk, persist = true) {
      state.shrunk = Boolean(shrunk);
      card.classList.toggle("d-none", state.shrunk);
      toggleBtn.classList.toggle("d-none", !state.shrunk);
      toggleBtn.setAttribute("aria-expanded", state.shrunk ? "false" : "true");
      if (!state.shrunk) bubbleDot?.classList.add("d-none");
      if (persist) persistState();
      if (!state.shrunk) getCompanionAvatar();
      scheduleAvoidObstacles(Boolean(shrunk));
    }

    function restoreSavedPosition() {
      try {
        const saved = JSON.parse(localStorage.getItem(POS_KEY) || "null");
        if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
          applyXY(saved.x, saved.y);
        }
      } catch {}
      avoidObstacles();
      scheduleAvoidObstacles();
    }

    function savePosition(x, y) {
      try {
        localStorage.setItem(POS_KEY, JSON.stringify({ x: Math.round(x), y: Math.round(y) }));
      } catch {}
    }

    toggleBtn.addEventListener("click", () => {
      userExpandedInSession = true;
      setShrunkState(false, true);
      if (lastCaptionText) signOnCompanion(lastCaptionText);
    });
    minBtn?.addEventListener("click", () => {
      userExpandedInSession = false;
      setShrunkState(true, true);
      toggleBtn.focus({ preventScroll: true });
    });

    card.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!typeRowEl?.classList.contains("d-none")) {
          typeRowEl.classList.add("d-none");
          typeToggleBtn?.setAttribute("aria-expanded", "false");
          return;
        }
        userExpandedInSession = false;
        setShrunkState(true, true);
        toggleBtn.focus({ preventScroll: true });
      }
    });

    resetPosBtn?.addEventListener("click", () => {
      try { localStorage.removeItem(POS_KEY); } catch {}
      root.style.left = "";
      root.style.top = "";
      root.style.right = "18px";
      root.style.bottom = "18px";
      avoidObstacles();
      scheduleAvoidObstacles();
    });

    quietBtn?.addEventListener("click", () => {
      state.quiet = !state.quiet;
      persistState();
      updateHeaderBadges();
      if (state.quiet) {
        window.SVVoiceAssistant?.stop();
        activeTipId = null;
        dismissTipBtn?.classList.add("d-none");
        tipActionsEl?.classList.add("d-none");
        captionEl.textContent = t("ast_quiet_on") || "Quiet mode on. I will stay silent until you tap.";
      } else {
        showPageSummary(false);
      }
    });

    soundBtn?.addEventListener("click", () => {
      state.autoSpeak = !state.autoSpeak;
      persistState();
      updateHeaderBadges();
      if (state.autoSpeak && lastCaptionText) {
        window.SVVoiceAssistant?.speak(lastCaptionText);
      } else if (!state.autoSpeak) {
        window.SVVoiceAssistant?.stop();
      }
    });

    dismissTipBtn?.addEventListener("click", () => {
      if (activeTipId) {
        dismissedSet.add(activeTipId);
        activeTipId = null;
        persistState();
      }
      dismissTipBtn.classList.add("d-none");
      tipActionsEl?.classList.add("d-none");
      showPageSummary(false);
    });

    avatarWrap?.addEventListener("click", () => {
      if (lastCaptionText) signOnCompanion(lastCaptionText);
      if (state.autoSpeak && lastCaptionText) window.SVVoiceAssistant?.speak(lastCaptionText);
    });

    function submitCompanionFeedback(rating) {
      const signKeys = (lastSignPlan?.sign_keys || []);
      window.SVSubmitFeedback?.({
        targetType: "assistant_reply",
        rating,
        targetRef: activePage,
        signKey: signKeys[0] || "",
        signLanguage: lastSignPlan?.sign_language || "ASL",
        sourceText: lastCaptionText || "",
      });
    }
    feedbackUpBtn?.addEventListener("click", () => submitCompanionFeedback("up"));
    feedbackDownBtn?.addEventListener("click", () => submitCompanionFeedback("down"));
    feedbackWrongBtn?.addEventListener("click", () => submitCompanionFeedback("wrong_sign"));

    // Pointer + Arrow-key Dragging
    if (header) {
      let dragging = false;
      let startMouse = { x: 0, y: 0 };
      let startBox = { x: 0, y: 0 };

      header.addEventListener("pointerdown", (e) => {
        if (e.target.closest("button")) return;
        dragging = true;
        const r = root.getBoundingClientRect();
        startMouse = { x: e.clientX, y: e.clientY };
        startBox = { x: r.left, y: r.top };
        try { header.setPointerCapture(e.pointerId); } catch {}
      });

      header.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        applyXY(startBox.x + (e.clientX - startMouse.x), startBox.y + (e.clientY - startMouse.y));
      });

      const endDrag = (e) => {
        if (!dragging) return;
        dragging = false;
        try { header.releasePointerCapture(e.pointerId); } catch {}
        avoidObstacles();
        const r = root.getBoundingClientRect();
        savePosition(r.left, r.top);
      };
      header.addEventListener("pointerup", endDrag);
      header.addEventListener("pointercancel", endDrag);

      header.addEventListener("keydown", (e) => {
        const step = 16;
        const r = root.getBoundingClientRect();
        let dx = 0;
        let dy = 0;
        if (e.key === "ArrowLeft") dx = -step;
        else if (e.key === "ArrowRight") dx = step;
        else if (e.key === "ArrowUp") dy = -step;
        else if (e.key === "ArrowDown") dy = step;
        else return;
        e.preventDefault();
        const placed = applyXY(r.left + dx, r.top + dy);
        avoidObstacles();
        const after = root.getBoundingClientRect();
        savePosition(after.left || placed.left, after.top || placed.top);
      });
    }

    window.addEventListener("resize", scheduleAvoidObstacles);
    window.addEventListener("scroll", scheduleAvoidObstacles, { passive: true });
    document.addEventListener("shown.bs.modal", scheduleAvoidObstacles);
    document.addEventListener("hidden.bs.modal", scheduleAvoidObstacles);
    document.addEventListener("focusin", (e) => {
      if (e.target && !root.contains(e.target)) scheduleAvoidObstacles();
    });

    // ---------------------------------------------------------
    // PROACTIVE EVENT ENGINE (One tip at a time, Cooldown, Quiet, Never interrupt active sign)
    // ---------------------------------------------------------
    function handleCompanionEvent(eventType, detail = {}) {
      if (!eventType || state.quiet || !rulesReady) return false;
      if (Date.now() - lastUserQueryAt < TIP_COOLDOWN_MS) return false;
      const tip = rules?.event_tips?.[eventType];
      if (!tip) return false;
      if (dismissedSet.has(tip.id || eventType)) return false;

      const isProblem = tip.priority === "problem";
      const now = Date.now();
      const cooldownOk = eventType === "unfinished_lesson" && !activeTipId
        ? true
        : now - (state.lastTipAt || 0) >= TIP_COOLDOWN_MS;
      if (!isProblem && !cooldownOk) {
        return false;
      }
      if (!isProblem && state.walkthrough) {
        return false;
      }
      if (!isProblem && avatarPlayer && avatarPlayer.playing) {
        pendingDeferredTip = { type: eventType, detail };
        return false;
      }

      state.lastTipAt = now;
      persistState();
      const text = locText(tip.caption);
      presentMessage({
        text,
        signKey: tip.sign_key || "HELP",
        isTip: true,
        tipId: tip.id || eventType,
        tipAction: tip.action || null,
        speak: true,
      });
      return true;
    }

    window.addEventListener("online", updateHeaderBadges);
    window.addEventListener("offline", () => {
      updateHeaderBadges();
      handleCompanionEvent("offline", {});
    });

    function resetStuckDetector() {
      if (stuckTimer) clearTimeout(stuckTimer);
      const delayMs = Number(window.SV_COMPANION_STUCK_MS) > 0 ? Number(window.SV_COMPANION_STUCK_MS) : 40000;
      if (!["translator", "learning", "pictograms", "video_studio", "dashboard"].includes(activePage)) return;
      stuckTimer = setTimeout(() => {
        handleCompanionEvent("user_stuck", { page: activePage });
      }, delayMs);
    }
    ["click", "keydown", "input"].forEach((evt) => {
      document.addEventListener(evt, resetStuckDetector, { passive: true });
    });
    resetStuckDetector();

    // ---------------------------------------------------------
    // USER REPLIES: TAP CHOICES, VOICE, CAMERA SIGN, OPTIONAL TYPE -> FIXED RULES -> AI FALLBACK
    // ---------------------------------------------------------
    function handleCameraSign(signKey) {
      const cleanKey = String(signKey || "").trim().toUpperCase();
      if (!cleanKey) return false;
      const entry = rules?.sign_reply_map?.[cleanKey];
      const msgText = entry ? locText(entry, cleanKey) : `${t("plan_signed_lbl") || "Signed"}: ${cleanKey}`;

      if (entry?.intent === "confirm_or_next") {
        if (state.walkthrough) {
          advanceWalkthroughStep();
          return true;
        }
        const activeBtn = tipActionsEl?.querySelector("button");
        if (activeBtn) {
          activeBtn.click();
          return true;
        }
      } else if (entry?.intent === "dismiss_tip") {
        if (activeTipId) dismissedSet.add(activeTipId);
        activeTipId = null;
        dismissTipBtn?.classList.add("d-none");
        tipActionsEl?.classList.add("d-none");
        persistState();
      } else if (entry?.intent === "start_walkthrough") {
        presentMessage({ text: msgText, signKey: entry.sign_key || cleanKey });
        startWalkthrough("auto");
        return true;
      } else if (entry?.intent === "repeat_step") {
        if (state.walkthrough) runCurrentWalkthroughStep();
        else if (lastCaptionText) signOnCompanion(lastCaptionText);
        return true;
      } else if (entry?.intent === "skip_step") {
        if (state.walkthrough) advanceWalkthroughStep();
        return true;
      } else if (entry?.intent === "stop_or_quiet") {
        if (state.walkthrough) stopWalkthrough(false);
      } else if (entry?.intent === "open_learning") {
        executeAction({ type: "open_page", page: "learning" }, true);
        return true;
      } else if (entry?.intent === "open_pictograms_emergency") {
        executeAction({ type: "open_page", page: "pictograms" }, true);
        return true;
      }

      presentMessage({ text: msgText, signKey: entry?.sign_key || cleanKey });
      return true;
    }

    window.addEventListener("sv:camera-sign-detected", (ev) => {
      if (ev?.detail?.key) {
        handleCameraSign(ev.detail.key);
      }
    });

    signReplyBtn?.addEventListener("click", () => {
      const activeCam = document.querySelector("#signVideo")?.srcObject || document.querySelector("#practiceVideo")?.srcObject;
      if (activeCam) {
        presentMessage({
          text: t("ast_sign_listening") || "Camera active! Hold 1 (Yes), 2 (Guide), S (Dismiss), or 5 (Stop).",
          signKey: "HELLO",
        });
        return;
      }
      // Show large camera-supported sign reply chips cleanly & explain camera option
      presentMessage({
        text: t("ast_sign_prompt") || "Tap a quick sign reply or open Live Translator camera.",
        signKey: "HELLO",
      });
      if (!choicesEl) return;
      choicesEl.textContent = "";
      [
        { key: "1", label: "1 · Yes" },
        { key: "2", label: "2 · Guide" },
        { key: "S", label: "S · Dismiss" },
        { key: "W", label: "W · Water" },
      ].forEach((opt) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn btn-sm btn-outline-info sv-companion-choice-btn";
        b.textContent = opt.label;
        b.addEventListener("click", () => handleCameraSign(opt.key));
        choicesEl.appendChild(b);
      });
    });

    typeToggleBtn?.addEventListener("click", () => {
      if (!typeRowEl) return;
      const opening = typeRowEl.classList.contains("d-none");
      typeRowEl.classList.toggle("d-none", !opening);
      typeToggleBtn.setAttribute("aria-expanded", opening ? "true" : "false");
      if (opening && inputEl) inputEl.focus({ preventScroll: true });
      scheduleAvoidObstacles();
    });

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    micBtn?.addEventListener("click", () => {
      if (!SpeechRec) {
        handleCompanionEvent("mic_blocked", { reason: "unsupported" });
        window.SVToast?.(t("trans_mic_unavail"), "warning");
        return;
      }
      const rec = new SpeechRec();
      rec.lang = window.SVI18n ? window.SVI18n.getSpeechLocale() : "en-US";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (evt) => {
        const transcript = evt.results?.[0]?.[0]?.transcript?.trim() || "";
        if (transcript) handleUserQuery(transcript);
      };
      rec.onerror = (evt) => {
        if (evt.error === "not-allowed" || evt.error === "audio-capture") {
          handleCompanionEvent("mic_blocked", { reason: evt.error });
        } else {
          window.SVToast?.(t("msg_mic_no_speech"), "warning");
        }
      };
      try {
        rec.start();
      } catch {}
    });

    async function handleUserQuery(rawText) {
      const query = String(rawText || "").trim();
      if (!query || isSending) return;
      isSending = true;
      lastUserQueryAt = Date.now();
      pendingDeferredTip = null;
      if (sendBtn) sendBtn.disabled = true;
      if (inputEl) inputEl.value = "";

      try {
        // 1. Fixed offline rules & cached sign dictionary FIRST (0 tokens!)
        const ruleRes = matchFixedRuleReply(query, activePage, rules, !navigator.onLine);
        if (ruleRes.matched) {
          presentMessage({
            text: ruleRes.answer,
            signKey: ruleRes.sign_key || null,
            actions: ruleRes.actions || [],
          });
          if (ruleRes.start_walkthrough) {
            startWalkthrough(ruleRes.start_walkthrough);
          }
          return;
        }

        // 2. Offline or guest: stay offline/cached (never fabricate, never hit paid AI)
        if (!navigator.onLine || !isAuth) {
          const localRes = buildLocalGroundedReply(query, activePage, !navigator.onLine);
          presentMessage({
            text: localRes.answer,
            actions: localRes.actions || [],
          });
          return;
        }

        // 3. Call /api/assistant/chat ONLY for what fixed rules cannot answer
        const res = await window.SVFetch("/api/assistant/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query, page: activePage, stream: true }),
        });

        if (!res.ok) {
          let errText = t("dash_tok_empty_alert");
          try {
            const d = await res.json();
            if (d.error) errText = d.error;
          } catch {}
          if (res.status === 402) {
            handleCompanionEvent("low_tokens", { balance: 0 });
          } else {
            presentMessage({ text: errText, signKey: "STOP" });
          }
          return;
        }

        if (res.body && res.body.getReader) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let streamed = "";
          let finalData = null;

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";
            for (const ln of lines) {
              if (!ln.startsWith("data:")) continue;
              try {
                const evt = JSON.parse(ln.slice(5).trim());
                if (evt.event === "chunk") {
                  streamed += evt.text;
                  captionEl.textContent = streamed;
                } else if (evt.event === "replace") {
                  streamed = evt.text;
                  captionEl.textContent = streamed;
                } else if (evt.event === "error") {
                  streamed = evt.error || t("ast_offline_notice");
                  captionEl.textContent = streamed;
                } else if (evt.event === "done") {
                  finalData = evt;
                }
              } catch {}
            }
          }

          const finalAnswer = (finalData && finalData.answer) || streamed;
          const actions = (finalData && Array.isArray(finalData.actions) ? finalData.actions : [])
            .map(sanitizeActionClient)
            .filter(Boolean);
          const signAct = actions.find((a) => a.type === "show_sign");
          presentMessage({
            text: finalAnswer,
            signKey: signAct ? signAct.sign_key : null,
            actions,
          });
        }
      } catch {
        const offlineRes = buildLocalGroundedReply(query, activePage, true);
        presentMessage({ text: offlineRes.answer, actions: offlineRes.actions || [] });
      } finally {
        isSending = false;
        if (sendBtn) sendBtn.disabled = false;
        if (typeRowEl && !typeRowEl.classList.contains("d-none")) {
          typeRowEl.classList.add("d-none");
          typeToggleBtn?.setAttribute("aria-expanded", "false");
        }
      }
    }

    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      handleUserQuery(inputEl?.value || "");
    });

    function showPageSummary(shouldSpeak = false) {
      const summary = rules?.page_summaries?.[activePage];
      const text = locText(summary, BUILTIN_OFFLINE_KB.help[activePage] || BUILTIN_OFFLINE_KB.help.home);
      presentMessage({
        text,
        signKey: summary?.sign_key || "HELLO",
        speak: shouldSpeak,
      });
      renderDefaultChoices();
    }

    // Public safe API for integration & tests
    window.SVAssistant = {
      ALLOWED_ACTIONS: Array.from(ALLOWED_ACTIONS),
      executeAction: (act, confirmed = false) => executeAction(act, confirmed),
      sanitizeAction: sanitizeActionClient,
      buildOfflineReply: (q) => buildLocalGroundedReply(q, activePage, true),
      open: () => setShrunkState(false, true),
      minimize: () => setShrunkState(true, true),
      setQuietMode: (q) => {
        state.quiet = Boolean(q);
        persistState();
        updateHeaderBadges();
        return state.quiet;
      },
      triggerEvent: (name, detail = {}) => handleCompanionEvent(name, detail),
      startWalkthrough: (id = "auto") => startWalkthrough(id),
      stopWalkthrough: () => stopWalkthrough(true),
      skipStep: () => advanceWalkthroughStep(),
      repeatStep: () => (state.walkthrough ? runCurrentWalkthroughStep() : null),
      handleCameraSign: (key) => handleCameraSign(key),
      resetTips: () => {
        dismissedSet.clear();
        state.lastTipAt = 0;
        persistState();
      },
      getState: () => ({
        page: activePage,
        shrunk: state.shrunk,
        quiet: state.quiet,
        autoSpeak: state.autoSpeak,
        avatarStyle: getCompanionAvatar()?.avatarStyle || "cyber",
        walkthrough: state.walkthrough,
        activeTipId,
        dismissedTips: Array.from(dismissedSet),
        lastCaptionText,
      }),
    };

    window.SVI18n && window.SVI18n.onChange(() => {
      updateHeaderBadges();
      if (state.walkthrough) {
        runCurrentWalkthroughStep();
      } else if (activeTipId && rules?.event_tips?.[activeTipId]) {
        const tip = rules.event_tips[activeTipId];
        presentMessage({
          text: locText(tip.caption),
          signKey: tip.sign_key,
          isTip: true,
          tipId: tip.id,
          tipAction: tip.action,
          speak: false,
        });
      } else {
        showPageSummary(false);
      }
    });

    updateHeaderBadges();
    setShrunkState(Boolean(state.shrunk), false);

    if (state.walkthrough) {
      runCurrentWalkthroughStep();
    } else {
      showPageSummary(false);
    }

    // Proactive initial page checks (respecting Quiet mode, cooldown, dismissal)
    if (!navigator.onLine) {
      setTimeout(() => handleCompanionEvent("offline", {}), 400);
    } else if (!isAuth && ["dashboard", "video_studio"].includes(activePage)) {
      setTimeout(() => handleCompanionEvent("not_signed_in", {}), 600);
    }

    restoreSavedPosition();

    // Replay any page telemetry queued before rules finished loading (deduplicated)
    const queued = Array.isArray(window.__svQueuedCompanionEvents) ? window.__svQueuedCompanionEvents.splice(0) : [];
    const seenEarly = new Set();
    for (const ev of [...queued, ...earlyEvents]) {
      if (ev?.type && !seenEarly.has(ev.type)) {
        seenEarly.add(ev.type);
        handleCompanionEvent(ev.type, ev);
      }
    }

    if ("ResizeObserver" in window && card) {
      const ro = new ResizeObserver(() => scheduleAvoidObstacles(false));
      ro.observe(card);
    }

    loadRulesFromJson().then((fresh) => {
      if (fresh && fresh.page_summaries) {
        rules = fresh;
        if (!state.walkthrough && !activeTipId) showPageSummary(false);
      }
    });
  });
})();
