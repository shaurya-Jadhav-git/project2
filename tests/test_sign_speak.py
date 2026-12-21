import base64
import io
import json
import os
import tempfile
import time
import unittest

_ss_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_ss_tmp_db.close()
os.environ["SILENT_VOICE_DB"] = _ss_tmp_db.name

import app as sv_app  # noqa: E402
import database as db  # noqa: E402
from sign_speak_client import SignSpeakClient, SignSpeakConfig, SignSpeakTimeoutError  # noqa: E402


class _CsrfClient:
    def __init__(self, client):
        self._client = client

    def _csrf(self):
        res = self._client.get("/api/csrf-token")
        tok = res.get_json()["csrf_token"]
        res.close()
        return tok

    def get(self, *args, **kwargs):
        return self._client.get(*args, **kwargs)

    def post(self, *args, **kwargs):
        headers = dict(kwargs.pop("headers", {}) or {})
        headers.setdefault("X-CSRF-Token", self._csrf())
        kwargs["headers"] = headers
        return self._client.post(*args, **kwargs)


class SignSpeakIntegrationTestCase(unittest.TestCase):
    def setUp(self):
        sv_app.reset_rate_limits()
        self._prev_db = os.environ.get("SILENT_VOICE_DB")
        tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        tmp.close()
        self._db_path = tmp.name
        os.environ["SILENT_VOICE_DB"] = self._db_path
        db.init_db()
        sv_app.app.config["TESTING"] = True
        sv_app.app.config.pop("SV_SIGN_SPEAK_CLIENT", None)
        self.client = _CsrfClient(sv_app.app.test_client())
        self.root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

    def tearDown(self):
        sv_app.app.config.pop("SV_SIGN_SPEAK_CLIENT", None)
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

    def test_unconfigured_status_and_no_frontend_api_key_exposure(self):
        prev_key = os.environ.pop("SIGN_SPEAK_API_KEY", None)
        try:
            res = self.client.get("/api/sign-speak/status")
            self.assertEqual(res.status_code, 200)
            data = res.get_json()
            self.assertFalse(data["configured"])
            self.assertFalse(data["text_to_sign"])
            self.assertFalse(data["video_to_text"])

            gen_res = self.client.post("/api/sign-speak/generate", json={"text": "Hello", "sign_language": "ASL"})
            self.assertEqual(gen_res.status_code, 503)
            self.assertTrue(gen_res.get_json()["fallback"])

            # Ensure SIGN_SPEAK_API_KEY secret value never appears in HTML/JS templates or .env.example
            trans_html = self.client.get("/translator").get_data(as_text=True)
            self.assertNotIn("SIGN_SPEAK_API_KEY", trans_html)
            with open(os.path.join(self.root, "static", "js", "translator.js"), "r", encoding="utf-8") as fh:
                self.assertNotIn("SIGN_SPEAK_API_KEY", fh.read())
            with open(os.path.join(self.root, ".env.example"), "r", encoding="utf-8") as fh:
                env_txt = fh.read()
            self.assertIn("SIGN_SPEAK_API_KEY=", env_txt)
        finally:
            if prev_key is not None:
                os.environ["SIGN_SPEAK_API_KEY"] = prev_key

    def test_generation_polling_caching_video_proxy_and_isl_separation(self):
        calls = []
        poll_count = {"gen": 0}
        now_exp = int(time.time()) + 300

        def mock_transport(method, url, *, headers=None, body=None, timeout=15.0):
            calls.append((method, url, headers or {}, body))
            assert (headers or {}).get("Authorization") == "Bearer test-signspeak-secret" or url.startswith("https://cdn.sign-speak.local/")
            if url.endswith("/models"):
                return 200, {}, json.dumps({
                    "object": "list",
                    "data": [
                        {"id": "slg.3.md", "object": "model", "modality": "slg", "status": "active"},
                        {"id": "iris.5.glance", "object": "model", "modality": "slr", "status": "active"},
                    ],
                }).encode("utf-8")
            if url.endswith("/languages"):
                return 200, {}, json.dumps({
                    "object": "list",
                    "data": [
                        {"code": "ase", "object": "language", "name": "American Sign Language", "kind": "sign", "status": "active"},
                        {"code": "en", "object": "language", "name": "English", "kind": "spoken", "status": "active"},
                    ],
                }).encode("utf-8")
            if url.endswith("/usage"):
                return 200, {}, json.dumps({
                    "object": "usage_report",
                    "quota": {"period": "rolling_30d", "input_seconds": {"limit_seconds": 3600, "used_seconds": 12.5}},
                    "data": [],
                }).encode("utf-8")
            if url.endswith("/sign/generations") and method == "POST":
                req_json = json.loads(body.decode("utf-8"))
                self.assertEqual(req_json["model"], "slg.3.md")
                self.assertEqual(req_json["input"], {"text": "Hello world"})
                self.assertIn("Idempotency-Key", headers)
                return 202, {"location": "/v1/sign/generations/slggen_abc1"}, json.dumps({
                    "id": "slggen_abc1",
                    "object": "sign.generation",
                    "status": "queued",
                    "model": "slg.3.md",
                    "created_at": 1767225600,
                }).encode("utf-8")
            if url.endswith("/sign/generations/slggen_abc1") and method == "GET":
                poll_count["gen"] += 1
                if poll_count["gen"] == 1:
                    return 200, {}, json.dumps({
                        "id": "slggen_abc1",
                        "object": "sign.generation",
                        "status": "in_progress",
                        "model": "slg.3.md",
                        "created_at": 1767225600,
                    }).encode("utf-8")
                return 200, {}, json.dumps({
                    "id": "slggen_abc1",
                    "object": "sign.generation",
                    "status": "completed",
                    "model": "slg.3.md",
                    "created_at": 1767225600,
                    "completed_at": 1767225605,
                    "output": {
                        "file_id": "file_mp4_1",
                        "url": "https://cdn.sign-speak.local/video1.mp4",
                        "expires_at": now_exp,
                        "mime_type": "video/mp4",
                        "duration_sec": 2.4,
                    },
                    "segments": [{"id": "seg_1", "start": 0.0, "end": 2.4, "text": "Hello world"}],
                    "usage": {"input_seconds": 2.4},
                }).encode("utf-8")
            if url == "https://cdn.sign-speak.local/video1.mp4":
                return 200, {"content-type": "video/mp4"}, b"FAKE_MP4_BYTES_123"
            return 404, {}, b"{}"

        cfg = SignSpeakConfig(
            api_key="test-signspeak-secret",
            base_url="https://api.sign-speak.com/v1",
            poll_wait_seconds=5.0,
            poll_interval_seconds=0.05,
        )
        sv_app.app.config["SV_SIGN_SPEAK_CLIENT"] = SignSpeakClient(config=cfg, transport=mock_transport)

        # Status check confirms ASL only, not ISL
        st = self.client.get("/api/sign-speak/status").get_json()
        self.assertTrue(st["configured"])
        self.assertTrue(st["text_to_sign"])
        self.assertTrue(st["video_to_text"])
        self.assertTrue(st["asl_supported"])
        self.assertFalse(st["isl_supported"])

        # ISL must be rejected and fall back to local ISL 3D avatar (never labeled as ASL)
        isl_res = self.client.post("/api/sign-speak/generate", json={"text": "Namaste", "sign_language": "ISL"})
        self.assertEqual(isl_res.status_code, 400)
        self.assertTrue(isl_res.get_json()["fallback"])
        self.assertFalse(any(c[0] == "POST" and "/sign/generations" in c[1] for c in calls))

        # First ASL request polls queued -> in_progress -> completed
        r1 = self.client.post("/api/sign-speak/generate", json={"text": "  Hello   world ", "sign_language": "ASL"})
        self.assertEqual(r1.status_code, 200)
        d1 = r1.get_json()
        self.assertEqual(d1["status"], "completed")
        self.assertFalse(d1["cached"])
        self.assertEqual(d1["sign_language"], "ASL")
        self.assertTrue(d1["video_url"].startswith("/api/sign-speak/video/"))

        # Repeated phrase hits DB cache without submitting a second POST /sign/generations
        post_count_before = sum(1 for c in calls if c[0] == "POST" and "/sign/generations" in c[1])
        r2 = self.client.post("/api/sign-speak/generate", json={"text": "hello world", "sign_language": "ASL"})
        self.assertEqual(r2.status_code, 200)
        d2 = r2.get_json()
        self.assertTrue(d2["cached"])
        self.assertEqual(d2["video_url"], d1["video_url"])
        post_count_after = sum(1 for c in calls if c[0] == "POST" and "/sign/generations" in c[1])
        self.assertEqual(post_count_before, post_count_after)

        # Video proxy returns proxied MP4 bytes from 'self'
        vid_res = self.client.get(d1["video_url"])
        self.assertEqual(vid_res.status_code, 200)
        self.assertEqual(vid_res.data, b"FAKE_MP4_BYTES_123")
        self.assertIn("video/mp4", vid_res.content_type)
        vid_res.close()

    def test_video_to_text_requires_explicit_consent_and_handles_polling(self):
        calls = []

        def mock_transport(method, url, *, headers=None, body=None, timeout=15.0):
            calls.append((method, url))
            if url.endswith("/models"):
                return 200, {}, json.dumps({
                    "object": "list",
                    "data": [
                        {"id": "slg.3.md", "object": "model", "modality": "slg", "status": "active"},
                        {"id": "iris.5.glance", "object": "model", "modality": "slr", "status": "active"},
                    ],
                }).encode("utf-8")
            if url.endswith("/languages"):
                return 200, {}, json.dumps({"object": "list", "data": [{"code": "ase", "kind": "sign", "status": "active"}]}).encode("utf-8")
            if url.endswith("/usage"):
                return 403, {}, json.dumps({"error": {"type": "permission_error", "code": "wrong_key_type", "message": "Forbidden for pk"}}).encode("utf-8")
            if url.endswith("/sign/translations") and method == "POST":
                req_json = json.loads(body.decode("utf-8"))
                self.assertEqual(req_json["model"], "iris.5.glance")
                self.assertEqual(req_json["input"]["mime_type"], "video/webm")
                return 202, {}, json.dumps({
                    "id": "slrtx_99",
                    "object": "sign.translation",
                    "status": "queued",
                    "model": "iris.5.glance",
                    "created_at": 1767225600,
                }).encode("utf-8")
            if url.endswith("/sign/translations/slrtx_99") and method == "GET":
                return 200, {}, json.dumps({
                    "id": "slrtx_99",
                    "object": "sign.translation",
                    "status": "completed",
                    "model": "iris.5.glance",
                    "sign_language": "ase",
                    "language": "en",
                    "text": "Hello, thank you!",
                    "confidence": 0.91,
                    "segments": [{"id": "seg_9", "start": 0.0, "end": 1.8, "text": "Hello, thank you!"}],
                }).encode("utf-8")
            return 404, {}, b"{}"

        cfg = SignSpeakConfig(api_key="test-key", poll_wait_seconds=5.0, poll_interval_seconds=0.05)
        sv_app.app.config["SV_SIGN_SPEAK_CLIENT"] = SignSpeakClient(config=cfg, transport=mock_transport)

        # Without consent_confirmed=true -> 400 and ZERO Sign-Speak translation API calls
        no_consent = self.client.post(
            "/api/sign-speak/translate",
            data={"consent_confirmed": "false", "sign_language": "ASL", "file": (io.BytesIO(b"webmbytes"), "clip.webm")},
            content_type="multipart/form-data",
        )
        self.assertEqual(no_consent.status_code, 400)
        self.assertEqual(no_consent.get_json()["code"], "consent_required")
        self.assertFalse(any("/sign/translations" in c[1] for c in calls))

        # With explicit consent_confirmed=true -> succeeds and returns ASL text
        ok = self.client.post(
            "/api/sign-speak/translate",
            data={"consent_confirmed": "true", "sign_language": "ASL", "file": (io.BytesIO(b"webmbytes"), "clip.webm")},
            content_type="multipart/form-data",
        )
        self.assertEqual(ok.status_code, 200)
        payload = ok.get_json()
        self.assertEqual(payload["status"], "completed")
        self.assertEqual(payload["text"], "Hello, thank you!")
        self.assertEqual(payload["sign_language"], "ASL")

    def test_timeout_rate_limit_and_quota_trigger_fallback(self):
        def timeout_transport(*_args, **_kwargs):
            raise SignSpeakTimeoutError("Timed out")

        cfg = SignSpeakConfig(api_key="test-key", poll_wait_seconds=0.2, poll_interval_seconds=0.05)
        sv_app.app.config["SV_SIGN_SPEAK_CLIENT"] = SignSpeakClient(config=cfg, transport=timeout_transport)
        res_to = self.client.post("/api/sign-speak/generate", json={"text": "Help", "sign_language": "ASL"})
        self.assertEqual(res_to.status_code, 504)
        self.assertTrue(res_to.get_json()["fallback"])

        def quota_transport(method, url, **_kwargs):
            if url.endswith("/models") or url.endswith("/languages") or url.endswith("/usage"):
                return 200, {}, json.dumps({"object": "list", "data": []}).encode("utf-8")
            return 429, {"retry-after": "30"}, json.dumps({
                "error": {"type": "rate_limit_error", "code": "quota_exceeded", "message": "30-day quota exceeded"}
            }).encode("utf-8")

        sv_app.app.config["SV_SIGN_SPEAK_CLIENT"] = SignSpeakClient(config=cfg, transport=quota_transport)
        res_q = self.client.post("/api/sign-speak/generate", json={"text": "Help", "sign_language": "ASL"})
        self.assertEqual(res_q.status_code, 429)
        self.assertEqual(res_q.headers.get("Retry-After"), "30")
        self.assertTrue(res_q.get_json()["fallback"])

    def test_privacy_notices_updated_across_templates_and_assistant(self):
        home_html = self.client.get("/").get_data(as_text=True)
        about_html = self.client.get("/about").get_data(as_text=True)
        self.assertNotIn("never uploaded", home_html.lower())
        self.assertNotIn("never recorded or transmitted", about_html.lower())
        self.assertIn("Sign-Speak", home_html)
        self.assertIn("Sign-Speak", about_html)

        with open(os.path.join(self.root, "static", "data", "assistant_rules.json"), "r", encoding="utf-8") as fh:
            rules_txt = fh.read()
        self.assertNotIn("never uploaded", rules_txt.lower())
        self.assertIn("Sign-Speak", rules_txt)

    def test_large_clip_uses_files_upload_and_expired_url_refreshes(self):
        seen_bodies = []
        file_polls = {"n": 0}
        gen_polls = {"n": 0}

        def mock_transport(method, url, *, headers=None, body=None, timeout=15.0):
            if url.endswith("/models"):
                return 200, {}, json.dumps({
                    "object": "list",
                    "data": [
                        {"id": "slg.3.md", "modality": "slg", "status": "active"},
                        {"id": "iris.5.glance", "modality": "slr", "status": "active"},
                    ],
                }).encode("utf-8")
            if url.endswith("/languages"):
                return 200, {}, json.dumps({"object": "list", "data": [{"code": "ase", "kind": "sign", "status": "active"}]}).encode("utf-8")
            if url.endswith("/usage"):
                return 200, {}, json.dumps({"object": "usage_report", "data": []}).encode("utf-8")
            if url.endswith("/files") and method == "POST":
                seen_bodies.append(body)
                # Sign-Speak requires 'purpose' part BEFORE 'file' part
                p_idx = body.find(b'name="purpose"')
                f_idx = body.find(b'name="file"')
                self.assertTrue(0 <= p_idx < f_idx)
                return 201, {}, json.dumps({
                    "id": "file_big_1",
                    "object": "file",
                    "bytes": len(body),
                    "status": "processing",
                    "purpose": "input",
                    "created_at": 1767225600,
                }).encode("utf-8")
            if url.endswith("/files/file_big_1") and method == "GET":
                file_polls["n"] += 1
                return 200, {}, json.dumps({
                    "id": "file_big_1",
                    "object": "file",
                    "bytes": 2500000,
                    "status": "ready",
                    "purpose": "input",
                    "created_at": 1767225600,
                }).encode("utf-8")
            if url.endswith("/sign/translations") and method == "POST":
                req = json.loads(body.decode("utf-8"))
                self.assertEqual(req["input"], {"file_id": "file_big_1"})
                return 202, {}, json.dumps({
                    "id": "slrtx_big",
                    "object": "sign.translation",
                    "status": "completed",
                    "model": "iris.5.glance",
                    "text": "Good morning",
                    "created_at": 1767225600,
                }).encode("utf-8")
            if url.endswith("/sign/generations") and method == "POST":
                return 202, {}, json.dumps({
                    "id": "slggen_exp",
                    "object": "sign.generation",
                    "status": "completed",
                    "model": "slg.3.md",
                    "created_at": 1767225600,
                    "output": {
                        "file_id": "file_exp_1",
                        "url": "https://cdn.sign-speak.local/expired.mp4",
                        "expires_at": int(time.time()) - 10,
                        "mime_type": "video/mp4",
                    },
                }).encode("utf-8")
            if url.endswith("/sign/generations/slggen_exp") and method == "GET":
                gen_polls["n"] += 1
                return 200, {}, json.dumps({
                    "id": "slggen_exp",
                    "object": "sign.generation",
                    "status": "completed",
                    "model": "slg.3.md",
                    "created_at": 1767225600,
                    "output": {
                        "file_id": "file_exp_1",
                        "url": "https://cdn.sign-speak.local/fresh.mp4",
                        "expires_at": int(time.time()) + 600,
                        "mime_type": "video/mp4",
                    },
                }).encode("utf-8")
            if url == "https://cdn.sign-speak.local/fresh.mp4":
                return 200, {"content-type": "video/mp4"}, b"FRESH_VIDEO_BYTES"
            return 404, {}, b"{}"

        cfg = SignSpeakConfig(api_key="test-key", poll_wait_seconds=5.0, poll_interval_seconds=0.05)
        sv_app.app.config["SV_SIGN_SPEAK_CLIENT"] = SignSpeakClient(config=cfg, transport=mock_transport)

        # >2.2 MB clip uploads via /files -> polls ready -> /sign/translations
        big_clip = b"A" * 2_400_000
        tr_res = self.client.post(
            "/api/sign-speak/translate",
            data={"consent_confirmed": "true", "sign_language": "ASL", "file": (io.BytesIO(big_clip), "big.webm")},
            content_type="multipart/form-data",
        )
        self.assertEqual(tr_res.status_code, 200)
        self.assertEqual(tr_res.get_json()["text"], "Good morning")
        self.assertEqual(len(seen_bodies), 1)
        self.assertGreaterEqual(file_polls["n"], 1)

        # Expired presigned URL triggers GET /sign/generations/{id} refresh when video is fetched
        g_res = self.client.post("/api/sign-speak/generate", json={"text": "Refresh test", "sign_language": "ASL"})
        self.assertEqual(g_res.status_code, 200)
        v_url = g_res.get_json()["video_url"]
        v_res = self.client.get(v_url)
        self.assertEqual(v_res.status_code, 200)
        self.assertEqual(v_res.data, b"FRESH_VIDEO_BYTES")
        self.assertGreaterEqual(gen_polls["n"], 1)
        v_res.close()


if __name__ == "__main__":
    unittest.main()
