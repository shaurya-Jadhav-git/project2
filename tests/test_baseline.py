"""Baseline test suite covering every existing Flask route and SQLite database helper."""
import atexit
import os
import sqlite3
import tempfile
import unittest

# Configure isolated temporary database via SIGNEXA_DB BEFORE importing app
_module_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_module_tmp_db.close()
os.environ["SIGNEXA_DB"] = _module_tmp_db.name


def _cleanup_module_db():
    try:
        if os.path.exists(_module_tmp_db.name):
            os.unlink(_module_tmp_db.name)
    except OSError:
        pass


atexit.register(_cleanup_module_db)

import app as sv_app  # noqa: E402
import database as db  # noqa: E402


class _CsrfTestClient:
    """Wraps Flask test_client to attach the session CSRF token on state-changing requests."""

    def __init__(self, client):
        self._client = client

    def _get_csrf_token(self):
        res = self._client.get("/api/csrf-token")
        data = res.get_json()
        res.close()
        return data["csrf_token"]

    def open(self, *args, **kwargs):
        method = (kwargs.get("method") or "GET").upper()
        if method in ("POST", "PUT", "PATCH", "DELETE"):
            headers = dict(kwargs.pop("headers", {}) or {})
            headers.setdefault("X-CSRF-Token", self._get_csrf_token())
            kwargs["headers"] = headers
        return self._client.open(*args, **kwargs)

    def get(self, *args, **kwargs):
        return self._client.get(*args, **kwargs)

    def post(self, *args, **kwargs):
        kwargs["method"] = "POST"
        return self.open(*args, **kwargs)

    def put(self, *args, **kwargs):
        kwargs["method"] = "PUT"
        return self.open(*args, **kwargs)

    def delete(self, *args, **kwargs):
        kwargs["method"] = "DELETE"
        return self.open(*args, **kwargs)


class TempDbMixin:
    """Provides a fresh, isolated temporary SQLite database per test method."""

    def setUp(self):
        super().setUp()
        sv_app.reset_rate_limits()
        self._prev_db = os.environ.get("SIGNEXA_DB")
        tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        tmp.close()
        self._db_path = tmp.name
        os.environ["SIGNEXA_DB"] = self._db_path
        db.init_db()

    def tearDown(self):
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
        super().tearDown()


class BaselineDatabaseTestCase(TempDbMixin, unittest.TestCase):
    """Tests for every function in database.py."""

    def test_get_db_path_and_connection(self):
        self.assertEqual(db.get_db_path(), self._db_path)
        with db.get_connection() as conn:
            fk = conn.execute("PRAGMA foreign_keys").fetchone()[0]
            self.assertEqual(fk, 1)
            tables = {
                row["name"]
                for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
            }
        self.assertTrue(
            {"users", "translation_history", "learning_progress", "favorite_signs", "contact_messages"}.issubset(
                tables
            )
        )

        # Temporarily unset SIGNEXA_DB to verify default fallback path resolution
        saved = os.environ.pop("SIGNEXA_DB", None)
        try:
            self.assertEqual(db.get_db_path(), db.DEFAULT_DB_PATH)
        finally:
            if saved is not None:
                os.environ["SIGNEXA_DB"] = saved

    def test_init_db_preserves_existing_data(self):
        user = db.create_user("Priya Sharma", "priya@example.com", "secret123", "learner")
        db.init_db()
        fetched = db.get_user_by_id(user["id"])
        self.assertIsNotNone(fetched)
        self.assertEqual(fetched["email"], "priya@example.com")

    def test_create_authenticate_get_and_serialize_user(self):
        user = db.create_user("  Aarav Patel ", "AARAV@Example.com ", "pass1234", "")
        self.assertEqual(user["full_name"], "Aarav Patel")
        self.assertEqual(user["email"], "aarav@example.com")
        self.assertEqual(user["role"], "learner")
        self.assertNotIn("password_hash", user)
        self.assertTrue(user["auto_speak"])
        self.assertFalse(user["high_contrast"])

        with self.assertRaises(sqlite3.IntegrityError):
            db.create_user("Dup", "aarav@example.com", "pass1234", "deaf")

        authed = db.authenticate_user("aarav@example.com", "pass1234")
        self.assertIsNotNone(authed)
        self.assertEqual(authed["id"], user["id"])
        self.assertIsNone(db.authenticate_user("aarav@example.com", "wrong"))
        self.assertIsNone(db.authenticate_user("missing@example.com", "pass1234"))

        self.assertEqual(db.get_user_by_id(user["id"])["email"], "aarav@example.com")
        self.assertIsNone(db.get_user_by_id(999999))

        with db.get_connection() as conn:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
        serialized = db.serialize_user(row)
        self.assertEqual(serialized["id"], user["id"])
        self.assertNotIn("password_hash", serialized)

    def test_update_user_profile(self):
        user = db.create_user("Meera", "meera@example.com", "pass1234", "learner")

        # Empty updates returns unchanged user
        unchanged = db.update_user_profile(user["id"], {"ignored_field": "x"})
        self.assertEqual(unchanged["full_name"], "Meera")

        updated = db.update_user_profile(
            user["id"],
            {
                "full_name": "Meera Joshi",
                "role": "deaf",
                "preferred_voice": "Test Voice",
                "speech_rate": 1.25,
                "speech_pitch": 0.9,
                "auto_speak": False,
                "high_contrast": True,
            },
        )
        self.assertEqual(updated["full_name"], "Meera Joshi")
        self.assertEqual(updated["role"], "deaf")
        self.assertEqual(updated["preferred_voice"], "Test Voice")
        self.assertAlmostEqual(updated["speech_rate"], 1.25)
        self.assertAlmostEqual(updated["speech_pitch"], 0.9)
        self.assertFalse(updated["auto_speak"])
        self.assertTrue(updated["high_contrast"])

        self.assertIsNone(db.update_user_profile(999999, {"full_name": "Nobody"}))

    def test_translation_history_crud_and_isolation(self):
        u1 = db.create_user("User One", "u1@example.com", "pass1234")
        u2 = db.create_user("User Two", "u2@example.com", "pass1234")

        h1 = db.add_translation_history(u1["id"], "sign_to_speech", "Gestures", "Hello", 0.91)
        h2 = db.add_translation_history(u1["id"], "speech_to_sign", "Water", "WATER", 1.0)
        h_other = db.add_translation_history(u2["id"], "pictogram", "Yes", "Yes, I agree.", 1.0)

        list_u1 = db.get_translation_history(u1["id"])
        self.assertEqual([item["id"] for item in list_u1], [h2["id"], h1["id"]])
        self.assertEqual(len(db.get_translation_history(u1["id"], limit=1)), 1)

        # Cross-user deletion must fail cleanly
        self.assertFalse(db.delete_translation_history_item(u1["id"], h_other["id"]))
        self.assertFalse(db.delete_translation_history_item(u1["id"], 999999))
        self.assertTrue(db.delete_translation_history_item(u1["id"], h1["id"]))
        self.assertEqual(len(db.get_translation_history(u1["id"])), 1)

        db.clear_translation_history(u1["id"])
        self.assertEqual(db.get_translation_history(u1["id"]), [])
        self.assertEqual(len(db.get_translation_history(u2["id"])), 1)

    def test_learning_progress_and_favorites(self):
        u1 = db.create_user("Learner One", "l1@example.com", "pass1234")
        u2 = db.create_user("Learner Two", "l2@example.com", "pass1234")

        rec_fail = db.record_learning_attempt(u1["id"], "A", "alphabet", False)
        self.assertEqual(rec_fail["attempts"], 1)
        self.assertEqual(rec_fail["successes"], 0)
        self.assertEqual(rec_fail["completed"], 0)

        rec_first_ok = db.record_learning_attempt(u1["id"], "B", "alphabet", True)
        self.assertEqual(rec_first_ok["attempts"], 1)
        self.assertEqual(rec_first_ok["successes"], 1)
        self.assertEqual(rec_first_ok["completed"], 1)

        # Multiple successes on a sign guarantee completed == 1
        db.record_learning_attempt(u1["id"], "A", "alphabet", True)
        rec_a_final = db.record_learning_attempt(u1["id"], "A", "alphabet", True)
        self.assertEqual(rec_a_final["attempts"], 3)
        self.assertEqual(rec_a_final["successes"], 2)
        self.assertEqual(rec_a_final["completed"], 1)
        self.assertGreater(rec_a_final["mastery_score"], 0)

        prog_u1 = db.get_learning_progress(u1["id"])
        self.assertEqual({p["sign_key"] for p in prog_u1}, {"A", "B"})
        self.assertEqual(db.get_learning_progress(u2["id"]), [])

        fav_on = db.toggle_favorite_sign(u1["id"], "HELLO", "word")
        self.assertEqual(fav_on, {"sign_key": "HELLO", "favorited": True})
        self.assertEqual(len(db.get_favorite_signs(u1["id"])), 1)
        self.assertEqual(db.get_favorite_signs(u2["id"]), [])

        fav_off = db.toggle_favorite_sign(u1["id"], "HELLO", "word")
        self.assertEqual(fav_off, {"sign_key": "HELLO", "favorited": False})
        self.assertEqual(db.get_favorite_signs(u1["id"]), [])

    def test_save_contact_message(self):
        saved = db.save_contact_message("  Rohan ", " rohan@example.com ", " Help ", " Need info ")
        self.assertEqual(saved["name"], "Rohan")
        self.assertEqual(saved["email"], "rohan@example.com")
        self.assertEqual(saved["subject"], "Help")
        self.assertEqual(saved["message"], "Need info")
        self.assertIsNotNone(saved["id"])


class BaselineRoutesTestCase(TempDbMixin, unittest.TestCase):
    """Tests for every existing web, PWA, and API route in app.py."""

    def setUp(self):
        super().setUp()
        sv_app.app.config["TESTING"] = True
        self.client = _CsrfTestClient(sv_app.app.test_client())

    def _register_and_login(self, email="user@example.com", password="StrongPassword123!", name="Test User", role="learner"):
        return self.client.post(
            "/api/auth/register",
            json={"full_name": name, "email": email, "password": password, "role": role},
        )

    def test_all_page_and_pwa_routes(self):
        page_assertions = {
            "/": ["SIGNEXA", "heroAvatarStage", "homeDemoAvatarStage"],
            "/about": ["Privacy by Design", "Honest AI Predictions"],
            "/features": ["voiceAssistantDemo", "Quick Communication Pictograms"],
            "/translator": ["transAvatarStage", "speechToSignSection", "startCameraBtn"],
            "/learning": ["lessonsGrid", "practiceSignModal", "practiceAvatar3dStage"],
            "/pictograms": ["pictogramAutoSpeak", "data-picto-filter"],
            "/dashboard": ["window.SV_IS_AUTHENTICATED = false", "profileSettingsForm"],
            "/contact": ["contactForm", "contactSubmitBtn"],
            "/auth": ["loginForm", "signupForm"],
            "/offline": ["You are currently offline", "pictogramActiveMessage"],
        }
        for path, markers in page_assertions.items():
            res = self.client.get(path)
            html = res.get_data(as_text=True)
            res.close()
            self.assertEqual(res.status_code, 200, f"GET {path} returned {res.status_code}")
            for marker in markers:
                self.assertIn(marker, html, f"Expected {marker!r} in {path}")

        manifest_res = self.client.get("/manifest.json")
        self.assertEqual(manifest_res.status_code, 200)
        manifest_json = manifest_res.get_json()
        manifest_res.close()
        self.assertEqual(manifest_json["start_url"], "/")
        self.assertGreaterEqual(len(manifest_json["icons"]), 2)

        sw_res = self.client.get("/sw.js")
        sw_body = sw_res.get_data(as_text=True)
        sw_res.close()
        self.assertEqual(sw_res.status_code, 200)
        self.assertEqual(sw_res.headers.get("Cache-Control"), "no-cache")
        self.assertIn("OFFLINE_ASSETS", sw_body)
        self.assertIn('"/translator"', sw_body)
        self.assertIn("bootstrap@5.3.3", sw_body)
        self.assertIn("three@0.128.0", sw_body)

    def test_public_health_and_signs_api(self):
        health = self.client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.get_json(), {"status": "ok", "app": "SIGNEXA"})
        ready = self.client.get("/api/ready")
        self.assertEqual(ready.status_code, 200)
        self.assertEqual(ready.get_json()["status"], "ready")
        self.assertTrue(len(ready.headers["X-Request-ID"]) == 32)

        signs = self.client.get("/api/signs")
        self.assertEqual(signs.status_code, 200)
        payload = signs.get_json()
        self.assertEqual(len(payload["alphabets"]), 26)
        self.assertEqual(len(payload["numbers"]), 10)
        self.assertEqual(len(payload["words"]), 15)
        self.assertEqual(len(payload["pictograms"]), 12)
        self.assertEqual(len(payload["lessons"]), 4)

    def test_unauthenticated_endpoints_return_401(self):
        me = self.client.get("/api/auth/me")
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.get_json(), {"authenticated": False, "user": None})

        protected_calls = [
            ("PUT", "/api/profile", {"speech_rate": 1.1}),
            ("GET", "/api/history", None),
            ("POST", "/api/history", {"source_text": "a", "translated_text": "b"}),
            ("DELETE", "/api/history", None),
            ("DELETE", "/api/history/1", None),
            ("GET", "/api/learning/progress", None),
            ("POST", "/api/learning/progress", {"sign_key": "A", "category": "alphabet", "success": True}),
            ("GET", "/api/favorites", None),
            ("POST", "/api/favorites/toggle", {"sign_key": "A", "category": "alphabet"}),
        ]
        for method, path, body in protected_calls:
            res = self.client.open(path, method=method, json=body)
            res.close()
            self.assertEqual(res.status_code, 401, f"Expected 401 for {method} {path}, got {res.status_code}")

    def test_auth_lifecycle_and_auth_redirect(self):
        bad_name = self.client.post("/api/auth/register", json={"full_name": "A", "email": "a@b.com", "password": "password"})
        self.assertEqual(bad_name.status_code, 400)

        bad_email = self.client.post("/api/auth/register", json={"full_name": "Alice", "email": "invalid", "password": "password"})
        self.assertEqual(bad_email.status_code, 400)

        bad_pw = self.client.post("/api/auth/register", json={"full_name": "Alice", "email": "a@b.com", "password": "shortpass12"})
        self.assertEqual(bad_pw.status_code, 400)

        minimum_pw = self.client.post(
            "/api/auth/register",
            json={"full_name": "Alice", "email": "minimum@example.com", "password": "longpass1234"},
        )
        self.assertEqual(minimum_pw.status_code, 201)

        reg = self._register_and_login("alice@example.com", "StrongPassword123!", "Alice Ray", "deaf")
        self.assertEqual(reg.status_code, 201)
        self.assertNotIn("password_hash", reg.get_json()["user"])

        dup = self._register_and_login("ALICE@example.com", "StrongPassword123!", "Alice Ray", "deaf")
        self.assertEqual(dup.status_code, 409)

        me = self.client.get("/api/auth/me")
        self.assertEqual(me.status_code, 200)
        self.assertTrue(me.get_json()["authenticated"])

        # Authenticated /auth redirects to /dashboard
        auth_redir = self.client.get("/auth", follow_redirects=False)
        auth_redir.close()
        self.assertEqual(auth_redir.status_code, 302)
        self.assertIn("/dashboard", auth_redir.headers.get("Location", ""))

        logout = self.client.post("/api/auth/logout")
        self.assertEqual(logout.status_code, 200)
        self.assertFalse(self.client.get("/api/auth/me").get_json()["authenticated"])

        # Login validation & failure paths
        self.assertEqual(self.client.post("/api/auth/login", json={"email": "", "password": ""}).status_code, 400)
        self.assertEqual(
            self.client.post("/api/auth/login", json={"email": "alice@example.com", "password": "wrong"}).status_code,
            401,
        )

        ok_login = self.client.post("/api/auth/login", json={"email": "alice@example.com", "password": "StrongPassword123!"})
        self.assertEqual(ok_login.status_code, 200)
        self.assertEqual(ok_login.get_json()["user"]["role"], "deaf")

    def test_profile_and_high_contrast_rendering(self):
        self._register_and_login("hc@example.com", "StrongPassword123!", "HC User", "learner")

        res = self.client.put(
            "/api/profile",
            json={
                "full_name": "HC Updated",
                "role": "hard_of_hearing",
                "preferred_voice": "Voice A",
                "speech_rate": 1.3,
                "speech_pitch": 1.1,
                "auto_speak": False,
                "high_contrast": True,
            },
        )
        self.assertEqual(res.status_code, 200)
        user = res.get_json()["user"]
        self.assertEqual(user["full_name"], "HC Updated")
        self.assertEqual(user["role"], "hard_of_hearing")
        self.assertTrue(user["high_contrast"])
        self.assertFalse(user["auto_speak"])

        home_html = self.client.get("/").get_data(as_text=True)
        self.assertIn('class="high-contrast"', home_html)

        dash_html = self.client.get("/dashboard").get_data(as_text=True)
        self.assertIn("window.SV_IS_AUTHENTICATED = true", dash_html)
        self.assertIn('"preferred_voice": "Voice A"', dash_html)

    def test_history_routes_validation_isolation_and_clear(self):
        # Create second user first in separate client so data belongs to user 2
        other_client = _CsrfTestClient(sv_app.app.test_client())
        other_client.post(
            "/api/auth/register",
            json={"full_name": "Other", "email": "other@example.com", "password": "StrongPassword123!"},
        )
        other_item = other_client.post(
            "/api/history",
            json={"direction": "pictogram", "source_text": "Yes", "translated_text": "Yes, I agree."},
        ).get_json()["item"]

        self._register_and_login("hist@example.com", "StrongPassword123!", "Hist User")

        bad_post = self.client.post("/api/history", json={"source_text": "", "translated_text": "hi"})
        self.assertEqual(bad_post.status_code, 400)

        p1 = self.client.post(
            "/api/history",
            json={"direction": "sign_to_speech", "source_text": "Signs", "translated_text": "Hello", "confidence": 0.9},
        )
        p2 = self.client.post(
            "/api/history",
            json={"direction": "speech_to_sign", "source_text": "Help", "translated_text": "HELP", "confidence": 1.0},
        )
        self.assertEqual(p1.status_code, 201)
        self.assertEqual(p2.status_code, 201)
        id1 = p1.get_json()["item"]["id"]

        items = self.client.get("/api/history").get_json()["history"]
        self.assertEqual(len(items), 2)

        # Cannot delete another user's item or nonexistent item
        self.assertEqual(self.client.delete(f"/api/history/{other_item['id']}").status_code, 404)
        self.assertEqual(self.client.delete("/api/history/999999").status_code, 404)

        self.assertEqual(self.client.delete(f"/api/history/{id1}").status_code, 200)
        self.assertEqual(len(self.client.get("/api/history").get_json()["history"]), 1)

        clear_res = self.client.delete("/api/history")
        self.assertEqual(clear_res.status_code, 200)
        self.assertEqual(self.client.get("/api/history").get_json()["history"], [])

        # Other user's history remains intact
        self.assertEqual(len(other_client.get("/api/history").get_json()["history"]), 1)

    def test_learning_progress_and_favorites_routes(self):
        self._register_and_login("learn@example.com", "StrongPassword123!", "Learner")

        self.assertEqual(self.client.post("/api/learning/progress", json={"sign_key": ""}).status_code, 400)
        prog_res = self.client.post(
            "/api/learning/progress",
            json={"sign_key": "hello", "category": "WORD", "success": True},
        )
        self.assertEqual(prog_res.status_code, 200)
        rec = prog_res.get_json()["record"]
        self.assertEqual(rec["sign_key"], "HELLO")
        self.assertEqual(rec["category"], "word")
        self.assertEqual(rec["completed"], 1)

        prog_list = self.client.get("/api/learning/progress")
        self.assertEqual(prog_list.status_code, 200)
        self.assertEqual(len(prog_list.get_json()["progress"]), 1)

        self.assertEqual(self.client.post("/api/favorites/toggle", json={"sign_key": ""}).status_code, 400)
        fav_on = self.client.post("/api/favorites/toggle", json={"sign_key": "a", "category": "ALPHABET"})
        self.assertEqual(fav_on.status_code, 200)
        self.assertEqual(fav_on.get_json(), {"sign_key": "A", "favorited": True})
        self.assertEqual(len(self.client.get("/api/favorites").get_json()["favorites"]), 1)

        fav_off = self.client.post("/api/favorites/toggle", json={"sign_key": "A", "category": "alphabet"})
        self.assertEqual(fav_off.status_code, 200)
        self.assertEqual(fav_off.get_json(), {"sign_key": "A", "favorited": False})
        self.assertEqual(self.client.get("/api/favorites").get_json()["favorites"], [])

    def test_contact_route_validation_and_persistence(self):
        bad_cases = [
            {"name": "A", "email": "a@b.com", "subject": "Hi", "message": "Hello world"},
            {"name": "Alex", "email": "invalid", "subject": "Hi", "message": "Hello world"},
            {"name": "Alex", "email": "a@b.com", "subject": "H", "message": "Hello world"},
            {"name": "Alex", "email": "a@b.com", "subject": "Hi", "message": "Hey"},
        ]
        for payload in bad_cases:
            res = self.client.post("/api/contact", json=payload)
            self.assertEqual(res.status_code, 400)

        ok = self.client.post(
            "/api/contact",
            json={
                "name": "Alex",
                "email": "alex@example.com",
                "subject": "Feedback",
                "message": "Great two-way sign translator!",
            },
        )
        self.assertEqual(ok.status_code, 201)
        ticket = ok.get_json()["ticket"]
        self.assertEqual(ticket["email"], "alex@example.com")
        self.assertEqual(ticket["subject"], "Feedback")


if __name__ == "__main__":
    unittest.main()
