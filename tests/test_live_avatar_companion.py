"""Tests for the Live Floating Signing Avatar Companion, offline rules JSON, avatar preference, and single-instance rendering."""
import atexit
import json
import os
import tempfile
import unittest

_lac_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_lac_tmp_db.close()
os.environ["SILENT_VOICE_DB"] = _lac_tmp_db.name


def _cleanup_lac_db():
    try:
        if os.path.exists(_lac_tmp_db.name):
            os.unlink(_lac_tmp_db.name)
    except OSError:
        pass


atexit.register(_cleanup_lac_db)

import app as sv_app  # noqa: E402
import database as db  # noqa: E402
import sign_data as sd  # noqa: E402


class _CsrfTestClient:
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


class LiveAvatarCompanionTestCase(unittest.TestCase):
    """Verify companion presence across pages, offline fixed JSON rules, avatar styles, and zero chat box remnants."""

    def setUp(self):
        sv_app.reset_rate_limits()
        self._prev_db = os.environ.get("SILENT_VOICE_DB")
        tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        tmp.close()
        self._db_path = tmp.name
        os.environ["SILENT_VOICE_DB"] = self._db_path
        db.init_db()
        sv_app.app.config["TESTING"] = True

    def tearDown(self):
        sv_app.reset_rate_limits()
        if self._prev_db is None:
            os.environ.pop("SILENT_VOICE_DB", None)
        else:
            os.environ["SILENT_VOICE_DB"] = self._prev_db
        try:
            if os.path.exists(self._db_path):
                os.unlink(self._db_path)
        except OSError:
            pass

    def test_1_companion_present_on_every_page_single_instance_no_chat_window(self):
        client = _CsrfTestClient(sv_app.app.test_client())
        pages = [
            "/",
            "/about",
            "/features",
            "/translator",
            "/learning",
            "/pictograms",
            "/video-studio",
            "/dashboard",
            "/contact",
            "/auth",
            "/offline",
        ]
        for path in pages:
            res = client.get(path)
            html = res.get_data(as_text=True)
            res.close()
            self.assertEqual(res.status_code, 200)
            self.assertEqual(html.count('id="svFloatingAssistant"'), 1, f"Must have exactly 1 companion instance on {path}")
            self.assertEqual(html.count('id="svAssistantMiniAvatar"'), 1, f"Must have exactly 1 floating avatar host on {path}")
            self.assertIn('id="svAvatarCompanionCard"', html, f"Missing companion card on {path}")
            self.assertIn('id="svWalkSkipBtn"', html, f"Missing walkthrough Skip button on {path}")
            self.assertIn('id="svWalkRepeatBtn"', html, f"Missing walkthrough Repeat button on {path}")
            self.assertIn('id="svWalkStopBtn"', html, f"Missing walkthrough Stop button on {path}")
            self.assertIn('id="svCompanionQuietBtn"', html, f"Missing Quiet mode button on {path}")
            self.assertIn('id="svCompanionSignReplyBtn"', html, f"Missing camera sign reply button on {path}")
            self.assertIn('id="svCompanionTypeToggleBtn"', html, f"Missing optional type button on {path}")
            # Confirm SignAvatarPlayer script loads once per page
            self.assertEqual(html.count("/static/js/sign-avatar.js"), 1, f"Duplicate sign-avatar.js include on {path}")
            # Chat box and message history panel must be removed
            self.assertNotIn('id="svAssistantMessages"', html)
            self.assertNotIn('id="svAssistantPanel"', html)
            self.assertNotIn('id="svAssistantConfirmClearRow"', html)

    def test_2_fixed_rules_json_covers_pages_walkthroughs_events_and_valid_signs(self):
        client = _CsrfTestClient(sv_app.app.test_client())
        res = client.get("/static/data/assistant_rules.json")
        self.assertEqual(res.status_code, 200)
        rules = json.loads(res.get_data(as_text=True))
        res.close()

        catalog_keys = {s["key"].upper() for s in sd.get_all_sign_entries()}
        for req_page in ("home", "translator", "learning", "pictograms", "video_studio", "dashboard", "contact", "auth", "features", "about", "offline"):
            entry = rules["page_summaries"][req_page]
            for lang in ("en", "hi", "mr"):
                self.assertTrue(entry[lang].strip(), f"Empty {lang} summary for {req_page}")
            self.assertIn(entry["sign_key"].upper(), catalog_keys)

        required_events = (
            "camera_blocked",
            "mic_blocked",
            "no_hand_detected",
            "poor_lighting",
            "repeated_failed_signs",
            "not_signed_in",
            "unsaved_translation",
            "offline",
            "low_tokens",
            "unfinished_lesson",
            "user_stuck",
        )
        for ev_name in required_events:
            ev = rules["event_tips"][ev_name]
            self.assertIn(ev["priority"], ("problem", "advisory"))
            self.assertIn(ev["sign_key"].upper(), catalog_keys)
            self.assertTrue(ev["action"]["type"])
            for lang in ("en", "hi", "mr"):
                self.assertTrue(ev["caption"][lang].strip())
                self.assertTrue(ev["action"]["label"][lang].strip())
        self.assertIn("need help", rules["event_tips"]["user_stuck"]["caption"]["en"].lower())

        for wt_id, wt in rules["walkthroughs"].items():
            self.assertGreaterEqual(len(wt["steps"]), 2, f"Walkthrough {wt_id} must have >=2 steps")
            for step in wt["steps"]:
                self.assertTrue(step["selector"])
                self.assertIn(step["sign_key"].upper(), catalog_keys)
                for lang in ("en", "hi", "mr"):
                    self.assertTrue(step["caption"][lang].strip())

        sw_res = client.get("/sw.js")
        sw_src = sw_res.get_data(as_text=True)
        sw_res.close()
        self.assertIn("/static/data/assistant_rules.json", sw_src)

    def test_3_chosen_avatar_style_persists_and_validates_strictly(self):
        client = _CsrfTestClient(sv_app.app.test_client())
        reg = client.post(
            "/api/auth/register",
            json={"full_name": "Avatar User", "email": "avatar@example.com", "password": "password123", "role": "learner"},
        )
        self.assertEqual(reg.status_code, 201)
        self.assertEqual(reg.get_json()["user"]["avatar_style"], "cyber")

        # Invalid avatar style returns 400 cleanly
        bad = client.put("/api/profile", json={"avatar_style": "invalid_model"})
        self.assertEqual(bad.status_code, 400)

        # Valid avatar style persists across requests and injects into base.html
        ok = client.put("/api/profile", json={"avatar_style": "aurora"})
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.get_json()["user"]["avatar_style"], "aurora")

        page_res = client.get("/about")
        html = page_res.get_data(as_text=True)
        page_res.close()
        self.assertIn('window.SV_USER_AVATAR = "aurora"', html)


if __name__ == "__main__":
    unittest.main()
