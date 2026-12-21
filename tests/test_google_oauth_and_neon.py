import contextlib
import json
import os
import sqlite3
import tempfile
import time
import unittest
from urllib.parse import parse_qs, urlparse

from cryptography.hazmat.primitives.asymmetric import rsa
from joserfc import jwt
from joserfc.jwk import KeySet, RSAKey

_oauth_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_oauth_tmp_db.close()
os.environ["SILENT_VOICE_DB"] = _oauth_tmp_db.name

import app as sv_app  # noqa: E402
import database as db  # noqa: E402
from scripts import migrate_sqlite_to_neon as mig  # noqa: E402


class _FakePgRawCursor:
    """In-memory SQLite-backed mock mimicking pg8000.dbapi Cursor tuples + %s params."""

    def __init__(self, sq_conn):
        self._sq = sq_conn
        self.description = None
        self.rowcount = -1
        self.lastrowid = None
        self._rows = []

    def execute(self, op, args=()):
        sql = op.strip()
        if sql.upper().startswith("SELECT PG_ADVISORY_XACT_LOCK"):
            self.description = [("pg_advisory_xact_lock",)]
            self._rows = [(None,)]
            self.rowcount = 1
            return
        # Translate Postgres SQL back to SQLite for in-memory compat harness check
        test_sql = sql.replace("to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')", "CURRENT_TIMESTAMP")
        if args:
            test_sql = test_sql.replace("%s", "?").replace("%%", "%")
        else:
            test_sql = test_sql.replace("%%", "%")
        cur = self._sq.execute(test_sql, tuple(args) if args else ())
        self.description = cur.description
        self.rowcount = cur.rowcount
        self.lastrowid = cur.lastrowid
        self._rows = [tuple(r) for r in cur.fetchall()] if cur.description else []

    def fetchone(self):
        return self._rows.pop(0) if self._rows else None

    def fetchall(self):
        out = list(self._rows)
        self._rows.clear()
        return out


class _FakePgRawConnection:
    def __init__(self, path):
        self._sq = sqlite3.connect(path)
        self._sq.row_factory = sqlite3.Row
        self._sq.execute("PRAGMA foreign_keys = ON")

    def cursor(self):
        return _FakePgRawCursor(self._sq)

    def commit(self):
        self._sq.commit()

    def rollback(self):
        self._sq.rollback()

    def close(self):
        self._sq.close()


class GoogleOAuthAndNeonTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        cls.rsa_jwk = RSAKey.import_key(priv, parameters={"kid": "test-google-key-1"})
        cls.pub_jwks = KeySet([cls.rsa_jwk]).as_dict(private=False)

    def setUp(self):
        sv_app.reset_rate_limits()
        self._prev_db = os.environ.get("SILENT_VOICE_DB")
        self._prev_gid = os.environ.get("GOOGLE_CLIENT_ID")
        self._prev_gsec = os.environ.get("GOOGLE_CLIENT_SECRET")
        self._tmp_files = []

        tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        tmp.close()
        self._db_path = tmp.name
        self._tmp_files.append(self._db_path)
        os.environ["SILENT_VOICE_DB"] = self._db_path
        db.init_db()

        sv_app.app.config["TESTING"] = True
        sv_app.app.config.pop("SV_GOOGLE_OAUTH_CLIENT", None)
        self.client = sv_app.app.test_client()

    def tearDown(self):
        sv_app.reset_rate_limits()
        sv_app.app.config.pop("SV_GOOGLE_OAUTH_CLIENT", None)
        for key, prev in (
            ("SILENT_VOICE_DB", self._prev_db),
            ("GOOGLE_CLIENT_ID", self._prev_gid),
            ("GOOGLE_CLIENT_SECRET", self._prev_gsec),
        ):
            if prev is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = prev
        for p in self._tmp_files:
            if os.path.exists(p):
                try:
                    os.unlink(p)
                except OSError:
                    pass

    def _get_csrf(self):
        res = self.client.get("/api/csrf-token")
        return res.get_json()["csrf_token"]

    def _build_signed_id_token(self, *, sub="g-sub-123", email="alice@gmail.com", email_verified=True,
                               name="Alice Rivera", nonce="n1", aud="test-client-id",
                               iss="https://accounts.google.com", exp_offset=300):
        now = int(time.time())
        claims = {
            "iss": iss,
            "sub": sub,
            "aud": aud,
            "azp": aud,
            "email": email,
            "email_verified": email_verified,
            "name": name,
            "nonce": nonce,
            "iat": now - 5,
            "exp": now + exp_offset,
        }
        return jwt.encode({"alg": "RS256", "kid": "test-google-key-1"}, claims, self.rsa_jwk)

    def _make_mocked_authlib_google_client(self, id_token_provider):
        os.environ["GOOGLE_CLIENT_ID"] = "test-client-id"
        os.environ["GOOGLE_CLIENT_SECRET"] = "test-client-secret"
        reg_name = f"google_test_{int(time.time() * 1000)}"
        g_client = sv_app.oauth.register(
            name=reg_name,
            client_id="test-client-id",
            client_secret="test-client-secret",
            authorize_url="https://accounts.google.com/o/oauth2/v2/auth",
            access_token_url="https://oauth2.googleapis.com/token",
            client_kwargs={"scope": sv_app.GOOGLE_OIDC_SCOPES},
        )
        g_client.load_server_metadata = lambda: {
            "issuer": "https://accounts.google.com",
            "authorization_endpoint": "https://accounts.google.com/o/oauth2/v2/auth",
            "token_endpoint": "https://oauth2.googleapis.com/token",
            "jwks_uri": "https://www.googleapis.com/oauth2/v3/certs",
            "id_token_signing_alg_values_supported": ["RS256"],
        }
        g_client.fetch_jwk_set = lambda force=False: self.pub_jwks

        def _fetch_access_token(**params):
            return {
                "token_type": "Bearer",
                "access_token": "mock-access-token",
                "id_token": id_token_provider(params),
            }

        g_client.fetch_access_token = _fetch_access_token
        sv_app.app.config["SV_GOOGLE_OAUTH_CLIENT"] = g_client
        return g_client

    def test_auth_page_privacy_notices_and_cookie_security_settings(self):
        for route in ("/auth", "/about", "/"):
            res = self.client.get(route)
            self.assertEqual(res.status_code, 200)
            html = res.get_data(as_text=True)
            self.assertIn("Google", html)

        auth_html = self.client.get("/auth").get_data(as_text=True)
        self.assertIn('id="googleLoginBtn"', auth_html)
        self.assertIn('href="/auth/google"', auth_html)
        self.assertIn('id="loginForm"', auth_html)
        self.assertIn('id="signupForm"', auth_html)
        self.assertIn("openid, email, and profile", auth_html)
        self.assertIn("Google sub ID, email address, and display name", auth_html)

        self.assertTrue(sv_app.app.config["SESSION_COOKIE_HTTPONLY"])
        self.assertEqual(sv_app.app.config["SESSION_COOKIE_SAMESITE"], "Lax")

        # Missing creds redirect gracefully without 500
        os.environ.pop("GOOGLE_CLIENT_ID", None)
        os.environ.pop("GOOGLE_CLIENT_SECRET", None)
        r_unconf = self.client.get("/auth/google")
        self.assertEqual(r_unconf.status_code, 302)
        self.assertIn("oauth_error=not_configured", r_unconf.headers["Location"])

        # SECRET_KEY env var works in production alongside SILENT_VOICE_SECRET
        saved = {k: os.environ.pop(k, None) for k in ("SECRET_KEY", "SILENT_VOICE_SECRET", "SILENT_VOICE_ENV")}
        try:
            os.environ["SILENT_VOICE_ENV"] = "production"
            os.environ["SECRET_KEY"] = "env-secret-key-production-abc123456"
            self.assertEqual(sv_app.resolve_secret_key(), "env-secret-key-production-abc123456")
            self.assertTrue(sv_app.should_use_secure_cookies())
        finally:
            for k, v in saved.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v

    def test_google_oauth_oidc_state_nonce_id_token_and_sub_identification(self):
        captured = {}
        self._make_mocked_authlib_google_client(
            lambda _params: self._build_signed_id_token(
                sub="google-sub-1001",
                email="alice.oauth@gmail.com",
                name="Alice OAuth",
                nonce=captured["nonce"],
            )
        )

        start = self.client.get("/auth/google")
        self.assertEqual(start.status_code, 302)
        loc = urlparse(start.headers["Location"])
        qs = parse_qs(loc.query)
        self.assertEqual(qs["scope"], ["openid email profile"])
        state = qs["state"][0]
        nonce = qs["nonce"][0]
        captured["nonce"] = nonce
        self.assertGreaterEqual(len(state), 20)
        self.assertGreaterEqual(len(nonce), 20)

        # Complete callback -> creates Google user keyed by sub, sets HttpOnly/SameSite=Lax session cookie
        cb = self.client.get(f"/auth/google/callback?code=auth-code-1&state={state}")
        self.assertEqual(cb.status_code, 302)
        self.assertTrue(cb.headers["Location"].endswith("/dashboard"))
        set_cookie = "\n".join(cb.headers.getlist("Set-Cookie"))
        self.assertIn("HttpOnly", set_cookie)
        self.assertIn("SameSite=Lax", set_cookie)

        me = self.client.get("/api/auth/me").get_json()
        self.assertTrue(me["authenticated"])
        self.assertEqual(me["user"]["email"], "alice.oauth@gmail.com")
        self.assertTrue(me["user"]["google_linked"])
        self.assertEqual(me["user"]["auth_provider"], "google")
        uid1 = me["user"]["id"]

        # Logout clears session & navbar logout works cleanly
        dash_html = self.client.get("/dashboard").get_data(as_text=True)
        self.assertIn('action="/logout"', dash_html)
        self.assertIn('id="navLogoutBtn"', dash_html)

        csrf = self._get_csrf()
        out = self.client.post("/logout", data={"csrf_token": csrf})
        self.assertEqual(out.status_code, 302)
        self.assertFalse(self.client.get("/api/auth/me").get_json()["authenticated"])

        # Re-login with same sub but changed email STILL resolves exact same user via sub
        self._make_mocked_authlib_google_client(
            lambda _params: self._build_signed_id_token(
                sub="google-sub-1001",
                email="alice.newmail@gmail.com",
                name="Alice OAuth",
                nonce=captured["nonce"],
            )
        )
        start2 = self.client.get("/auth/google")
        qs2 = parse_qs(urlparse(start2.headers["Location"]).query)
        captured["nonce"] = qs2["nonce"][0]
        cb2 = self.client.get(f"/auth/google/callback?code=auth-code-2&state={qs2['state'][0]}")
        self.assertEqual(cb2.status_code, 302)
        me2 = self.client.get("/api/auth/me").get_json()
        self.assertTrue(me2["authenticated"])
        self.assertEqual(me2["user"]["id"], uid1)

    def test_google_oauth_rejects_bad_state_nonce_audience_and_unverified_email(self):
        captured = {"mode": "bad_nonce", "nonce": ""}

        def _token_fn(_params):
            if captured["mode"] == "bad_nonce":
                return self._build_signed_id_token(nonce="wrong-nonce-999")
            if captured["mode"] == "bad_aud":
                return self._build_signed_id_token(nonce=captured["nonce"], aud="other-client-id")
            return self._build_signed_id_token(nonce=captured["nonce"], email_verified=False, sub="sub-unverified")

        self._make_mocked_authlib_google_client(_token_fn)

        # 1. State mismatch
        self.client.get("/auth/google")
        bad_state = self.client.get("/auth/google/callback?code=c1&state=tampered-state")
        self.assertEqual(bad_state.status_code, 400)
        self.assertFalse(self.client.get("/api/auth/me").get_json()["authenticated"])

        # 2. Nonce mismatch in signed ID token
        start = self.client.get("/auth/google")
        qs = parse_qs(urlparse(start.headers["Location"]).query)
        captured["nonce"] = qs["nonce"][0]
        captured["mode"] = "bad_nonce"
        bad_nonce = self.client.get(f"/auth/google/callback?code=c2&state={qs['state'][0]}")
        self.assertEqual(bad_nonce.status_code, 400)
        self.assertFalse(self.client.get("/api/auth/me").get_json()["authenticated"])

        # 3. Wrong audience in signed ID token
        start = self.client.get("/auth/google")
        qs = parse_qs(urlparse(start.headers["Location"]).query)
        captured["nonce"] = qs["nonce"][0]
        captured["mode"] = "bad_aud"
        bad_aud = self.client.get(f"/auth/google/callback?code=c3&state={qs['state'][0]}")
        self.assertEqual(bad_aud.status_code, 400)
        self.assertFalse(self.client.get("/api/auth/me").get_json()["authenticated"])

        # 4. Unverified email rejected for new account creation
        start = self.client.get("/auth/google")
        qs = parse_qs(urlparse(start.headers["Location"]).query)
        captured["nonce"] = qs["nonce"][0]
        captured["mode"] = "unverified"
        unver = self.client.get(f"/auth/google/callback?code=c4&state={qs['state'][0]}")
        self.assertEqual(unver.status_code, 400)
        self.assertFalse(self.client.get("/api/auth/me").get_json()["authenticated"])

    def test_existing_email_requires_password_before_linking_google_account(self):
        existing = db.create_user("Local Owner", "local.owner@example.com", "LocalPass123!", "learner")
        captured = {}
        self._make_mocked_authlib_google_client(
            lambda _params: self._build_signed_id_token(
                sub="google-sub-link-77",
                email="local.owner@example.com",
                name="Local Owner",
                nonce=captured["nonce"],
            )
        )

        start = self.client.get("/auth/google")
        qs = parse_qs(urlparse(start.headers["Location"]).query)
        captured["nonce"] = qs["nonce"][0]
        cb = self.client.get(f"/auth/google/callback?code=link-code&state={qs['state'][0]}")
        self.assertEqual(cb.status_code, 302)
        self.assertIn("link_google=1", cb.headers["Location"])

        # Not signed in and NOT linked yet before password verification
        self.assertFalse(self.client.get("/api/auth/me").get_json()["authenticated"])
        self.assertIsNone(db.get_user_by_google_sub("google-sub-link-77"))

        link_page = self.client.get("/auth?link_google=1").get_data(as_text=True)
        self.assertIn('id="pendingGoogleLinkCard"', link_page)
        self.assertIn("local.owner@example.com", link_page)

        # Wrong password -> rejected, still unlinked
        csrf = self._get_csrf()
        wrong_pw = self.client.post(
            "/api/auth/google/link",
            headers={"X-CSRF-Token": csrf},
            json={"password": "WrongPassword999"},
        )
        self.assertEqual(wrong_pw.status_code, 401)
        self.assertIsNone(db.get_user_by_google_sub("google-sub-link-77"))
        self.assertFalse(self.client.get("/api/auth/me").get_json()["authenticated"])

        # Correct password -> links sub and signs user in cleanly
        good_pw = self.client.post(
            "/api/auth/google/link",
            headers={"X-CSRF-Token": csrf},
            json={"password": "LocalPass123!"},
        )
        self.assertEqual(good_pw.status_code, 200)
        linked = good_pw.get_json()["user"]
        self.assertEqual(linked["id"], existing["id"])
        self.assertTrue(linked["google_linked"])
        self.assertEqual(linked["auth_provider"], "local,google")
        self.assertTrue(self.client.get("/api/auth/me").get_json()["authenticated"])

    def test_postgres_adapter_url_parsing_and_zero_loss_sqlite_migration(self):
        cfg = db.parse_postgres_url(
            "postgres://neondb_owner:p%40ss%23word@ep-cool-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require"
        )
        self.assertEqual(cfg["user"], "neondb_owner")
        self.assertEqual(cfg["password"], "p@ss#word")
        self.assertEqual(cfg["host"], "ep-cool-pooler.us-east-2.aws.neon.tech")
        self.assertEqual(cfg["database"], "neondb")
        self.assertIsNotNone(cfg["ssl_context"])

        sql_pg = db._sql_to_postgres(
            "UPDATE users SET preferred_voice = ?, updated_at = CURRENT_TIMESTAMP WHERE note = '100%?'",
            has_params=True,
        )
        self.assertIn("%s", sql_pg)
        self.assertIn("to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC'", sql_pg)
        self.assertIn("'100%%?'", sql_pg)

        # Compat connection wrapper round-trip on mock raw PG connection
        compat_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        compat_db.close()
        self._tmp_files.append(compat_db.name)
        raw_pg = _FakePgRawConnection(compat_db.name)
        compat = db._PgCompatConnection(raw_pg)
        try:
            compat.execute(
                """
                CREATE TABLE users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    full_name TEXT NOT NULL,
                    email TEXT UNIQUE NOT NULL
                )
                """
            )
            compat.execute("INSERT INTO users (full_name, email) VALUES (?, ?)", ("Pg User", "pg@example.com"))
            row = compat.execute("SELECT * FROM users WHERE email = ?", ("pg@example.com",)).fetchone()
            self.assertEqual(row["full_name"], "Pg User")
        finally:
            compat.close()

        # Populate source SQLite DB with records across user tables + legacy schema, then migrate twice idempotently
        src_user = db.create_user("Migrate Alice", "mig.alice@example.com", "MigratePass1!", "deaf")
        db.add_translation_history(src_user["id"], "sign_to_speech", "HELLO", "Hello", 0.99)
        db.record_learning_attempt(src_user["id"], "HELLO", "word", True)
        db.toggle_favorite_sign(src_user["id"], "WATER", "word")
        db.save_custom_sign(src_user["id"], "CUST_1", "My Sign", [0.2] * 20)
        db.save_contact_message("Mig", "mig@example.com", "Subj", "Keep my ticket safely!")
        db.reserve_tokens(src_user["id"], 5, "req-mig-1", note="test_reserve", today="2026-12-21")
        db.settle_tokens(src_user["id"], "req-mig-1", 5, 3, note="test_settle", today="2026-12-21")
        db.upsert_sign_speak_cache(
            cache_key="mig-cache-1",
            normalized_text="hello",
            sign_language="ASL",
            model="slg.3.md",
            avatar="",
            job_id="job-mig-1",
            file_id="file-mig-1",
        )

        dest_path = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        dest_path.close()
        self._tmp_files.append(dest_path.name)
        os.environ["SILENT_VOICE_DB"] = dest_path.name
        db.init_db()

        with contextlib.closing(sqlite3.connect(self._db_path)) as src_conn:
            with db.get_connection() as dest_conn:
                summary1 = mig.migrate_sqlite_connection(src_conn, dest_conn)
                summary2 = mig.migrate_sqlite_connection(src_conn, dest_conn)

        self.assertEqual(summary1["users_migrated"], 1)
        self.assertEqual(summary2["users_migrated"], 0)
        self.assertEqual(summary2["users_matched"], 1)

        migrated = db.authenticate_user("mig.alice@example.com", "MigratePass1!")
        self.assertIsNotNone(migrated)
        self.assertEqual(len(db.get_translation_history(migrated["id"])), 1)
        self.assertEqual(len(db.get_learning_progress(migrated["id"])), 1)
        self.assertEqual(len(db.get_favorite_signs(migrated["id"])), 1)
        self.assertEqual(len(db.get_custom_signs(migrated["id"])), 1)
        self.assertEqual(db.get_token_balance(migrated["id"], today="2026-12-21")["balance"], 47)
        self.assertIsNotNone(db.get_sign_speak_cache_by_key("mig-cache-1"))


if __name__ == "__main__":
    unittest.main()
