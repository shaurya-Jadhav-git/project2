# SETUP.md — Local, Hosted Database, Google OAuth & Vercel Setup

## 1. Prerequisites
- Python 3.10+ (tested on Python 3.12 / 3.14)
- A **Neon** account (`https://neon.tech`) for Serverless PostgreSQL
- A **Google Cloud Console** project (`https://console.cloud.google.com`) for OpenID Connect ("Continue with Google")
- Optional: A **Sign-Speak** API key (`SIGN_SPEAK_API_KEY`) for cloud ASL text-to-sign / video-to-text

---

## 2. Hosted Database Setup (Neon Serverless PostgreSQL)
Vercel serverless functions do not preserve writes to local SQLite files across invocations. Use **Neon PostgreSQL**:

1. Sign in at Neon and create a new project/database (e.g., `silent-voice`, database `neondb`).
2. Copy the **Pooled connection string** from the Neon Dashboard (format: `postgresql://<user>:<password>@<ep-...-pooler.region.aws.neon.tech>/neondb?sslmode=require`).
3. Keep `DATABASE_URL` in `.env` locally (never commit `.env`) and in Vercel Environment Variables.
4. On app startup (`app.py`), `database.init_db()` automatically creates and upgrades all tables, partial unique indexes (`users.google_sub`), and the append-only `token_ledger` trigger in PostgreSQL.

### Migrating Existing Local SQLite Data Without Data Loss
If you already have users, progress, favorites, translation history, or token wallets in `silent_voice.db`:

1. Create a SQLite backup snapshot first:
   ```powershell
   python scripts/backup_database.py
   ```
2. Preview (dry-run) the migration against your Neon `DATABASE_URL`:
   ```powershell
   $env:DATABASE_URL="postgresql://<user>:<password>@<neon-host>/neondb?sslmode=require"
   python scripts/migrate_sqlite_to_neon.py --source silent_voice.db --dry-run
   ```
3. Run the migration (safe & idempotent; preserves password hashes, remaps foreign keys cleanly, copies all 18 tables, and resets PostgreSQL serial sequences):
   ```powershell
   python scripts/migrate_sqlite_to_neon.py --source silent_voice.db
   ```

---

## 3. Google Cloud Console OAuth 2.0 / OpenID Connect Setup
1. Open Google Cloud Console -> **APIs & Services** -> **OAuth consent screen**.
   - Choose **External** (or Internal for Google Workspace) and set App Name to `SILENT VOICE`.
   - Under **Scopes**, configure only standard OIDC identity scopes: `openid`, `email`, and `profile` (`.../auth/userinfo.email`, `.../auth/userinfo.profile`). Save.
   - If the consent screen stays in **Testing**, add your test Gmail accounts under **Test users** (or publish the app to Production when ready).
2. Open **APIs & Services** -> **Credentials** -> **Create Credentials** -> **OAuth client ID**.
   - Application type: **Web application**
   - Name: `Silent Voice Web`
3. Under **Authorized JavaScript origins**, add:
   - `http://localhost:5000`
   - `http://127.0.0.1:5000`
   - `https://project2-six-ecru.vercel.app`
4. Under **Authorized redirect URIs**, add all of the following exact callback URLs:
   - `http://localhost:5000/auth/google/callback`
   - `http://127.0.0.1:5000/auth/google/callback`
   - `https://project2-six-ecru.vercel.app/auth/google/callback`
5. Click **Create** and copy the **Client ID** (`GOOGLE_CLIENT_ID`) and **Client Secret** (`GOOGLE_CLIENT_SECRET`). Never commit either value to source control.

---

## 4. Running Locally
1. Install dependencies:
   ```powershell
   python -m pip install -r requirements.txt
   ```
2. Create `.env` from `.env.example`:
   ```powershell
   Copy-Item .env.example .env
   ```
   Fill in your local `.env` values:
   - `SECRET_KEY`: generate with `python -c "import secrets; print(secrets.token_hex(32))"`
   - `DATABASE_URL`: your Neon `postgresql://...?sslmode=require` URL (or leave `DATABASE_URL=` blank and leave `SILENT_VOICE_DB=silent_voice.db` for local SQLite testing)
   - `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET`
   - `SIGN_SPEAK_API_KEY` (optional)
   - Note: for `http://localhost:5000` / `http://127.0.0.1:5000` HTTP testing, keep `SILENT_VOICE_ENV=development` and `SILENT_VOICE_COOKIE_SECURE=false` so browsers accept the session cookie on HTTP localhost. Always browse localhost using the exact same hostname (`http://localhost:5000` OR `http://127.0.0.1:5000`) registered in your redirect URI so the OAuth `state` cookie matches.
3. Start the Flask server:
   ```powershell
   python app.py
   ```
   Or via Waitress:
   ```powershell
   python serve.py
   ```
4. Visit `http://localhost:5000`.

---

## 5. Setting Vercel Environment Variables & Deploying
1. In the **Vercel Dashboard** -> your `project2` project -> **Settings** -> **Environment Variables**, add the following variables for **Production** (and Preview if testing there):
   - `SECRET_KEY`: random 64-char hex string (do NOT reuse dev keys)
   - `SILENT_VOICE_ENV`: `production`
   - `SILENT_VOICE_COOKIE_SECURE`: `true`
   - `DATABASE_URL`: Neon PostgreSQL pooled URL (`postgresql://...?sslmode=require`)
   - `GOOGLE_CLIENT_ID`: Google OAuth Client ID
   - `GOOGLE_CLIENT_SECRET`: Google OAuth Client Secret
   - `SIGN_SPEAK_API_KEY`: Sign-Speak API key (optional; keeps fallback to local 3D avatar if omitted)
   - Optional AI / Token vars from `.env.example` as needed (`SILENT_VOICE_AI_PROVIDER`, `SILENT_VOICE_AI_API_KEY`, `SILENT_VOICE_ADMIN_EMAILS`, etc.)
2. Deploy to Vercel:
   - Connect your Git repository or upload this updated project folder, or deploy using Vercel CLI:
     ```powershell
     npx vercel --prod
     ```
3. Verify `https://project2-six-ecru.vercel.app/api/ready` returns `{"status": "ready", "database": "ok", "backend": "postgres"}`.

---

## 6. Test Checklist

### Automated Test Suite
- Full Python unit/integration suite:
  ```powershell
  python -m unittest discover -s tests -v
  ```
- Dependency security audit:
  ```powershell
  pip-audit -r requirements.txt
  ```

### Manual Verification Checklist
- [ ] **Task 1 (`/pictograms` TTS):**
  - [ ] Tapping any pictogram card speaks its full message immediately without visiting settings first.
  - [ ] `Auto-Speak` toggle is ON by default; toggling it OFF persists across page reloads.
  - [ ] Switching navbar language (`English` / `मराठी` / `हिन्दी`) speaks translated text cleanly; missing regional voices show an inline notice or Devanagari fallback.
  - [ ] Rapidly tapping two cards cancels the first speech immediately before starting the second.
  - [ ] Works offline after initial visit (Service Worker + `localStorage` cache).
- [ ] **Task 2 (Sign-Speak API):**
  - [ ] No API key appears anywhere in client HTML/JS (`/api/sign-speak/status` reports availability only).
  - [ ] With `SIGN_SPEAK_API_KEY` set and ASL selected on `/translator`, entering text & enabling Sign-Speak avatar polls and plays the Sign-Speak video; repeating the exact phrase uses the cache.
  - [ ] Selecting ISL, going offline, or simulating API failure falls back smoothly to the local 3D avatar without labeling ASL output as ISL.
  - [ ] Recording a camera clip via Sign-Speak ASL video-to-text prompts an explicit consent confirmation card before any upload occurs; privacy disclosures on Footer, `/about`, and Translator match this behavior.
- [ ] **Task 3 (3D Avatar):**
  - [ ] Handshapes display sculpted wrists/palms/knuckles, distinct thumb opposition (e.g., `L`, `O`, `M`), crossed fingers for `R`, and no chest/neck clipping (`PLEASE`, `THANK YOU`).
  - [ ] Eyebrows, gaze pupils, and continuous 5-node mouth expressions animate smoothly without snapping at `smile = 0`.
  - [ ] Shoulders stay docked to moving clavicle sockets during breathing/lean/reach, and sign-to-sign transitions arc smoothly with SLERP wrist rotation.
  - [ ] ISL signs show `[ISL]` separately from ASL.
- [ ] **Task 4 (Google Sign-In, Logout & Neon DB):**
  - [ ] `/auth` renders **"Continue with Google"** alongside working Email/Password **Login** and **Sign Up** tabs and explains what Google data is stored (`sub`, email, display name).
  - [ ] Google Sign-In works on localhost and `https://project2-six-ecru.vercel.app`, survives page refreshes (`session` cookie has `HttpOnly`, `SameSite=Lax`, and `Secure` over HTTPS), and creates/reuses user records in Neon PostgreSQL by `sub`.
  - [ ] Signing in with a Google account whose verified email matches a pre-existing password account prompts for that account's password before linking (wrong password is rejected; correct password links and signs in).
  - [ ] Clicking **Log Out** in the navbar or `/dashboard` clears the session immediately.
  - [ ] Re-visiting `/dashboard` after cold starts/deployments on Vercel retains user profile, progress, favorites, and history from Neon PostgreSQL.
