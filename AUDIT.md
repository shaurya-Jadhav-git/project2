# SIGNEXA — Full Codebase & Runtime Audit

## Post-Audit Implementation Status

This audit supersedes the original dated findings where the implementation has changed:

- Custom signs are persisted in SQLite for authenticated users, with local-storage fallback for guests/offline use.
- Gesture recognition is explicitly limited to static landmark RBF similarity; it does not claim to be a trained neural model.
- Recognition now rejects low-confidence and ambiguous candidates.
- Offline precaching includes local app assets and pinned CDN dependencies.
- Production startup uses Waitress via `serve.py`.
- Health/readiness endpoints and request-ID logging are enabled.
- Mobile layouts were browser-tested at 320px, 375px, 768px, and desktop widths with no horizontal overflow.
- CI includes Python tests, JavaScript syntax, Playwright quality tests, and dependency auditing.

**Audit Date:** 2026-12-14  
**Scope:** Full read-through of `app.py`, `database.py`, `sign_data.py`, `generate_icons.py`, `requirements.txt`, `README.md`, `templates/*`, `static/*`, and `tests/test_app.py`, plus live server & headless Chromium browser verification on `http://127.0.0.1:5000` (desktop `1280×800` and mobile `375×812`).  
*(Note: The workspace also contains an unrelated `ecommerce-store/` directory that is outside SIGNEXA.)*

---

## 1. Baseline Environment & Existing Test Run

- **`pip install -r requirements.txt`**: Installed `flask-3.1.3`, `werkzeug-3.1.9` (and dependencies) cleanly.
- **`python -m unittest discover -s tests -v`**: **6 / 6 existing tests passed** (`0.791s`) prior to any changes.
- **Browser Console & Network Check (`http://127.0.0.1:5000`)**:
  - All 10 page routes (`/`, `/about`, `/features`, `/translator`, `/learning`, `/pictograms`, `/dashboard`, `/contact`, `/auth`, `/offline`) and PWA routes (`/manifest.json`, `/sw.js`) returned **HTTP 200** with **zero uncaught JS exceptions** and **zero failed external CDN requests** (Three.js `0.128.0`, TFJS `4.20.0`, MediaPipe Hands, Bootstrap `5.3.3`, Bootstrap Icons `1.11.3`, Google Fonts).
  - *Expected 401 console/network noise when logged out*: Visiting `/learning` or tapping pictograms on `/features`/`/pictograms` while unauthenticated triggers `fetch` calls to `/api/learning/progress`, `/api/favorites`, or `/api/history` that return **HTTP 401** (`SVStorage` falls back to `localStorage`).

---

## 2. README Claims vs. Verified Reality

| README Claim | Reality / Verification | Status |
|---|---|---|
| **3D Virtual Human Avatar** (`/`, `/translator`, `/learning`) built with Three.js WebGL + Canvas 2D fallback, 360° drag, camera presets, zoom, Auto-Orbit, Play/Pause/Replay, Slow-Mo (`0.4x`) | Renders Three.js WebGL (`.sv-avatar-webgl`) in `#heroAvatarStage`, `#homeDemoAvatarStage`, `#transAvatarStage`, and `#practiceAvatar3dStage`; 2D fallback exists in `sign-avatar.js`. All controls work. However, `#practiceSignModal` on `/learning` suffers from a CSS `perspective` modal-positioning bug (see Broken), and 3D HUD badges stay English when switching language. | **Mostly Working (UI/i18n bugs)** |
| **Sign → Text → Speech** (`/translator`) with MediaPipe Hands (21 landmarks) & TensorFlow.js biomechanical classifier; explicit `"No hand detected"` / `"Sign not recognized"`; custom-sign capture | Camera overlay & MediaPipe initialization run without console errors; `"No hand detected"` / `"Sign not recognized"` states exist in `translator.js` and `sign-classifier.js`. However, `buildTfModel()` is a stub (`this.model` stays `null`) and classification is static single-frame RBF distance against 32 hardcoded prototype vectors—not a trained neural model or motion recognizer. `GOOD` and `SORRY` are missing from `SIGN_PROTOTYPES` despite `camera_supported: True`. Custom signs are memory-only (lost on reload). | **Partially Working / Overclaimed** |
| **Speech / Text → 3D Sign** (`/translator`, Home 3D Studio) via Web Speech API in EN/HI/MR + text fallback + `"Translation unavailable"` | Text-to-Sign works reliably for English words, A–Z fingerspelling (when enabled), and a small alias table (`MULTILINGUAL_ALIASES`) of Hindi/Marathi words. Unsupported tokens cleanly show `"Translation unavailable"`. Note: Hindi/Marathi words play **ASL-style** poses from `WORD_POSES` (not Indian Sign Language), and Web Speech `SpeechRecognition` requires Chromium + online speech backend. | **Working (with domain caveats)** |
| **Multilingual Support (EN, MR, HI)** across headings, nav, buttons, lessons, pictograms, voice/speech locales | Navbar `#svLangSelect` dynamically translates page chrome, lessons, word cards, and pictograms, and updates `<html lang>` + TTS/STT locale (`en-US`, `mr-IN`, `hi-IN`). Gaps remain in alphabet/number instructions (all 36 stay English), 3D HUD labels, `"Correct!"` TTS feedback, dashboard role/history badges, and Flask API error messages. | **Mostly Working (partial gaps)** |
| **AI Learning Mode** (`/learning`) with lessons, A–Z, 0–9, daily words, SVG guides, voice, favorites, webcam practice (`Correct!` / `Try Again`) | Tabs, 4 lessons, 26 letters, 10 numbers, 15 words, SVG previews, TTS pronunciation, and favorite toggles work. **Practice modal is broken on scrolled desktop views** due to `body { perspective: 1400px }`, and `GOOD` / `SORRY` camera practice can never succeed because they are absent from `SIGN_PROTOTYPES`. | **Broken Modal UX / Incomplete Classifier** |
| **AI Voice Assistant** (`/features` & integrated) via `window.speechSynthesis` | Voice enumeration, speed slider (`0.6x`–`1.5x`), `.sv-wave-bars` animation, Speak/Repeat/Stop all work. Hindi/Marathi speech quality depends entirely on OS/browser voices installed (Chromium on Windows only exposed English voices during audit). | **Working** |
| **Quick Pictograms (Offline-Ready)** (`/pictograms`, `/offline`) cached via `sw.js` + `localStorage` | 12 cards across all 8 categories, filtering in EN/HI/MR, active phrase banner, and TTS work online. **True offline resilience is incomplete**: `sw.js` does not cache external CDN dependencies (Bootstrap CSS/JS, Bootstrap Icons, Google Fonts, Three.js) or `/static/js/learning.js` & `sign-classifier.js`, and `sv_offline_pictograms` written to `localStorage` is never read. | **Works Online / Incomplete Offline** |
| **User Dashboard & Auth** (`/dashboard`, `/auth`) with SQLite persistence, history, progress, favorites, high-contrast mode | Register, login, logout, profile updates, history CRUD, learning progress, favorites, and `high_contrast` persistence all work end-to-end with SQLite (`signexa.db`) and `localStorage` guest mode. Minor bugs exist in learning completion state logic, voice select restoration timing, and lack of a global high-contrast toggle. | **Working (minor bugs)** |

---

## 3. Detailed Findings

### A. Working Components

1. **Flask Server & Routing (`app.py`)**
   - All 10 HTML pages, `/manifest.json`, `/sw.js`, and all 13 API routes respond with expected status codes and JSON structures.
   - `@api_login_required` protects `/api/profile`, `/api/history`, `/api/history/<id>`, `/api/learning/progress`, `/api/favorites`, `/api/favorites/toggle` (returning `401` when unauthenticated).
   - Authenticated `/auth` redirects to `/dashboard`.
2. **SQLite Persistence (`database.py`)**
   - Five tables (`users`, `translation_history`, `learning_progress`, `favorite_signs`, `contact_messages`) with `PRAGMA foreign_keys = ON` and `ON DELETE CASCADE`.
   - Password hashing via `werkzeug.security.generate_password_hash` / `check_password_hash`, parameterized SQL queries everywhere (no SQL injection).
   - `SIGNEXA_DB` environment variable overrides DB path cleanly on each connection.
3. **3D Avatar Engine (`static/js/sign-avatar.js`)**
   - Articulated Three.js upper-body model with blinking, eyebrow/mouth expressions, breathing, 5-finger multi-jointed hands, 360° pointer orbit, preset angles (`front`, `left`, `right`, `side`, `hands`), zoom, Auto-Orbit, Play/Pause/Replay, `0.25x`–`1.5x` speed, and `0.4x` Slow-Mo.
   - Graceful 2D canvas fallback when WebGL / `THREE` is unavailable.
   - Honest `"Translation unavailable"` token flagging when a word cannot be signed or fingerspelled.
4. **Core UI Flows & Mobile Layout (`375×812`)**
   - Zero horizontal overflow observed at `375px` width on `/`, `/translator`, `/learning`, `/pictograms`, `/dashboard`, and `/auth`.
   - Pictograms category filtering works accurately in English, Marathi, and Hindi using `data-category-key`.
   - Contact form validates inputs (`400`) and persists valid submissions (`201`).

---

### B. Broken / Defective Behaviors

1. **Critical: `body { perspective: 1400px }` breaks Bootstrap Fixed Modals & Toasts (`static/css/styles.css:49`)**
   - Setting `perspective: 1400px` on `body` makes `body` the containing block for `position: fixed` descendants per CSS Transforms spec.
   - On `/learning` (~5000px tall), `#practiceSignModal` and `.modal-backdrop` expand/center against the entire `body` height instead of the viewport, leaving `.modal-content` offscreen/invisible (`visible: false`) and blocking normal clicks on `Mark Sign as Practiced` or modal `Close`.
   - `#svToastContainer` (`position-fixed bottom-0 end-0` in `templates/base.html:138`) is similarly anchored to the bottom of the document rather than the viewport on tall pages.
2. **Broken Camera Practice for `GOOD` and `SORRY` (`sign_data.py` vs. `static/js/sign-classifier.js`)**
   - `sign_data.py` marks `"GOOD"` (also part of `lesson-4`) and `"SORRY"` as `"camera_supported": True`.
   - Neither `"GOOD"` nor `"SORRY"` exists in `SIGN_PROTOTYPES` in `static/js/sign-classifier.js`. Clicking `Practice` -> `Start Practice Camera` calls `scoreSpecificSign()`, which always returns `{ matched: false, confidence: 0, unsupported: true }`, making it impossible to pass webcam practice for those signs.
3. **Learning Completion Logic Inconsistency (`database.py:222, 235`)**
   - In `record_learning_attempt()`: a first-try success sets `completed = 1` (`line 235`), whereas failing attempt #1 and succeeding on attempt #2 leaves `completed = 0` because line 222 requires `successes >= 2 or existing["completed"]`.
   - Guest mode (`static/js/app.js:136–137`) diverges from backend logic: sets `completed = 1` on any success and scores `100%` on first success (vs `85%` in SQLite).
4. **Offline Favorite Toggle Return Bug (`static/js/app.js:173–175`)**
   - In `SVStorage.toggleFavorite()`, when `/api/favorites/toggle` throws (offline), the `catch` block returns `{ sign_key: signKey, favorited: false }` instead of `{ sign_key: signKey, favorited }`. If a user stars a sign while offline, `localStorage` adds it (`favorited = true`), but `learning.js` receives `false`, removes it from `favoritesSet`, and shows `"Removed ... from favorites"`.
5. **Classifier Collisions & Missing Motion Recognition (`static/js/sign-classifier.js`)**
   - Identical feature vectors exist for `O` and `0`, `F` and `9`, and `V` and `2`, plus near-identical vectors for `HELLO`/`5`, `W`/`WATER`, and `B`/`4`. In `"All Signs"` mode, alphabetical prototypes always shadow numbers, and motion words (`HELLO`, `THANK YOU`, `YES`, `NO`, `PLEASE`, `HELP`) are classified purely from a single static frame.
6. **Below-the-Fold `.sv-reveal` Visibility (`static/css/styles.css:389` + `static/js/animations3d.js:22–39`)**
   - Cards on `/features`, `/pictograms`, `/contact`, `/dashboard` receive `.sv-reveal` (`opacity: 0`) at load and remain invisible until `IntersectionObserver` fires on scroll.
7. **Desktop Navbar Wrapping (`1280×800`) (`templates/base.html:21–78`)**
   - At `1280px` (`navbar-expand-xl`), 6 nav links plus language selector, Pictograms button, and Dashboard button wrap nav items onto two lines and push the user/Dashboard button onto a second row.
8. **Auth Tab Alert Leak (`templates/auth.html:27, 89–93`)**
   - Error messages in `#authAlert` remain visible when switching between the `Login` and `Sign Up` tabs.
9. **Dashboard Voice Select Restoration Timing (`templates/dashboard.html:171–177`)**
   - `voiceSelect.value = preferredVoice` runs on `DOMContentLoaded` before `speechSynthesis.onvoiceschanged` populates `<option>` elements asynchronously in Chromium, leaving the dropdown on `"Auto"` on initial render even when a `preferred_voice` is saved.
10. **Duplicate SVG `<linearGradient id="palmGrad">` (`static/js/sign-svg.js:50`)**
    - Injects duplicate `id="palmGrad"` attributes into every sign card SVG (`51` duplicates on `/learning`).

---

### C. Missing Features & Gaps (Relative to Project Rules & Accessibility)

1. **Incomplete Hindi & Marathi Coverage (Rule 5)**
   - `SIGN_WORD_I18N` in `static/js/i18n.js` does not translate the 26 alphabet instructions or 10 number instructions from `sign_data.py`.
   - `sign-avatar.js` HUD text (`Ready`, `360° Drag`, `Slow-Mo`) is hardcoded English.
   - `learning.js:355` speaks hardcoded English `"Correct! ..."` even when `hi` or `mr` is active.
   - `dashboard.html` role badge (`#dashUserRole`) and history direction badges (`Sign → Speech`, `Speech → Sign`, `Pictogram`) do not translate.
   - Flask API error strings (`app.py`) are English-only; `translator.html` `visually-hidden` / `aria-label` attributes stay English.
   - Pictogram active banner text does not re-translate if the user changes language after tapping a card.
2. **Incomplete Offline Support (`static/sw.js`, `static/js/pictograms.js`)**
   - External CDN assets (Bootstrap CSS/JS, Bootstrap Icons CSS/fonts, Google Fonts, Three.js) are never cached because `sw.js` only caches `url.origin === self.location.origin`. Offline rendering loses Bootstrap styling, modals, and icons unless still in browser HTTP cache.
   - `/learning` is precached in `OFFLINE_ASSETS`, but `/static/js/learning.js` and `/static/js/sign-classifier.js` are missing from `OFFLINE_ASSETS`.
   - `cache.addAll(OFFLINE_ASSETS).catch(() => {})` aborts all precaching if any single asset fails.
   - `sv_offline_pictograms` stored in `localStorage` by `pictograms.js` is never read on `/offline` or `/pictograms`.
   - Custom signs taught in `/translator` are not persisted in `localStorage` or SQLite.
3. **Accessibility & High-Contrast Gaps (Rule 5)**
   - No **Skip to main content** link in `base.html`.
   - High-contrast toggle only exists on `/dashboard`; there is no quick toggle in the navbar/header.
   - `body.high-contrast` (`styles.css:52–59`) only overrides 6 CSS variables—leaving hardcoded dark overlays (`.sv-output-box`, `.sv-angle-btn`, `.btn-sv-outline`, Bootstrap `.alert-*` / `.badge`) and focus outlines unenhanced.
   - Keyboard-only users cannot rotate the 3D canvas via arrow keys (only via angle preset buttons) and cannot easily edit or backspace individual words in `#recognizedSentence`.
4. **Sign Language Authenticity & Regional Gap (Rule 6)**
   - Hindi and Marathi inputs in `MULTILINGUAL_ALIASES` trigger **ASL** handshape/word animations (`WORD_POSES`) rather than Indian Sign Language (ISL), which should be disclosed or separated cleanly.
   - Only 12 of 26 ASL letters are camera-supported; 14 letters (`E, G, H, J, K, M, N, P, Q, R, S, T, X, Z`) and 3 words (`HOSPITAL`, `EMERGENCY`, `EDUCATION`) have `camera_supported: False`.
   - `sign-svg.js` diagrams cannot distinguish several letters with identical `fingers` arrays (`A, E, M, N, S, T` all use `[0,0,0,0,0]`) other than the letter printed on the palm.
5. **Environment & Repo Hygiene**
   - `.gitignore` and `.env.example` are present. The SQLite database is still a repository artifact; verify it contains no real user data before publishing database changes.
   - The test suite now includes database, unauthenticated-route, ownership, validation, CSRF, and rate-limit coverage.

---

## 4. Security Risks

The items below are current follow-ups; several risks listed in the original audit have since been addressed.

1. **Medium — Permissive Content Security Policy**
   - `app.py` still permits inline scripts and `unsafe-eval`, and the frontend relies on third-party CDNs. Tightening this needs nonce/SRI work and browser testing against the camera and ML features.
2. **Medium — Process-local rate limiting**
   - Expired rate-limit entries are periodically pruned, but counters are not shared across multiple workers or server instances. Use a shared limiter store before horizontal scaling.
3. **Operational — SQLite and database handling**
   - SQLite is suitable for local and small single-instance deployments. Use a migration plan and a shared database before scaling out. Review the tracked legacy SQLite file before publishing; never commit production user data.
4. **Resolved controls**
   - Production requires `SIGNEXA_SECRET`; state-changing requests require CSRF tokens; auth/contact/video endpoints are rate-limited; input validation and security headers are active; successful authentication rotates the session and CSRF token.
