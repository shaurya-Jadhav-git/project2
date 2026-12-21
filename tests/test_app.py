import os
import tempfile
import unittest

# Configure isolated temporary database before importing app
_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ["SILENT_VOICE_DB"] = _tmp_db.name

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


class SilentVoiceTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db.init_db()
        sv_app.app.config["TESTING"] = True

    def setUp(self):
        sv_app.reset_rate_limits()
        self.client = _CsrfTestClient(sv_app.app.test_client())

    def test_pages_render_200(self):
        pages = [
            "/",
            "/about",
            "/features",
            "/translator",
            "/learning",
            "/pictograms",
            "/dashboard",
            "/contact",
            "/auth",
            "/offline",
            "/manifest.json",
            "/sw.js",
        ]
        for path in pages:
            res = self.client.get(path)
            status = res.status_code
            res.close()
            self.assertEqual(status, 200, f"Expected 200 for {path}, got {status}")

    def test_home_contains_required_branding(self):
        res = self.client.get("/")
        html = res.get_data(as_text=True)
        self.assertIn("SILENT VOICE", html)
        self.assertIn("Breaking Communication Barriers, Connecting Every Voice.", html)
        self.assertIn("Communication is for Everyone.", html)
        self.assertIn("Start Translating", html)
        self.assertIn("Learn Sign Language", html)
        self.assertIn("heroAvatarStage", html)
        self.assertIn("homeDemoAvatarStage", html)
        self.assertIn("svLangSelect", html)
        self.assertIn("three.min.js", html)
        self.assertIn("sv-hero-actions", html)

    def test_3d_avatar_and_multilingual_controls_present(self):
        trans_html = self.client.get("/translator").get_data(as_text=True)
        self.assertIn("transAvatarStage", trans_html)
        self.assertIn("slowMoAvatarBtn", trans_html)
        self.assertIn("data-trans-angle", trans_html)
        self.assertIn("data-i18n=\"trans_title\"", trans_html)

        learn_html = self.client.get("/learning").get_data(as_text=True)
        self.assertIn("practiceAvatar3dStage", learn_html)
        self.assertIn("practiceAvatarSlowBtn", learn_html)
        self.assertIn("data-learn-angle", learn_html)
        self.assertIn("data-i18n=\"learn_title\"", learn_html)

        picto_html = self.client.get("/pictograms").get_data(as_text=True)
        self.assertIn("data-category-key", picto_html)
        self.assertIn("data-i18n=\"picto_title\"", picto_html)

    def test_signs_api_vocabulary(self):
        res = self.client.get("/api/signs")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(len(data["alphabets"]), 26)
        self.assertEqual(len(data["numbers"]), 10)
        self.assertGreaterEqual(len(data["words"]), 12)
        self.assertGreaterEqual(len(data["pictograms"]), 8)

    def test_auth_history_learning_favorites_flow(self):
        # Register user
        reg = self.client.post(
            "/api/auth/register",
            json={
                "full_name": "Maya Lin",
                "email": "maya@example.com",
                "password": "password123",
                "role": "deaf",
            },
        )
        self.assertEqual(reg.status_code, 201)
        self.assertEqual(reg.get_json()["user"]["full_name"], "Maya Lin")

        dashboard = self.client.get("/dashboard").get_data(as_text=True)
        self.assertIn("window.SV_IS_AUTHENTICATED = true", dashboard)
        self.assertIn("window.SV_USER_SETTINGS =", dashboard)
        self.assertIn('"speech_rate": 1.0', dashboard)

        # Duplicate registration fails with 409
        dup = self.client.post(
            "/api/auth/register",
            json={
                "full_name": "Maya Lin",
                "email": "maya@example.com",
                "password": "password123",
            },
        )
        self.assertEqual(dup.status_code, 409)

        # Update profile & settings
        prof = self.client.put(
            "/api/profile",
            json={"speech_rate": 1.2, "high_contrast": True},
        )
        self.assertEqual(prof.status_code, 200)
        self.assertTrue(prof.get_json()["user"]["high_contrast"])

        # Add translation history
        h_post = self.client.post(
            "/api/history",
            json={
                "direction": "sign_to_speech",
                "source_text": "Sign Gestures",
                "translated_text": "Hello Thank You",
                "confidence": 0.94,
            },
        )
        self.assertEqual(h_post.status_code, 201)
        item_id = h_post.get_json()["item"]["id"]

        h_get = self.client.get("/api/history")
        self.assertEqual(h_get.status_code, 200)
        self.assertEqual(len(h_get.get_json()["history"]), 1)

        # Record learning progress
        l_post = self.client.post(
            "/api/learning/progress",
            json={"sign_key": "HELLO", "category": "word", "success": True},
        )
        self.assertEqual(l_post.status_code, 200)
        self.assertEqual(l_post.get_json()["record"]["completed"], 1)

        # Toggle favorite
        fav_on = self.client.post(
            "/api/favorites/toggle",
            json={"sign_key": "HELLO", "category": "word"},
        )
        self.assertEqual(fav_on.status_code, 200)
        self.assertTrue(fav_on.get_json()["favorited"])

        fav_list = self.client.get("/api/favorites")
        self.assertEqual(len(fav_list.get_json()["favorites"]), 1)

        vector = [0.5] * 20
        custom_post = self.client.post(
            "/api/custom-signs",
            json={"sign_key": "MY_SIGN", "label": "My Sign", "feature_vector": vector},
        )
        self.assertEqual(custom_post.status_code, 201)
        custom_list = self.client.get("/api/custom-signs")
        self.assertEqual(len(custom_list.get_json()["custom_signs"]), 1)
        self.assertEqual(custom_list.get_json()["custom_signs"][0]["feature_vector"], vector)
        custom_delete = self.client.delete("/api/custom-signs/MY_SIGN")
        self.assertEqual(custom_delete.status_code, 200)

        # Delete history item
        del_res = self.client.delete(f"/api/history/{item_id}")
        self.assertEqual(del_res.status_code, 200)

        # Logout & Login
        self.client.post("/api/auth/logout")
        me_out = self.client.get("/api/auth/me")
        self.assertFalse(me_out.get_json()["authenticated"])

        login_res = self.client.post(
            "/api/auth/login",
            json={"email": "maya@example.com", "password": "password123"},
        )
        self.assertEqual(login_res.status_code, 200)
        self.assertEqual(login_res.get_json()["user"]["email"], "maya@example.com")

    def test_contact_submission(self):
        bad = self.client.post("/api/contact", json={"name": "A", "email": "bad", "subject": "", "message": ""})
        self.assertEqual(bad.status_code, 400)

        ok = self.client.post(
            "/api/contact",
            json={
                "name": "Jordan Lee",
                "email": "jordan@example.com",
                "subject": "School Accessibility",
                "message": "We would love to use Silent Voice in our classroom.",
            },
        )
        self.assertEqual(ok.status_code, 201)
        self.assertIn("Silent Voice", ok.get_json()["message"])


if __name__ == "__main__":
    unittest.main()
