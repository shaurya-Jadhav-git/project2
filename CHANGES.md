# CHANGES.md

Summary of all files added or modified in **Silent Voice** across Tasks 1–4.

## Added Files

| File | Why It Was Added / Changed |
| --- | --- |
| `sign_speak_client.py` | **Task 2:** Server-side client for the official Sign-Speak REST API v1 (`POST /v1/sign/generations`, `POST /v1/sign/translations`, `POST /v1/files`, `GET /v1/models`, `GET /v1/languages`, `GET /v1/usage`). Handles job polling, timeouts, usage/rate-limit error mapping, in-memory video LRU caching, and keeping `SIGN_SPEAK_API_KEY` strictly on the server. |
| `scripts/migrate_sqlite_to_neon.py` | **Task 4:** Idempotent, zero-data-loss migration utility copying users, history, learning progress, favorites, custom signs, token wallets/ledger/grants, assistant messages, video projects, feedback, sign reviews, knowledge versions, eval runs, and Sign-Speak cache rows from local `silent_voice.db` into hosted Neon Serverless PostgreSQL while preserving password hashes and resetting serial sequences. |
| `CHANGES.md` | **Deliverable:** Complete record of every file added or edited and why. |
| `SETUP.md` | **Deliverable:** Step-by-step setup guide covering local execution, Neon PostgreSQL setup & data migration, Google Cloud Console OAuth redirect URIs, Vercel environment variables & deployment, and a full manual/automated test checklist. |
| `tests/test_pictograms_tts.py` | **Task 1:** Automated tests verifying default Auto-Speak enabled state, persisted opt-out behavior, EN/HI/MR SpeechSynthesis selection/fallback, voice notice controls, and full-phrase speaking on `/pictograms`. |
| `tests/test_sign_speak.py` | **Task 2:** Automated tests verifying server-only Sign-Speak API key handling, phrase caching, polling, timeout/quota fallback behavior, ASL-only separation, and explicit permission gating (`consent_confirmed=true`) before uploading camera clips. |
| `tests/test_avatar_enhancements.py` | **Task 3:** Automated tests verifying procedural 3D hand anatomy/thumb opposition, continuous mouth/brow morphing without snaps, clavicle/torso rigging + collision bounds, `smootherstep`/SLERP/co-articulation transitions, zero copied Sign-Speak assets, and strict ASL/ISL separation. |
| `tests/test_google_oauth_and_neon.py` | **Task 4:** Automated tests using real RSA-signed OIDC ID tokens (`joserfc` + `Authlib`) verifying `openid email profile` scopes, `state`/`nonce`/`id_token` verification, `sub`-based account matching, password verification required before linking matching emails, `SECRET_KEY` + cookie flags, `/logout`, Postgres SQL adapter/URL parsing, and idempotent SQLite-to-Neon migration. |

## Modified Files

| File | Why It Was Edited |
| --- | --- |
| `.env.example` | **Tasks 2 & 4:** Added `SECRET_KEY`, `DATABASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `SIGN_SPEAK_API_KEY`, `SIGN_SPEAK_GENERATION_MODEL`, `SIGN_SPEAK_TRANSLATION_MODEL`, and `SIGN_SPEAK_AVATAR` variable templates without any real keys. |
| `requirements.txt` | **Task 4:** Added `Authlib>=1.6.5`, `requests>=2.32.3`, and pure-Python PostgreSQL driver `pg8000>=1.31.0` for Google OAuth/OIDC and Neon PostgreSQL support on local and Vercel deployments. |
| `app.py` | **Tasks 2 & 4:** Added server-only Sign-Speak routes (`/api/sign-speak/status`, `/api/sign-speak/generate`, `/api/sign-speak/generations/<job_id>`, `/api/sign-speak/video/<identifier>`, `/api/sign-speak/translate`, `/api/sign-speak/translations/<job_id>`), 4 MB request cap, and rate limits. Configured `ProxyFix` for Vercel HTTPS proxy URLs, `SECRET_KEY` + `SILENT_VOICE_SECRET` support, `HttpOnly`/`SameSite=Lax`/`Secure` session cookies, Authlib Google OAuth (`openid email profile`, `state`/`nonce`/ID token validation, `sub` lookup, password confirmation linking via `/auth/link-google` and `/api/auth/google/link`), `/logout` + `/api/auth/logout`, and backend-agnostic `db.DBError` / `db.DBIntegrityError`. |
| `database.py` | **Tasks 2 & 4:** Added `sign_speak_cache` table/helpers; added full Neon Serverless PostgreSQL backend support via `pg8000` (with query placeholder/`CURRENT_TIMESTAMP`/advisory-lock translation and Vercel `/tmp` SQLite fallback if DB URL is unset); added `auth_provider` and `google_sub` columns/unique partial index plus `get_user_by_google_sub`, `create_google_user`, `link_google_account`, and `user_has_password`. |
| `sign_planner.py` | **Task 4:** Switched `sqlite3.Error` handling to backend-agnostic `db.DBError`. |
| `ai/retrieval.py` | **Tasks 2 & 4:** Updated help documentation to state Sign-Speak explicit upload permission and Google OAuth stored data (`sub`, email, display name); switched `sqlite3.Error` to `db.DBError`. |
| `static/data/assistant_rules.json` | **Tasks 2 & 4:** Updated EN/HI/MR privacy answers covering local MediaPipe processing, opt-in Sign-Speak clip uploads, and Google OAuth data storage (`sub`, email, name). |
| `static/js/voice-assistant.js` | **Task 1:** Added `voiceschanged` + timed voice polling, `getLanguageVoiceStatus()`, `mr` <-> `hi` Devanagari fallback selection, synchronous `speak()` inside tap handlers, mobile utterance retention, and cancelling prior speech before new utterances. |
| `static/js/pictograms.js` | **Task 1:** Enabled Auto-Speak by default while persisting user opt-out in `localStorage` (`sv_picto_autospeak`), matched EN/HI/MR card translations, handled missing Hindi/Marathi voices with notice + manual repeat button, and supported offline indicator updates. |
| `static/js/translator.js` | **Task 2:** Integrated optional Sign-Speak ASL text-to-sign video playback and opt-in ASL video-to-text clip upload with an explicit confirmation prompt, job polling, usage/error alerts, and automatic fallback to our 3D avatar when offline, unconfigured, or using ISL. |
| `static/js/sign-avatar.js` | **Task 3:** Upgraded our own Three.js/2D avatar without copying Sign-Speak assets: added sculpted palm/wrist/knuckle anatomy, thumb opposition yaw, `R` finger offset, chest/neck collision bounds, continuous 5-node mouth + cavity morphing, 2-segment eyebrows, gaze-tracking pupils, clavicle sockets with world-space arm docking, `smootherstep` + Quaternion SLERP wrists + co-articulation travel arcs + motion crossfading, and `[ISL]` HUD labeling separate from ASL. |
| `static/js/i18n.js` | **Tasks 1, 2 & 4:** Added EN/MR/HI translations for Pictograms TTS notices, Sign-Speak consent & notices, Google Sign-In/linking/logout controls, and updated privacy disclosures. |
| `static/css/styles.css` | **Task 1:** Added tactile `.is-active` and `.is-speaking` highlight styling for pictogram cards and `.sv-picto-voice-notice` banner styles. |
| `static/sw.js` | **Tasks 1–4:** Incremented `CACHE_NAME` to `silent-voice-v21` and bypassed service worker caching on `/auth/google*`, `/auth/link-google`, and `/logout` routes. |
| `templates/base.html` | **Tasks 2 & 4:** Added CSRF-protected `Log Out` button in the navigation bar for signed-in users and updated footer privacy disclosure for Sign-Speak and Google Sign-In. |
| `templates/about.html` | **Tasks 2 & 4:** Updated the `Privacy by Design` card to explain local MediaPipe inference, opt-in Sign-Speak clip uploads, and stored Google account fields (`sub`, email, name). |
| `templates/auth.html` | **Task 4:** Added `"Continue with Google"` button, OAuth scope/privacy note, and existing-account password verification card when a Google email matches an existing local account, keeping standard login and signup active. |
| `templates/pictograms.html` | **Task 1:** Defaulted the Auto-Speak switch to checked (`id="pictogramAutoSpeak"`), and added offline status badge and missing-voice notification + repeat trigger controls. |
| `templates/translator.html` | **Task 2:** Added the ASL-only Sign-Speak avatar toggle/video wrapper and explicit camera-clip upload consent card while preserving all webcam/Three.js controls. |
| `tests/e2e/test_playwright_quality.py` | **Task 1:** Added end-to-end Playwright coverage for `/pictograms` Auto-Speak default, opt-out persistence, EN/HI/MR speech behavior, prior speech cancellation, and missing-voice fallback handling. |
