"""Tests for the Human-Gated Improvement Loop: consent, PII scrubbing, feedback, approval queue, rollback, 54-question eval gate, and provider terms guard."""
import atexit
import os
import tempfile
import unittest

_imp_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_imp_tmp_db.close()
os.environ["SILENT_VOICE_DB"] = _imp_tmp_db.name


def _cleanup_imp_db():
    try:
        if os.path.exists(_imp_tmp_db.name):
            os.unlink(_imp_tmp_db.name)
    except OSError:
        pass


atexit.register(_cleanup_imp_db)

import app as sv_app  # noqa: E402
import database as db  # noqa: E402
from ai import (  # noqa: E402
    AIConfig,
    AIService,
    FakeAIProvider,
    check_provider_terms_for_training,
    contains_personal_details,
    evaluate_and_gate_model_or_prompt_change,
    load_eval_dataset,
    retrieve_context,
    run_reviewer_scoring_sample,
    scrub_personal_details,
)
from sign_planner import plan_text_to_signs  # noqa: E402


class _CsrfTestClient:
    """Attaches X-CSRF-Token automatically on mutating requests."""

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


class ImprovementLoopTestCase(unittest.TestCase):
    """End-to-end tests covering privacy/consent, feedback, approval gating, rollback, eval gate, and terms check."""

    def setUp(self):
        sv_app.reset_rate_limits()
        self._prev_db = os.environ.get("SILENT_VOICE_DB")
        tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        tmp.close()
        self._db_path = tmp.name
        os.environ["SILENT_VOICE_DB"] = self._db_path
        db.init_db()
        sv_app.app.config["TESTING"] = True
        sv_app.app.config["SV_AI_SERVICE"] = AIService(config=AIConfig(), provider=FakeAIProvider())

    def tearDown(self):
        sv_app.app.config.pop("SV_AI_SERVICE", None)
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

    def _register_user(self, email="user@example.com", name="Test User", make_admin=False):
        client = _CsrfTestClient(sv_app.app.test_client())
        res = client.post(
            "/api/auth/register",
            json={"full_name": name, "email": email, "password": "Password123!", "role": "learner"},
        )
        self.assertEqual(res.status_code, 201)
        user = res.get_json()["user"]
        if make_admin:
            db.set_user_admin(user["id"], True)
            user = db.get_user_by_id(user["id"])
        return client, user

    def test_1_consent_respected_and_pii_never_leaked(self):
        c_private, u_private = self._register_user("private.person@example.com", name="Private Person")
        c_optin, u_optin = self._register_user("optin.person@example.com", name="Optin Person")
        c_admin, admin = self._register_user("admin@example.com", name="Admin One", make_admin=True)

        # Consent defaults to False
        self.assertFalse(u_private["ai_improvement_consent"])
        self.assertFalse(u_optin["ai_improvement_consent"])
        self.assertFalse(c_private.get("/api/improvements/consent").get_json()["consent"])

        # Add chat history for both users containing sensitive details
        db.add_assistant_message(
            u_private["id"],
            "user",
            "PRIVATE_NONCONSENT_MARKER password=SuperSecret99 email private.person@example.com",
            page="translator",
        )
        db.add_assistant_message(
            u_optin["id"],
            "user",
            "Please explain how to sign HELP. My name is Priya Mehta, email priya.mehta@example.com, "
            "phone +91 9876543210, api_key=sk-abc123secret999 password=Hunter2",
            page="translator",
        )

        # Before opt-in, zero samples may be read
        self.assertEqual(db.get_consenting_chat_samples(limit=20), [])

        # Opt-in user explicitly enables consent via API
        res_on = c_optin.post("/api/improvements/consent", json={"consent": True})
        self.assertEqual(res_on.status_code, 200)
        self.assertTrue(res_on.get_json()["consent"])

        samples = db.get_consenting_chat_samples(limit=20)
        self.assertEqual(len(samples), 1)
        self.assertNotIn("PRIVATE_NONCONSENT_MARKER", samples[0]["content"])
        for secret in ("priya.mehta@example.com", "9876543210", "sk-abc123secret999", "Hunter2", "Priya Mehta"):
            self.assertNotIn(secret, samples[0]["content"])
        self.assertIn("[REDACTED_EMAIL]", samples[0]["content"])
        self.assertIn("[REDACTED_PHONE]", samples[0]["content"])
        self.assertIn("[REDACTED_SECRET]", samples[0]["content"])
        self.assertIn("[REDACTED_NAME]", samples[0]["content"])
        self.assertFalse(contains_personal_details(samples[0]["content"]))

        # Admin reviewer scoring runs only on anonymized consenting data & inserts ONLY pending suggestions
        score_res = c_admin.post("/api/admin/improvements/score-chats", json={"sample_limit": 10})
        self.assertEqual(score_res.status_code, 200)
        payload = score_res.get_json()
        self.assertEqual(payload["consenting_samples_used"], 1)
        self.assertGreaterEqual(len(payload["created_suggestions"]), 1)
        for sug in payload["created_suggestions"]:
            self.assertEqual(sug["status"], "pending")
            self.assertNotIn("priya.mehta@example.com", sug["sample_excerpt"])
            self.assertNotIn("PRIVATE_NONCONSENT_MARKER", sug["sample_excerpt"])

        # Turning consent back off immediately stops chat sampling (also test /api/profile toggle)
        res_off = c_optin.put("/api/profile", json={"ai_improvement_consent": False})
        self.assertEqual(res_off.status_code, 200)
        self.assertEqual(db.get_consenting_chat_samples(limit=20), [])

        # Standalone scrubber verification
        scrubbed = scrub_personal_details("Bearer eyJhbGciOiJIUzI1NiJ9.payload123.sig123 user@domain.org")
        self.assertNotIn("user@domain.org", scrubbed)
        self.assertNotIn("eyJhbGciOi", scrubbed)

    def test_2_feedback_thumbs_and_wrong_sign_on_assistant_and_video(self):
        client, _ = self._register_user("fb@example.com", name="Feedback User")

        # Assistant reply thumbs up + PII removal
        r_up = client.post(
            "/api/feedback",
            json={
                "target_type": "assistant_reply",
                "rating": "up",
                "target_ref": "companion-card",
                "sign_key": "HELLO",
                "sign_language": "ASL",
                "source_text": "Hello sign was helpful, reach me at user.fb@example.com",
            },
        )
        self.assertEqual(r_up.status_code, 201)
        self.assertNotIn("user.fb@example.com", r_up.get_json()["report"]["source_text"])
        self.assertIn("[REDACTED_EMAIL]", r_up.get_json()["report"]["source_text"])

        # Video "this sign is wrong" report
        r_wrong = client.post(
            "/api/feedback",
            json={
                "target_type": "video",
                "rating": "wrong_sign",
                "target_ref": "video-proj-42",
                "sign_key": "WATER",
                "sign_language": "ASL",
                "source_text": "Please give me water",
                "comment": "Thumb angle off; phone +1-555-234-5678",
            },
        )
        self.assertEqual(r_wrong.status_code, 201)
        rep = r_wrong.get_json()["report"]
        self.assertEqual(rep["rating"], "wrong_sign")
        self.assertEqual(rep["sign_key"], "WATER")
        self.assertNotIn("555-234-5678", rep["comment"])

        # Assistant thumbs down
        r_down = client.post(
            "/api/feedback",
            json={"target_type": "assistant_reply", "rating": "down", "source_text": "Unclear step"},
        )
        self.assertEqual(r_down.status_code, 201)

        summary = db.get_feedback_summary()
        self.assertEqual(summary["up"], 1)
        self.assertEqual(summary["down"], 1)
        self.assertEqual(summary["wrong_sign"], 1)
        self.assertEqual(summary["total"], 3)

        # Validation always returns 400 cleanly
        self.assertEqual(
            sv_app.app.test_client().post("/api/feedback", data="[]", content_type="application/json").status_code,
            403 if True else 400,  # CSRF blocks without token; with CSRF, invalid JSON fails cleanly with 400
        )
        self.assertEqual(
            client.post("/api/feedback", data="[]", content_type="application/json").status_code,
            400,
        )
        self.assertEqual(
            client.post("/api/feedback", json={"target_type": "video", "rating": "invalid_star"}).status_code,
            400,
        )
        self.assertEqual(
            client.post("/api/feedback", json={"target_type": "bad_target", "rating": "up"}).status_code,
            400,
        )

    def test_3_unapproved_suggestions_have_no_effect_and_admin_only_gate(self):
        c_user, _ = self._register_user("learner@example.com")
        c_admin, admin = self._register_user("admin2@example.com", make_admin=True)

        # Pending suggestions created directly in queue
        help_sug = db.create_improvement_suggestion(
            suggestion_type="help_doc",
            target_key="ward_b_oxygen_guide",
            proposed_title="Ward B Emergency Oxygen Guide",
            proposed_text="Use the verified HELP pictogram and flash emergency strobe immediately.",
            keywords=["wardb_oxygen_keyword"],
            pages=["pictograms"],
            rationale="Improves ward emergency help discovery",
        )
        map_sug = db.create_improvement_suggestion(
            suggestion_type="phrase_mapping",
            target_key="NEED ASSISTANCE",
            proposed_title="Map NEED ASSISTANCE -> HELP",
            proposed_text="HELP",
            sign_language="ASL",
            rationale="Common spoken phrase for ASL HELP",
        )
        self.assertEqual(help_sug["status"], "pending")
        self.assertEqual(map_sug["status"], "pending")

        # Unapproved items must NOT affect active snapshot, retrieval, or sign planner
        snap0 = db.get_active_knowledge_snapshot()
        self.assertEqual(snap0["version"], 0)
        self.assertEqual(snap0["help_docs"], [])
        self.assertEqual(snap0["phrase_mappings"], [])

        ret_before = retrieve_context("How does wardb_oxygen_keyword work?", page="pictograms")
        self.assertNotIn("help:ward_b_oxygen_guide", ret_before.sources)

        plan_before = plan_text_to_signs("NEED ASSISTANCE", sign_language="ASL", allow_fingerspell=False)
        self.assertEqual(plan_before["sign_keys"], [])
        self.assertEqual(plan_before["signed"], [])

        # Non-admin must receive 403 on all admin improvement routes & functions
        self.assertEqual(c_user.get("/admin/improvements").status_code, 403)
        self.assertEqual(c_user.get("/api/admin/improvements/overview").status_code, 403)
        self.assertEqual(c_user.post("/api/admin/improvements/score-chats", json={}).status_code, 403)
        self.assertEqual(
            c_user.post(f"/api/admin/improvements/suggestions/{help_sug['id']}/approve", json={}).status_code,
            403,
        )
        self.assertEqual(c_user.post("/api/admin/improvements/rollback", json={"target_version": 0}).status_code, 403)
        self.assertEqual(c_user.post("/api/admin/improvements/eval-gate", json={}).status_code, 403)
        self.assertEqual(c_user.post("/api/admin/improvements/training-terms-check", json={}).status_code, 403)

        # Rejecting a suggestion keeps it out of retrieval permanently
        rej = c_admin.post(
            f"/api/admin/improvements/suggestions/{help_sug['id']}/reject",
            json={"review_note": "Duplicate"},
        )
        self.assertEqual(rej.status_code, 200)
        self.assertEqual(rej.get_json()["suggestion"]["status"], "rejected")
        self.assertEqual(db.get_active_knowledge_snapshot()["version"], 0)
        ret_after_reject = retrieve_context("How does wardb_oxygen_keyword work?", page="pictograms")
        self.assertNotIn("help:ward_b_oxygen_guide", ret_after_reject.sources)

    def test_4_approval_joins_retrieval_and_planner_and_rollback_works(self):
        c_admin, admin = self._register_user("admin3@example.com", make_admin=True)

        # Verify invalid/hallucinated sign key in phrase_mapping cannot be approved or created by reviewer
        fake_prov = FakeAIProvider(
            canned_responses={
                "sv-reviewer-v1": (
                    '{"quality_score": 0.65, "suggestions": ['
                    '{"suggestion_type": "phrase_mapping", "target_key": "FLY UNICORN", "proposed_text": "NONEXISTENT_SIGN_99", "sign_language": "ASL"}'
                    "]}"
                )
            }
        )
        db.set_user_improvement_consent(admin["id"], True)
        db.add_assistant_message(admin["id"], "user", "test hallucinated mapping", page="translator")
        score_res = run_reviewer_scoring_sample(admin, provider=fake_prov, config=AIConfig())
        self.assertEqual(score_res["created_suggestions"], [])
        self.assertEqual(score_res["skipped_invalid"], 1)

        # Create valid help_doc + phrase_mapping suggestions
        s1 = db.create_improvement_suggestion(
            suggestion_type="help_doc",
            target_key="ward_b_oxygen_guide",
            proposed_title="Ward B Emergency Oxygen Guide",
            proposed_text="Press the Emergency Help card and show the verified HELP sign on screen.",
            keywords=["wardb_oxygen_keyword", "oxygen"],
            pages=["pictograms", "translator"],
            rationale="Clarifies emergency steps",
        )
        s2 = db.create_improvement_suggestion(
            suggestion_type="phrase_mapping",
            target_key="NEED ASSISTANCE",
            proposed_title="Map NEED ASSISTANCE to HELP",
            proposed_text="HELP",
            sign_language="ASL",
            rationale="Frequent phrasing mapped to verified HELP sign",
        )

        # Admin approves s1 -> v1
        r1 = c_admin.post(f"/api/admin/improvements/suggestions/{s1['id']}/approve", json={"review_note": "LGTM 1"})
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r1.get_json()["version"]["version"], 1)

        ret_v1 = retrieve_context("wardb_oxygen_keyword procedure", page="pictograms")
        self.assertIn("help:ward_b_oxygen_guide", ret_v1.sources)

        # Admin approves s2 -> v2
        r2 = c_admin.post(f"/api/admin/improvements/suggestions/{s2['id']}/approve", json={"review_note": "LGTM 2"})
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r2.get_json()["version"]["version"], 2)

        plan_v2 = plan_text_to_signs("NEED ASSISTANCE", sign_language="ASL", allow_fingerspell=False)
        self.assertEqual([item["sign_key"] for item in plan_v2["signed"]], ["HELP"])
        self.assertEqual(plan_v2["signed"][0]["kind"], "phrase")
        self.assertEqual([tk["sign_key"] for tk in plan_v2["tokens"]], ["HELP"])

        # Rollback to v1 (help_doc stays active, phrase_mapping reverts!)
        rb1 = c_admin.post("/api/admin/improvements/rollback", json={"target_version": 1, "reason": "Keep help only"})
        self.assertEqual(rb1.status_code, 200)
        snap_after_rb1 = rb1.get_json()["snapshot"]
        self.assertEqual(len(snap_after_rb1["help_docs"]), 1)
        self.assertEqual(len(snap_after_rb1["phrase_mappings"]), 0)
        self.assertEqual(plan_text_to_signs("NEED ASSISTANCE", sign_language="ASL", allow_fingerspell=False)["sign_keys"], [])
        self.assertIn("help:ward_b_oxygen_guide", retrieve_context("wardb_oxygen_keyword").sources)

        # Rollback to baseline v0 -> everything cleanly cleared, immutable version log preserved
        rb0 = c_admin.post("/api/admin/improvements/rollback", json={"target_version": 0, "reason": "Full baseline"})
        self.assertEqual(rb0.status_code, 200)
        snap_v0 = rb0.get_json()["snapshot"]
        self.assertEqual(snap_v0["help_docs"], [])
        self.assertEqual(snap_v0["phrase_mappings"], [])
        self.assertNotIn("help:ward_b_oxygen_guide", retrieve_context("wardb_oxygen_keyword").sources)
        versions = db.list_knowledge_versions(limit=10)
        self.assertGreaterEqual(len(versions), 4)
        self.assertEqual([v["action"] for v in versions[:2]], ["rollback", "rollback"])

    def test_5_multilingual_50plus_eval_gate_blocks_lower_scores_and_terms_guard(self):
        c_admin, admin = self._register_user("admin4@example.com", make_admin=True)

        # 1. Verify >= 50 questions across EN, HI, MR
        dataset = load_eval_dataset()
        self.assertGreaterEqual(len(dataset), 50)
        langs = {d["lang"] for d in dataset}
        self.assertEqual(langs, {"en", "hi", "mr"})
        for lang_code in ("en", "hi", "mr"):
            self.assertGreaterEqual(sum(1 for d in dataset if d["lang"] == lang_code), 15)

        # 2. Passing candidate runs and saves active config override
        ok_res = c_admin.post(
            "/api/admin/improvements/eval-gate",
            json={
                "candidate_tag": "en-hi-mr-v1",
                "primary_model": "sv-primary-v1",
                "system_prompt_override": "",
            },
        )
        self.assertEqual(ok_res.status_code, 200)
        ok_json = ok_res.get_json()
        self.assertFalse(ok_json["blocked"])
        self.assertTrue(ok_json["allowed"])
        self.assertGreaterEqual(ok_json["eval_run"]["total_cases"], 50)
        self.assertGreaterEqual(ok_json["candidate_score"], 0.9)
        self.assertIsNotNone(db.get_active_model_config_override())
        self.assertEqual(db.get_active_model_config_override()["primary_model"], "sv-primary-v1")

        # 3. Regression candidate (model fails or returns worse answers) MUST BE BLOCKED (409) & NOT applied
        bad_provider = FakeAIProvider(
            canned_responses={
                "bad-regression-v2": "Completely wrong off-topic response without required terms.",
            }
        )
        sv_app.app.config["SV_AI_SERVICE"] = AIService(config=AIConfig(), provider=bad_provider)
        bad_res = c_admin.post(
            "/api/admin/improvements/eval-gate",
            json={
                "candidate_tag": "bad-regression-candidate",
                "primary_model": "bad-regression-v2",
                "system_prompt_override": "Bad prompt",
            },
        )
        self.assertEqual(bad_res.status_code, 409)
        bad_json = bad_res.get_json()
        self.assertTrue(bad_json["blocked"])
        self.assertFalse(bad_json["allowed"])
        self.assertIn("Blocked:", bad_json["block_reason"])
        # Active override remains untouched at sv-primary-v1!
        self.assertEqual(db.get_active_model_config_override()["primary_model"], "sv-primary-v1")

        # Also test fail_models directly via evaluate_and_gate_model_or_prompt_change
        direct_block = evaluate_and_gate_model_or_prompt_change(
            admin,
            candidate_tag="failing-model-direct",
            candidate_config=AIConfig(primary_model="broken-model-x"),
            candidate_provider=FakeAIProvider(fail_models={"broken-model-x"}),
        )
        self.assertTrue(direct_block["blocked"])
        self.assertIsNone(direct_block["active_override"])

        # 4. Provider terms check blocks commercial training without reviewed terms + written permission
        r_gem = c_admin.post(
            "/api/admin/improvements/training-terms-check",
            json={"provider_name": "gemini", "terms_reviewed": False},
        )
        self.assertEqual(r_gem.status_code, 403)
        self.assertFalse(r_gem.get_json()["allowed"])
        self.assertIn("ai.google.dev/gemini-api/terms", r_gem.get_json()["terms_url"])

        r_oai_no_perm = c_admin.post(
            "/api/admin/improvements/training-terms-check",
            json={"provider_name": "openai", "terms_reviewed": True, "written_permission_ref": ""},
        )
        self.assertEqual(r_oai_no_perm.status_code, 403)
        self.assertFalse(r_oai_no_perm.get_json()["allowed"])

        r_custom_ok = c_admin.post(
            "/api/admin/improvements/training-terms-check",
            json={
                "provider_name": "custom",
                "terms_reviewed": True,
                "written_permission_ref": "APACHE-2.0-ADMIN-SIGNOFF",
                "license_url": "https://example.org/model-card",
            },
        )
        self.assertEqual(r_custom_ok.status_code, 200)
        self.assertTrue(r_custom_ok.get_json()["allowed"])

        self.assertTrue(check_provider_terms_for_training("fake")["allowed"])

        # 5. Templates render expected UI controls cleanly without leaking API keys
        os.environ["SILENT_VOICE_AI_API_KEY"] = "sk-never-leak-frontend-key"
        admin_page = c_admin.get("/admin/improvements")
        self.assertEqual(admin_page.status_code, 200)
        html_admin = admin_page.get_data(as_text=True)
        self.assertIn("impRunScoringBtn", html_admin)
        self.assertIn("impRollbackBaselineBtn", html_admin)
        self.assertIn("impEvalForm", html_admin)
        self.assertIn("termsCheckBtn", html_admin)
        self.assertNotIn("sk-never-leak-frontend-key", html_admin)

        dash_html = c_admin.get("/dashboard").get_data(as_text=True)
        self.assertIn("dashConsentCheck", dash_html)
        self.assertIn("dashAiFeedbackUpBtn", dash_html)
        self.assertIn("dashAdminImprovementsLink", dash_html)

        vs_html = c_admin.get("/video-studio").get_data(as_text=True)
        self.assertIn("vsFeedbackBar", vs_html)
        self.assertIn("vsFeedbackWrongBtn", vs_html)


if __name__ == "__main__":
    unittest.main()
