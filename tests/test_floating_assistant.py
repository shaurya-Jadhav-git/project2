"""Tests for the global floating assistant, per-user history isolation, XSS safety, allow-listed actions, streaming, tokens, and rate limits."""
import atexit
import os
import tempfile
import unittest

# Configure isolated temporary database via SILENT_VOICE_DB BEFORE importing app
_ast_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_ast_tmp_db.close()
os.environ["SILENT_VOICE_DB"] = _ast_tmp_db.name


def _cleanup_ast_db():
    try:
        if os.path.exists(_ast_tmp_db.name):
            os.unlink(_ast_tmp_db.name)
    except OSError:
        pass


atexit.register(_cleanup_ast_db)

import app as sv_app  # noqa: E402
import database as db  # noqa: E402
from ai import AIConfig, AIService, FakeAIProvider, sanitize_actions  # noqa: E402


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


class FloatingAssistantTestCase(unittest.TestCase):
    """Comprehensive backend, security, and template tests for the floating assistant."""

    def setUp(self):
        sv_app.reset_rate_limits()
        self._prev_db = os.environ.get("SILENT_VOICE_DB")
        tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        tmp.close()
        self._db_path = tmp.name
        os.environ["SILENT_VOICE_DB"] = self._db_path
        self._saved_env = {
            k: os.environ.pop(k, None)
            for k in ("SV_TOKENS_DAILY_FREE", "SV_TOKENS_PER_REQUEST_MAX", "SV_TOKENS_USER_DAILY_CAP")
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

    def _new_user_client(self, email="u@example.com", name="User"):
        c = _CsrfTestClient(sv_app.app.test_client())
        res = c.post(
            "/api/auth/register",
            json={"full_name": name, "email": email, "password": "password123", "role": "learner"},
        )
        self.assertEqual(res.status_code, 201)
        return c, res.get_json()["user"]

    def test_1_floating_assistant_present_on_every_page_and_in_sw(self):
        client = _CsrfTestClient(sv_app.app.test_client())
        pages = [
            ("/", "home"),
            ("/about", "about"),
            ("/features", "features"),
            ("/translator", "translator"),
            ("/learning", "learning"),
            ("/pictograms", "pictograms"),
            ("/dashboard", "dashboard"),
            ("/contact", "contact"),
            ("/auth", "auth"),
            ("/offline", "offline"),
        ]
        for path, active_name in pages:
            res = client.get(path)
            html = res.get_data(as_text=True)
            res.close()
            self.assertEqual(res.status_code, 200)
            self.assertIn('id="svFloatingAssistant"', html, f"Missing floating assistant on {path}")
            self.assertIn('id="svAssistantToggleBtn"', html, f"Missing shrink bubble toggle on {path}")
            self.assertIn('id="svAvatarCompanionCard"', html, f"Missing live avatar companion card on {path}")
            self.assertIn('id="svAssistantMiniAvatar"', html, f"Missing floating avatar canvas host on {path}")
            self.assertNotIn('id="svAssistantMessages"', html, f"Legacy chat message panel still present on {path}")
            self.assertNotIn('id="svAssistantPanel"', html, f"Legacy chat window panel still present on {path}")
            self.assertIn("/static/js/assistant.js", html, f"Missing assistant.js on {path}")
            self.assertIn(f'"{active_name}"', html, f"Missing active_page {active_name} on {path}")

        sw_res = client.get("/sw.js")
        sw_text = sw_res.get_data(as_text=True)
        sw_res.close()
        self.assertIn("/static/js/assistant.js", sw_text)

    def test_2_history_survives_navigation_and_one_user_cannot_read_another_chat(self):
        # Unauthenticated access to assistant endpoints is rejected with 401
        anon = _CsrfTestClient(sv_app.app.test_client())
        self.assertEqual(anon.get("/api/assistant/history").status_code, 401)
        self.assertEqual(anon.delete("/api/assistant/history").status_code, 401)
        self.assertEqual(anon.post("/api/assistant/chat", json={"query": "hello"}).status_code, 401)

        client_a, user_a = self._new_user_client("chata@example.com", "Chat A")
        client_b, user_b = self._new_user_client("chatb@example.com", "Chat B")

        sv_app.app.config["SV_AI_SERVICE"] = AIService(config=AIConfig(), provider=FakeAIProvider())

        # User A sends a chat turn on translator page (streaming SSE)
        chat_res = client_a.post(
            "/api/assistant/chat",
            json={"query": "How do I sign THANK YOU?", "page": "translator", "stream": True},
        )
        self.assertEqual(chat_res.status_code, 200)
        sse_body = chat_res.get_data(as_text=True)
        chat_res.close()
        self.assertIn('"event": "chunk"', sse_body)
        self.assertIn('"event": "done"', sse_body)

        # User A navigates across pages and fetches conversation history
        self.assertEqual(client_a.get("/learning").status_code, 200)
        self.assertEqual(client_a.get("/pictograms").status_code, 200)
        hist_a = client_a.get("/api/assistant/history").get_json()["messages"]
        self.assertEqual(len(hist_a), 2)
        self.assertEqual(hist_a[0]["role"], "user")
        self.assertEqual(hist_a[0]["page"], "translator")
        self.assertEqual(hist_a[1]["role"], "assistant")
        self.assertIn("chin", hist_a[1]["content"].lower())

        # User B cannot see User A's chat and deleting B's history cannot remove A's messages
        self.assertEqual(client_b.get("/api/assistant/history").get_json()["messages"], [])
        self.assertEqual(client_b.delete("/api/assistant/history").status_code, 200)
        self.assertEqual(len(client_a.get("/api/assistant/history").get_json()["messages"]), 2)

        # User A clears their own chat
        self.assertEqual(client_a.delete("/api/assistant/history").status_code, 200)
        self.assertEqual(client_a.get("/api/assistant/history").get_json()["messages"], [])

    def test_3_model_output_is_never_inserted_as_raw_html(self):
        # Verify assistant.js has zero raw-HTML DOM sinks (innerHTML, outerHTML, insertAdjacentHTML, document.write)
        js_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "static", "js", "assistant.js")
        with open(js_path, "r", encoding="utf-8") as fh:
            js_src = fh.read()
        self.assertNotIn("innerHTML", js_src)
        self.assertNotIn("outerHTML", js_src)
        self.assertNotIn("insertAdjacentHTML", js_src)
        self.assertNotIn("document.write", js_src)
        self.assertIn("textContent", js_src)

        # Verify backend stores/returns XSS string literally without escaping breakage
        client, _ = self._new_user_client("xss@example.com")
        xss_text = '<img src=x onerror="alert(1)"><script>window.__xss=1</script><b>Hello</b>'
        sv_app.app.config["SV_AI_SERVICE"] = AIService(
            config=AIConfig(reviewer_model=""),
            provider=FakeAIProvider(canned_responses={"sv-primary-v1": xss_text}),
        )
        res = client.post("/api/assistant/chat", json={"query": "hello", "page": "home", "stream": False})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.get_json()["answer"], xss_text)

    def test_4_unknown_actions_are_ignored_and_account_actions_require_confirm(self):
        # Server allow-list strips unknown actions and invalid targets
        filtered = sanitize_actions(
            [
                {"type": "delete_account"},
                {"type": "exec_js", "code": "alert(1)"},
                {"type": "open_page", "page": "https://evil.example"},
                {"type": "start_lesson", "lesson_id": "lesson-99"},
                {"type": "show_sign", "sign_key": "INVENTED_SIGN"},
                {"type": "add_favorite", "sign_key": "INVENTED_SIGN"},
                {"type": "open_page", "page": "learning"},
                {"type": "start_lesson", "lesson_id": "lesson-1"},
                {"type": "show_sign", "sign_key": "HELLO"},
                {"type": "speak_phrase", "phrase": "Hello friend"},
                {"type": "add_favorite", "sign_key": "HELLO"},
            ]
        )
        types = [a["type"] for a in filtered]
        self.assertEqual(types, ["open_page", "start_lesson", "show_sign", "speak_phrase", "add_favorite"])
        self.assertEqual(filtered[0]["path"], "/learning")
        # Account-changing action must flag requires_confirm=True
        fav_act = [a for a in filtered if a["type"] == "add_favorite"][0]
        self.assertTrue(fav_act["requires_confirm"])

        # Verify client assistant.js mirrors the strict allow-list, confirm gate, and offline-only guard
        js_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "static", "js", "assistant.js")
        with open(js_path, "r", encoding="utf-8") as fh:
            js_src = fh.read()
        for act_name in ("open_page", "start_lesson", "show_sign", "speak_phrase", "add_favorite"):
            self.assertIn(f'"{act_name}"', js_src)
        self.assertIn("if (!ALLOWED_ACTIONS.has(type)) return null", js_src)
        self.assertIn("if (!confirmed) return false", js_src)
        self.assertIn("if (!navigator.onLine || !isAuth)", js_src)
        self.assertIn("ast_offline_notice", js_src)

    def test_5_chat_enforces_tokens_refunds_rate_limits_and_page_context(self):
        os.environ["SV_TOKENS_DAILY_FREE"] = "12"
        os.environ["SV_TOKENS_PER_REQUEST_MAX"] = "10"
        client, _ = self._new_user_client("tokchat@example.com")

        # Failed provider call refunds reserved tokens cleanly
        sv_app.app.config["SV_AI_SERVICE"] = AIService(
            config=AIConfig(max_retries=0),
            provider=FakeAIProvider(fail_models={"sv-primary-v1", "sv-fallback-v1"}),
        )
        fail_res = client.post("/api/assistant/chat", json={"query": "Help on translator", "page": "translator", "stream": False})
        self.assertEqual(fail_res.status_code, 502)
        self.assertEqual(client.get("/api/tokens/balance").get_json()["balance"], 12)

        # Successful chat uses page context and deducts tokens
        sv_app.app.config["SV_AI_SERVICE"] = AIService(
            config=AIConfig(reviewer_model=""),
            provider=FakeAIProvider(usage_override={"sv-primary-v1": 8}),
        )
        ok_res = client.post("/api/assistant/chat", json={"query": "How does this page work?", "page": "pictograms", "stream": False})
        self.assertEqual(ok_res.status_code, 200)
        ok_data = ok_res.get_json()
        self.assertIn("help:help-pictograms", ok_data["sources"])
        self.assertEqual(ok_data["balance"], 4)

        # Insufficient remaining balance returns 402
        out_res = client.post("/api/assistant/chat", json={"query": "Show HELLO sign", "page": "home", "stream": False})
        self.assertEqual(out_res.status_code, 402)

        # Rate limit on /api/assistant/chat enforces 429
        statuses = []
        for _ in range(15):
            r = client.post("/api/assistant/chat", json={"query": "hello", "page": "home", "stream": False})
            statuses.append(r.status_code)
            if r.status_code == 429:
                self.assertIn("Retry-After", r.headers)
                break
        self.assertIn(429, statuses)


if __name__ == "__main__":
    unittest.main()
