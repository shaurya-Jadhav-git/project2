"""Hardening tests covering secret key policy, CSRF, rate limits, input validation, roles, and HTTPS/security headers."""
import atexit
import os
import re
import tempfile
import time
import unittest

_hardening_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_hardening_tmp_db.close()
os.environ["SIGNEXA_DB"] = _hardening_tmp_db.name


def _cleanup_hardening_db():
    try:
        if os.path.exists(_hardening_tmp_db.name):
            os.unlink(_hardening_tmp_db.name)
    except OSError:
        pass


atexit.register(_cleanup_hardening_db)

import app as sv_app  # noqa: E402
import database as db  # noqa: E402


class HardeningTestCase(unittest.TestCase):
    """One failing-then-passing test per security hardening requirement."""

    def setUp(self):
        self._prev_db = os.environ.get("SIGNEXA_DB")
        tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        tmp.close()
        self._db_path = tmp.name
        os.environ["SIGNEXA_DB"] = self._db_path
        db.init_db()
        sv_app.app.config["TESTING"] = True
        if hasattr(sv_app, "reset_rate_limits"):
            sv_app.reset_rate_limits()
        self.client = sv_app.app.test_client()

    def tearDown(self):
        if hasattr(sv_app, "reset_rate_limits"):
            sv_app.reset_rate_limits()
        if self._prev_db is None:
            os.environ.pop("SIGNEXA_DB", None)
        else:
            os.environ["SIGNEXA_DB"] = self._prev_db
        try:
            if os.path.exists(self._db_path):
                os.unlink(self._db_path)
        except OSError:
            pass

    def _get_csrf_token(self, client=None):
        c = client or self.client
        res = c.get("/")
        html = res.get_data(as_text=True)
        res.close()
        m = re.search(r'<meta\s+name="csrf-token"\s+content="([^"]+)"', html)
        return m.group(1) if m else None

    def test_1_secret_key_required_in_production_and_random_in_dev(self):
        self.assertTrue(hasattr(sv_app, "resolve_secret_key"), "resolve_secret_key() helper missing")
        saved_env = {k: os.environ.pop(k, None) for k in ("SIGNEXA_SECRET", "SIGNEXA_ENV", "FLASK_ENV", "APP_ENV")}
        try:
            # Development without SIGNEXA_SECRET -> random, never hardcoded fallback
            s1 = sv_app.resolve_secret_key()
            s2 = sv_app.resolve_secret_key()
            self.assertNotEqual(s1, "signexa-dev-secret-key-2026")
            self.assertGreaterEqual(len(s1), 32)
            self.assertNotEqual(s1, s2)

            # Production without SIGNEXA_SECRET -> RuntimeError
            os.environ["SIGNEXA_ENV"] = "production"
            with self.assertRaises(RuntimeError):
                sv_app.resolve_secret_key()

            # Production with SIGNEXA_SECRET -> uses env value
            os.environ["SIGNEXA_SECRET"] = "prod-super-secret-value-123456"
            self.assertEqual(sv_app.resolve_secret_key(), "prod-super-secret-value-123456")
        finally:
            for k, v in saved_env.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v

    def test_2_csrf_protection_enforced_and_valid_tokens_accepted(self):
        # State-changing request without CSRF token must be rejected with 403
        no_tok = self.client.post(
            "/api/contact",
            json={"name": "Alex", "email": "alex@example.com", "subject": "Test", "message": "Hello world!"},
        )
        self.assertEqual(no_tok.status_code, 403)

        # Bad CSRF token must be rejected with 403
        token = self._get_csrf_token()
        self.assertIsNotNone(token, "Expected <meta name='csrf-token'> in rendered HTML")
        bad_tok = self.client.post(
            "/api/contact",
            headers={"X-CSRF-Token": "wrong-token"},
            json={"name": "Alex", "email": "alex@example.com", "subject": "Test", "message": "Hello world!"},
        )
        self.assertEqual(bad_tok.status_code, 403)

        # Valid CSRF token succeeds
        ok_tok = self.client.post(
            "/api/contact",
            headers={"X-CSRF-Token": token},
            json={"name": "Alex", "email": "alex@example.com", "subject": "Test", "message": "Hello world!"},
        )
        self.assertEqual(ok_tok.status_code, 201)

        # Authenticated state-changing endpoints also enforce CSRF
        reg = self.client.post(
            "/api/auth/register",
            headers={"X-CSRF-Token": token},
            json={"full_name": "Csrf User", "email": "csrf@example.com", "password": "StrongPassword123!"},
        )
        self.assertEqual(reg.status_code, 201)

        for method, path, body in [
            ("PUT", "/api/profile", {"speech_rate": 1.1}),
            ("POST", "/api/history", {"direction": "pictogram", "source_text": "Yes", "translated_text": "Yes"}),
            ("DELETE", "/api/history", None),
            ("DELETE", "/api/history/1", None),
            ("POST", "/api/learning/progress", {"sign_key": "A", "category": "alphabet", "success": True}),
            ("POST", "/api/favorites/toggle", {"sign_key": "A", "category": "alphabet"}),
            ("POST", "/api/auth/logout", None),
        ]:
            blocked = self.client.open(path, method=method, json=body)
            self.assertEqual(blocked.status_code, 403, f"Expected 403 without CSRF for {method} {path}")

        new_token = self._get_csrf_token()
        self.assertNotEqual(token, new_token)
        replayed = self.client.post(
            "/api/auth/logout",
            headers={"X-CSRF-Token": token},
        )
        self.assertEqual(replayed.status_code, 403)

        logout = self.client.post(
            "/api/auth/logout",
            headers={"X-CSRF-Token": new_token},
        )
        self.assertEqual(logout.status_code, 200)
        self.assertNotEqual(new_token, self._get_csrf_token())

    def test_3_rate_limits_on_login_register_and_contact(self):
        token = self._get_csrf_token()
        self.assertIsNotNone(token, "CSRF token required to reach rate-limited handlers")

        # Exceed contact limit
        contact_statuses = []
        for i in range(15):
            res = self.client.post(
                "/api/contact",
                headers={"X-CSRF-Token": token},
                json={"name": "Alex", "email": "alex@example.com", "subject": "Hi", "message": f"Message {i} hello"},
            )
            contact_statuses.append(res.status_code)
            if res.status_code == 429:
                self.assertIn("Retry-After", res.headers)
                break
        self.assertIn(429, contact_statuses, "Expected 429 rate limit on /api/contact")

        # Exceed register limit
        reg_statuses = []
        for i in range(15):
            res = self.client.post(
                "/api/auth/register",
                headers={"X-CSRF-Token": self._get_csrf_token()},
                json={"full_name": "Test", "email": f"r{i}@example.com", "password": "StrongPassword123!"},
            )
            reg_statuses.append(res.status_code)
            if res.status_code == 429:
                break
        self.assertIn(429, reg_statuses, "Expected 429 rate limit on /api/auth/register")

        # Exceed login limit
        login_statuses = []
        for i in range(15):
            res = self.client.post(
                "/api/auth/login",
                headers={"X-CSRF-Token": self._get_csrf_token()},
                json={"email": "nobody@example.com", "password": "wrongpassword"},
            )
            login_statuses.append(res.status_code)
            if res.status_code == 429:
                break
        self.assertIn(429, login_statuses, "Expected 429 rate limit on /api/auth/login")

    def test_rate_limit_prunes_expired_ip_buckets(self):
        sv_app.reset_rate_limits()
        expired_key = ("auth_login", "192.0.2.1")
        sv_app._rate_buckets[expired_key] = [time.monotonic() - 120]
        sv_app._rate_last_cleanup = (
            time.monotonic() - sv_app._RATE_CLEANUP_INTERVAL_SECONDS - 1
        )

        token = self._get_csrf_token()
        response = self.client.post(
            "/api/contact",
            headers={"X-CSRF-Token": token},
            json={"name": "Alex", "email": "alex@example.com", "subject": "Test", "message": "Hello world!"},
        )

        self.assertEqual(response.status_code, 201)
        self.assertNotIn(expired_key, sv_app._rate_buckets)

    def test_4_invalid_input_returns_400_never_500(self):
        token = self._get_csrf_token()
        self.assertIsNotNone(token)
        headers = {"X-CSRF-Token": token}

        # Register user for authenticated validation checks
        reg = self.client.post(
            "/api/auth/register",
            headers=headers,
            json={"full_name": "Valid User", "email": "valid@example.com", "password": "StrongPassword123!"},
        )
        self.assertEqual(reg.status_code, 201)
        headers["X-CSRF-Token"] = self._get_csrf_token()

        # Non-object JSON and malformed JSON across endpoints
        for endpoint, method in [
            ("/api/auth/register", "POST"),
            ("/api/auth/login", "POST"),
            ("/api/profile", "PUT"),
            ("/api/history", "POST"),
            ("/api/learning/progress", "POST"),
            ("/api/favorites/toggle", "POST"),
            ("/api/contact", "POST"),
        ]:
            for raw in ["[1, 2, 3]", '"string"', "123", "{malformed"]:
                res = self.client.open(
                    endpoint,
                    method=method,
                    headers={**headers, "Content-Type": "application/json"},
                    data=raw,
                )
                self.assertEqual(res.status_code, 400, f"Expected 400 for {raw} on {method} {endpoint}, got {res.status_code}")

        # Bad speech_rate and speech_pitch
        for bad_profile in [
            {"speech_rate": "fast"},
            {"speech_rate": None},
            {"speech_rate": True},
            {"speech_rate": -1.0},
            {"speech_rate": 50.0},
            {"speech_pitch": "high"},
            {"speech_pitch": None},
            {"speech_pitch": -0.5},
            {"speech_pitch": 10.0},
            {"full_name": ""},
            {"full_name": ["array"]},
            {"full_name": "x" * 500},
            {"auto_speak": "not-a-bool"},
        ]:
            res = self.client.put("/api/profile", headers=headers, json=bad_profile)
            self.assertEqual(res.status_code, 400, f"Expected 400 for profile {bad_profile}, got {res.status_code}")

        # Bad confidence and very long strings on history
        for bad_hist in [
            {"direction": "sign_to_speech", "source_text": "A", "translated_text": "B", "confidence": "high"},
            {"direction": "sign_to_speech", "source_text": "A", "translated_text": "B", "confidence": None},
            {"direction": "sign_to_speech", "source_text": "A", "translated_text": "B", "confidence": 1.5},
            {"direction": "sign_to_speech", "source_text": "A", "translated_text": "B", "confidence": -0.1},
            {"direction": "invalid_dir", "source_text": "A", "translated_text": "B", "confidence": 0.9},
            {"direction": "sign_to_speech", "source_text": "A" * 2000, "translated_text": "B", "confidence": 0.9},
            {"direction": "sign_to_speech", "source_text": "A", "translated_text": "B" * 3000, "confidence": 0.9},
        ]:
            res = self.client.post("/api/history", headers=headers, json=bad_hist)
            self.assertEqual(res.status_code, 400, f"Expected 400 for history {list(bad_hist.keys())}, got {res.status_code}")

        # Very long strings on contact and register
        long_contact = self.client.post(
            "/api/contact",
            headers=headers,
            json={"name": "A" * 500, "email": "a@example.com", "subject": "Subj", "message": "Valid message"},
        )
        self.assertEqual(long_contact.status_code, 400)

        long_msg = self.client.post(
            "/api/contact",
            headers=headers,
            json={"name": "Alex", "email": "a@example.com", "subject": "Subj", "message": "M" * 5000},
        )
        self.assertEqual(long_msg.status_code, 400)

        long_pw = self.client.post(
            "/api/auth/register",
            headers=headers,
            json={"full_name": "Alex", "email": "longpw@example.com", "password": "p" * 500},
        )
        self.assertEqual(long_pw.status_code, 400)

    def test_5_role_restricted_to_allowlist_and_grants_no_extra_permissions(self):
        token = self._get_csrf_token()
        self.assertIsNotNone(token)
        headers = {"X-CSRF-Token": token}

        for bad_role in ["admin", "superuser", "staff", "moderator", ["admin"]]:
            res = self.client.post(
                "/api/auth/register",
                headers=headers,
                json={
                    "full_name": "Bad Role",
                    "email": "badrole@example.com",
                    "password": "StrongPassword123!",
                    "role": bad_role,
                },
            )
            self.assertEqual(res.status_code, 400, f"Expected 400 for disallowed role {bad_role!r}")

        # Register user A and create history
        c_a = sv_app.app.test_client()
        tok_a = self._get_csrf_token(c_a)
        c_a.post(
            "/api/auth/register",
            headers={"X-CSRF-Token": tok_a},
            json={"full_name": "User A", "email": "a_role@example.com", "password": "StrongPassword123!", "role": "deaf"},
        )
        tok_a = self._get_csrf_token(c_a)
        item_id = c_a.post(
            "/api/history",
            headers={"X-CSRF-Token": tok_a},
            json={"direction": "pictogram", "source_text": "Yes", "translated_text": "Yes"},
        ).get_json()["item"]["id"]

        # Register user B with another valid role; updating to disallowed role fails; cannot touch user A's data
        c_b = sv_app.app.test_client()
        tok_b = self._get_csrf_token(c_b)
        reg_b = c_b.post(
            "/api/auth/register",
            headers={"X-CSRF-Token": tok_b},
            json={"full_name": "User B", "email": "b_role@example.com", "password": "StrongPassword123!", "role": "hearing"},
        )
        self.assertEqual(reg_b.status_code, 201)
        tok_b = self._get_csrf_token(c_b)
        self.assertEqual(c_b.put("/api/profile", headers={"X-CSRF-Token": tok_b}, json={"role": "admin"}).status_code, 400)
        self.assertEqual(c_b.delete(f"/api/history/{item_id}", headers={"X-CSRF-Token": tok_b}).status_code, 404)

    def test_6_secure_cookies_for_https_and_security_headers(self):
        res = self.client.get("/translator")
        self.assertEqual(res.status_code, 200)

        self.assertEqual(res.headers.get("X-Content-Type-Options"), "nosniff")
        self.assertIn(res.headers.get("X-Frame-Options"), ("SAMEORIGIN", "DENY"))
        self.assertIsNotNone(res.headers.get("Referrer-Policy"))

        perm = res.headers.get("Permissions-Policy", "")
        self.assertIn("camera=(self)", perm)
        self.assertIn("microphone=(self)", perm)

        csp = res.headers.get("Content-Security-Policy", "")
        self.assertIn("https://cdn.jsdelivr.net", csp)
        self.assertIn("https://fonts.googleapis.com", csp)
        self.assertIn("https://fonts.gstatic.com", csp)
        self.assertIn("script-src", csp)

        # Verify HTTPS / production secure cookie settings
        self.assertTrue(hasattr(sv_app, "should_use_secure_cookies"), "should_use_secure_cookies() missing")
        saved_env = os.environ.get("SIGNEXA_ENV")
        saved_cookie_env = os.environ.get("SIGNEXA_COOKIE_SECURE")
        saved_cfg = sv_app.app.config.get("SESSION_COOKIE_SECURE")
        try:
            os.environ["SIGNEXA_ENV"] = "production"
            os.environ.pop("SIGNEXA_COOKIE_SECURE", None)
            self.assertTrue(sv_app.should_use_secure_cookies())

            sv_app.app.config["SESSION_COOKIE_SECURE"] = True
            self.assertTrue(sv_app.app.config["SESSION_COOKIE_HTTPONLY"])
            self.assertEqual(sv_app.app.config["SESSION_COOKIE_SAMESITE"], "Lax")

            https_client = sv_app.app.test_client()
            https_res = https_client.get("/", base_url="https://localhost")
            set_cookies = https_res.headers.getlist("Set-Cookie")
            self.assertTrue(any("Secure" in c and "HttpOnly" in c and "SameSite=Lax" in c for c in set_cookies), f"Expected Secure; HttpOnly; SameSite=Lax in {set_cookies}")
            self.assertIn("max-age=", https_res.headers.get("Strict-Transport-Security", ""))
        finally:
            sv_app.app.config["SESSION_COOKIE_SECURE"] = saved_cfg
            if saved_env is None:
                os.environ.pop("SIGNEXA_ENV", None)
            else:
                os.environ["SIGNEXA_ENV"] = saved_env
            if saved_cookie_env is None:
                os.environ.pop("SIGNEXA_COOKIE_SECURE", None)
            else:
                os.environ["SIGNEXA_COOKIE_SECURE"] = saved_cookie_env


if __name__ == "__main__":
    unittest.main()
