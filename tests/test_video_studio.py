"""Tests for Video Studio cost estimation, confirmation, limits, cancellation/failure refunds, valid sign keys, history isolation, and browser integration."""
import atexit
import os
import tempfile
import unittest

_vs_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_vs_tmp_db.close()
os.environ["SILENT_VOICE_DB"] = _vs_tmp_db.name


def _cleanup_vs_db():
    try:
        if os.path.exists(_vs_tmp_db.name):
            os.unlink(_vs_tmp_db.name)
    except OSError:
        pass


atexit.register(_cleanup_vs_db)

import app as sv_app  # noqa: E402
import database as db  # noqa: E402
import sign_data as sd  # noqa: E402
from ai import AIConfig, AIService, FakeAIProvider  # noqa: E402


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

    def delete(self, *args, **kwargs):
        kwargs["method"] = "DELETE"
        return self.open(*args, **kwargs)


class VideoStudioTestCase(unittest.TestCase):
    """Tests for Video Studio workflow, token economy, quotas, valid keys, unverified labels, and history."""

    def setUp(self):
        sv_app.reset_rate_limits()
        self._prev_db = os.environ.get("SILENT_VOICE_DB")
        tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        tmp.close()
        self._db_path = tmp.name
        os.environ["SILENT_VOICE_DB"] = self._db_path
        self._saved_env = {
            k: os.environ.pop(k, None)
            for k in (
                "SV_TOKENS_DAILY_FREE",
                "SV_TOKENS_PER_REQUEST_MAX",
                "SV_TOKENS_USER_DAILY_CAP",
                "SV_VIDEO_DAILY_LIMIT",
                "SV_VIDEO_MAX_WORDS",
                "SV_VIDEO_MAX_SECONDS",
                "SV_TOKENS_TODAY_OVERRIDE",
            )
        }
        db.init_db()
        sv_app.app.config["TESTING"] = True
        sv_app.app.config.pop("SV_AI_SERVICE", None)

    def tearDown(self):
        sv_app.app.config.pop("SV_AI_SERVICE", None)
        sv_app.reset_rate_limits()
        for k, v in self._saved_env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        if self._prev_db is None:
            os.environ.pop("SILENT_VOICE_DB", None)
        else:
            os.environ["SILENT_VOICE_DB"] = self._prev_db
        try:
            if os.path.exists(self._db_path):
                os.unlink(self._db_path)
        except OSError:
            pass

    def _new_user_client(self, email="vs@example.com", name="Video User"):
        c = _CsrfTestClient(sv_app.app.test_client())
        res = c.post(
            "/api/auth/register",
            json={"full_name": name, "email": email, "password": "password123", "role": "learner"},
        )
        self.assertEqual(res.status_code, 201)
        return c, res.get_json()["user"]

    def test_1_video_studio_page_assistant_reachability_and_browser_checks(self):
        client, _ = self._new_user_client("navvs@example.com")
        page = client.get("/video-studio")
        html = page.get_data(as_text=True)
        page.close()
        self.assertEqual(page.status_code, 200)
        for marker in (
            "svFloatingAssistant",
            "/static/js/video-studio.js",
            "vsEstimateBtn",
            "vsConfirmGenerateBtn",
            "vsScriptEditor",
            "vsRecordBtn",
            "vsSupportAlert",
            "vsHistoryList",
            "vsCameraToggleBtn",
            "vsCameraPip",
            "vsCameraIncludeCheck",
        ):
            self.assertIn(marker, html)

        # Service worker precaches Video Studio
        sw_res = client.get("/sw.js")
        sw_text = sw_res.get_data(as_text=True)
        sw_res.close()
        self.assertIn("/video-studio", sw_text)
        self.assertIn("/static/js/video-studio.js", sw_text)

        # Assistant action allows reaching Video Studio cleanly
        sv_app.app.config["SV_AI_SERVICE"] = AIService(config=AIConfig(reviewer_model=""), provider=FakeAIProvider())
        chat = client.post(
            "/api/assistant/chat",
            json={"query": "make a video asking for water", "page": "home", "stream": False},
        )
        self.assertEqual(chat.status_code, 200)
        actions = chat.get_json().get("actions") or []
        open_vs = [a for a in actions if a.get("type") == "open_page" and a.get("page") == "video_studio"]
        self.assertTrue(open_vs, f"Expected open_page action to video_studio, got {actions}")
        self.assertEqual(open_vs[0]["path"], "/video-studio")

        # Verify client JS includes capability checks and MediaRecorder export
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(root, "static", "js", "video-studio.js"), "r", encoding="utf-8") as fh:
            vs_js = fh.read()
        for tok in (
            "MediaRecorder",
            "captureStream",
            "isTypeSupported",
            "video/mp4",
            "video/webm",
            "URL.createObjectURL",
            "getUserMedia",
            "cameraIncludeCheck",
            "cameraPreview",
        ):
            self.assertIn(tok, vs_js)

    def test_2_cost_estimate_confirmation_caps_and_daily_limits(self):
        os.environ["SV_TOKENS_DAILY_FREE"] = "50"
        os.environ["SV_VIDEO_DAILY_LIMIT"] = "2"
        os.environ["SV_VIDEO_MAX_WORDS"] = "12"
        client, _ = self._new_user_client("limits@example.com")

        sv_app.app.config["SV_AI_SERVICE"] = AIService(
            config=AIConfig(reviewer_model=""),
            provider=FakeAIProvider(usage_override={"sv-primary-v1": 4}),
        )

        # Estimate reports cost without spending tokens
        est = client.post("/api/video-studio/estimate", json={"prompt": "a video for asking for water"})
        self.assertEqual(est.status_code, 200)
        est_data = est.get_json()
        self.assertGreater(est_data["estimated_tokens"], 0)
        self.assertEqual(est_data["balance"], 50)
        self.assertTrue(est_data["can_afford"])
        self.assertTrue(est_data["within_daily_limit"])
        self.assertEqual(client.get("/api/tokens/balance").get_json()["balance"], 50)

        # Generating without explicit confirmation must fail with 400 and leave balance unchanged
        unconf = client.post(
            "/api/video-studio/generate",
            json={"prompt": "a video for asking for water", "confirmed": False},
        )
        self.assertEqual(unconf.status_code, 400)
        self.assertEqual(client.get("/api/tokens/balance").get_json()["balance"], 50)

        # Confirmed video 1 & 2 succeed; daily limit = 2 blocks 3rd video
        g1 = client.post(
            "/api/video-studio/generate",
            json={"prompt": "a video for asking for water", "confirmed": True},
        )
        self.assertEqual(g1.status_code, 200)
        self.assertEqual(g1.get_json()["balance"], 46)
        self.assertLessEqual(g1.get_json()["word_count"], 12)

        g2 = client.post(
            "/api/video-studio/generate",
            json={"prompt": "a video for emergency hospital help", "confirmed": True},
        )
        self.assertEqual(g2.status_code, 200)
        self.assertEqual(g2.get_json()["videos_used_today"], 2)

        # 3rd attempt hits daily video limit cleanly with 429 and charges 0 tokens
        g3 = client.post(
            "/api/video-studio/generate",
            json={"prompt": "a video for saying hello", "confirmed": True},
        )
        self.assertEqual(g3.status_code, 429)
        self.assertEqual(g3.get_json()["code"], "video_daily_limit")
        self.assertEqual(client.get("/api/tokens/balance").get_json()["balance"], 42)

        # Deleting a generated video removes it from history without resetting the daily limit
        p1_id = g1.get_json()["project"]["id"]
        self.assertEqual(client.delete(f"/api/video-studio/history/{p1_id}").status_code, 200)
        hist_after_del = client.get("/api/video-studio/history").get_json()
        self.assertEqual(len(hist_after_del["projects"]), 1)
        self.assertEqual(hist_after_del["videos_used_today"], 2)
        g4 = client.post(
            "/api/video-studio/generate",
            json={"prompt": "a video for saying hello", "confirmed": True},
        )
        self.assertEqual(g4.status_code, 429)

        # Length limit blocks manually saving an oversized script
        long_script = " ".join(["hello"] * 15)
        too_long = client.post(
            "/api/video-studio/history",
            json={"script_text": long_script, "prompt": "long test"},
        )
        self.assertEqual(too_long.status_code, 400)

    def test_3_cancel_and_failure_refund_tokens_and_keep_quota(self):
        os.environ["SV_TOKENS_DAILY_FREE"] = "30"
        os.environ["SV_VIDEO_DAILY_LIMIT"] = "2"
        client, _ = self._new_user_client("refundvs@example.com")

        # Reserve -> Cancel refunds tokens and does not count against daily quota
        res = client.post(
            "/api/video-studio/reserve",
            json={"prompt": "a video for asking for water", "confirmed": True},
        )
        self.assertEqual(res.status_code, 200)
        res_data = res.get_json()
        self.assertLess(res_data["balance"], 30)

        can = client.post(
            "/api/video-studio/cancel",
            json={"request_id": res_data["request_id"], "reason": "user_cancelled"},
        )
        self.assertEqual(can.status_code, 200)
        can_data = can.get_json()
        self.assertTrue(can_data["refunded"])
        self.assertEqual(can_data["balance"], 30)
        self.assertEqual(can_data["user_daily_spent"], 0)
        self.assertEqual(client.get("/api/video-studio/history").get_json()["videos_used_today"], 0)

        # AI provider failure after reserve -> refunds 100% of tokens
        sv_app.app.config["SV_AI_SERVICE"] = AIService(
            config=AIConfig(max_retries=0),
            provider=FakeAIProvider(fail_models={"sv-primary-v1", "sv-fallback-v1"}),
        )
        fail_res = client.post(
            "/api/video-studio/generate",
            json={"prompt": "a video for water", "confirmed": True},
        )
        self.assertEqual(fail_res.status_code, 502)
        bal = client.get("/api/tokens/balance").get_json()
        self.assertEqual(bal["balance"], 30)
        self.assertEqual(bal["user_daily_spent"], 0)
        self.assertEqual(client.get("/api/video-studio/history").get_json()["videos_used_today"], 0)

    def test_4_script_uses_only_valid_sign_keys_and_labels_unverified_signs(self):
        client, admin_user = self._new_user_client("validkeys@example.com", "Human Reviewer")
        catalog_keys = {s["key"].upper() for s in sd.get_all_sign_entries()}

        sv_app.app.config["SV_AI_SERVICE"] = AIService(
            config=AIConfig(reviewer_model=""),
            provider=FakeAIProvider(),
        )
        gen = client.post(
            "/api/video-studio/generate",
            json={"prompt": "a video for asking for water", "sign_language": "ASL", "confirmed": True},
        )
        self.assertEqual(gen.status_code, 200)
        data = gen.get_json()
        self.assertTrue(data["sign_keys"], "Expected non-empty sign keys in generated video script")
        self.assertTrue(set(data["sign_keys"]).issubset(catalog_keys))
        self.assertTrue(data["has_unverified_signs"])
        self.assertGreater(len(data["unverified_keys"]), 0)

        # Even if provider emits prose with unmapped tokens, planner uses only valid catalog keys
        sv_app.app.config["SV_AI_SERVICE"] = AIService(
            config=AIConfig(reviewer_model=""),
            provider=FakeAIProvider(canned_responses={"sv-primary-v1": "Hello help WATER book"}),
        )
        gen2 = client.post(
            "/api/video-studio/generate",
            json={"prompt": "ask for water", "sign_language": "ASL", "confirmed": True},
        )
        self.assertEqual(gen2.status_code, 200)
        d2 = gen2.get_json()
        self.assertTrue(set(d2["sign_keys"]).issubset(catalog_keys))

        # When human reviewer marks HELP verified, script with only HELP loses unverified flag
        admin_user = db.set_user_admin(admin_user["id"], True)
        db.set_sign_review("HELP", admin_user, "verified", "NIDCD Verified Citation", is_human_reviewer=True)
        only_help = client.post(
            "/api/video-studio/history",
            json={"script_text": "Help", "prompt": "Need help", "sign_language": "ASL"},
        )
        self.assertEqual(only_help.status_code, 201)
        self.assertFalse(only_help.get_json()["project"]["has_unverified_signs"])

        # Adding an unverified sign (WATER) marks project as containing unverified signs
        with_unverified = client.post(
            "/api/video-studio/history",
            json={"project_id": only_help.get_json()["project"]["id"], "script_text": "Help water", "sign_language": "ASL"},
        )
        self.assertEqual(with_unverified.status_code, 200)
        self.assertTrue(with_unverified.get_json()["project"]["has_unverified_signs"])
        self.assertIn("WATER", with_unverified.get_json()["project"]["unverified_keys"])

    def test_5_video_history_persistence_rerender_and_cross_user_isolation(self):
        client_a, _ = self._new_user_client("vsa@example.com", "User A")
        client_b, _ = self._new_user_client("vsb@example.com", "User B")

        saved = client_a.post(
            "/api/video-studio/history",
            json={
                "prompt": "Asking for water",
                "script_text": "Hello please water thank you",
                "sign_language": "ASL",
                "include_captions": True,
                "include_audio": True,
                "preferred_format": "mp4",
                "speed": 1.25,
            },
        )
        self.assertEqual(saved.status_code, 201)
        pid = saved.get_json()["project"]["id"]

        hist_a = client_a.get("/api/video-studio/history").get_json()["projects"]
        self.assertEqual(len(hist_a), 1)
        self.assertEqual(hist_a[0]["preferred_format"], "mp4")
        self.assertTrue(hist_a[0]["include_captions"])
        self.assertTrue(hist_a[0]["include_audio"])
        self.assertAlmostEqual(hist_a[0]["speed"], 1.25)

        # User B cannot view, update, or delete User A's video project
        self.assertEqual(client_b.get("/api/video-studio/history").get_json()["projects"], [])
        self.assertEqual(client_b.get(f"/api/video-studio/history/{pid}").status_code, 404)
        self.assertEqual(client_b.delete(f"/api/video-studio/history/{pid}").status_code, 404)
        self.assertEqual(len(client_a.get("/api/video-studio/history").get_json()["projects"]), 1)

        # User A can delete their own history project
        self.assertEqual(client_a.delete(f"/api/video-studio/history/{pid}").status_code, 200)
        self.assertEqual(client_a.get("/api/video-studio/history").get_json()["projects"], [])


if __name__ == "__main__":
    unittest.main()
