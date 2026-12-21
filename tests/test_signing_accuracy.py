"""Tests for sign language tagging, extended biomechanical poses, uniqueness, planner, assistant integration, classifier honesty, and admin multi-angle verification."""
import atexit
import json
import os
import tempfile
import unittest

_acc_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_acc_tmp_db.close()
os.environ["SILENT_VOICE_DB"] = _acc_tmp_db.name


def _cleanup_acc_db():
    try:
        if os.path.exists(_acc_tmp_db.name):
            os.unlink(_acc_tmp_db.name)
    except OSError:
        pass


atexit.register(_cleanup_acc_db)

import app as sv_app  # noqa: E402
import database as db  # noqa: E402
import sign_data as sd  # noqa: E402
from ai import AIConfig, AIService, FakeAIProvider, sanitize_actions  # noqa: E402
from sign_planner import GRAMMAR_DISCLAIMER, plan_text_to_signs  # noqa: E402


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


class SigningAccuracyTestCase(unittest.TestCase):
    """Verify pose validity, joint angle ranges, pose uniqueness, planner behavior, and admin review gates."""

    def setUp(self):
        sv_app.reset_rate_limits()
        self._prev_db = os.environ.get("SILENT_VOICE_DB")
        tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        tmp.close()
        self._db_path = tmp.name
        os.environ["SILENT_VOICE_DB"] = self._db_path
        db.init_db()
        sv_app.app.config["TESTING"] = True
        sv_app.app.config.pop("SV_AI_SERVICE", None)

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

    def _new_user_client(self, email="user@example.com", name="User"):
        c = _CsrfTestClient(sv_app.app.test_client())
        res = c.post(
            "/api/auth/register",
            json={"full_name": name, "email": email, "password": "password123", "role": "learner"},
        )
        self.assertEqual(res.status_code, 201)
        return c, res.get_json()["user"]

    def test_1_every_sign_has_valid_extended_pose_and_in_range_joint_angles(self):
        all_signs = sd.get_all_sign_entries()
        self.assertGreaterEqual(len(all_signs), 58)

        # Every base existing entry (alphabets, numbers, words, phrases) must be checked and labeled ASL
        for sign in list(sd.ALPHABET_SIGNS) + list(sd.NUMBER_SIGNS) + list(sd.COMMON_WORD_SIGNS) + list(sd.PHRASE_SIGNS):
            self.assertEqual(sign["sign_language"], "ASL", f"{sign['key']} must be labeled ASL")
        for sign in sd.ISL_SIGNS:
            self.assertEqual(sign["sign_language"], "ISL", f"{sign['key']} must be labeled ISL")

        for sign in all_signs:
            errors = sd.validate_sign_pose(sign)
            self.assertEqual(errors, [], f"Pose validation errors on {sign['key']}: {errors}")

            # Every sign starts unverified by default until a human reviewer verifies it
            self.assertEqual(sign["verification_status"], "unverified")
            self.assertIsNone(sign["reviewed_by"])
            self.assertTrue(sign["reference_source"])

            # Verify legacy backward-compatible fields are intact
            self.assertIn("fingers", sign)
            self.assertEqual(len(sign["fingers"]), 5)
            self.assertIn("camera_supported", sign)

            pose = sign["pose"]
            for side in ("right_hand", "left_hand"):
                hand = pose[side]
                self.assertIn("thumb_position", hand)
                self.assertIn("opposition", hand["thumb_position"])
                self.assertIn("contact", hand["thumb_position"])
                self.assertIn("palm_orientation", hand)
                self.assertEqual(len(hand["palm_orientation"]["normal"]), 3)
                self.assertEqual(len(hand["palm_orientation"]["wrist_rot_deg"]), 3)
                self.assertIn("location", hand)
                self.assertEqual(len(hand["location"]["target"]), 3)
                for fname in sd.FINGER_NAMES:
                    joints = hand["joints"][fname]
                    for jname, (lo, hi) in sd.JOINT_ANGLE_LIMITS.items():
                        val = joints[jname]
                        self.assertGreaterEqual(val, lo, f"{sign['key']} {side}.{fname}.{jname} < {lo}")
                        self.assertLessEqual(val, hi, f"{sign['key']} {side}.{fname}.{jname} > {hi}")

            self.assertGreaterEqual(len(pose["movement"]["keyframes"]), 1)
            self.assertIn("smile", pose["facial_expression"])
            self.assertIn("brow_lift", pose["facial_expression"])

    def test_2_no_unintended_duplicate_poses_across_entire_catalog(self):
        all_signs = sd.get_all_sign_entries()
        signatures = {}
        for sign in all_signs:
            sig = sd.get_pose_signature(sign)
            self.assertNotIn(
                sig,
                signatures,
                f"Duplicate pose signature found: {sign['key']} matches {signatures.get(sig)}",
            )
            signatures[sig] = sign["key"]

    def test_3_planner_handles_phrases_words_fingerspelling_repeats_and_no_language_mixing(self):
        catalog_keys = {s["key"].upper() for s in sd.get_all_sign_entries()}

        # Sample sentence covering known phrases -> words/numbers -> fingerspelling (with repeated letter) -> unavailable
        plan = plan_text_to_signs(
            "Good morning thank you Maya book 5 पुस्तक",
            sign_language="ASL",
            allow_fingerspell=True,
        )
        self.assertEqual(plan["sign_language"], "ASL")
        self.assertIn("not full", plan["grammar_disclaimer"].lower())
        self.assertEqual(GRAMMAR_DISCLAIMER, plan["grammar_disclaimer"])

        self.assertEqual([x["sign_key"] for x in plan["signed"]], ["GOOD MORNING", "THANK YOU", "5"])
        self.assertEqual(
            plan["fingerspelled"],
            [
                {"text": "Maya", "letters": ["M", "A", "Y", "A"]},
                {"text": "book", "letters": ["B", "O", "O", "K"]},
            ],
        )
        self.assertEqual([x["text"] for x in plan["unavailable"]], ["पुस्तक"])

        # Repeated letter 'O' in 'book' must trigger smooth re-articulation hint
        book_tokens = [tk for tk in plan["tokens"] if tk.get("source_word") == "book"]
        self.assertEqual([tk["sign_key"] for tk in book_tokens], ["B", "O", "O", "K"])
        self.assertFalse(book_tokens[1]["repeated_from_prev"])
        self.assertTrue(book_tokens[2]["repeated_from_prev"])
        self.assertEqual(book_tokens[2]["transition_mode"], "rearticulate_bounce")

        # Planner only ever emits existing catalog keys and never mixes languages in one sentence
        self.assertTrue(set(plan["sign_keys"]).issubset(catalog_keys))
        for tok in plan["tokens"]:
            if tok.get("sign_key"):
                self.assertEqual(tok["sign_language"], "ASL")

        # Disabling fingerspelling puts unknown words cleanly into unavailable
        no_fs = plan_text_to_signs("Hello Maya", sign_language="ASL", allow_fingerspell=False)
        self.assertEqual([x["sign_key"] for x in no_fs["signed"]], ["HELLO"])
        self.assertEqual(no_fs["fingerspelled"], [])
        self.assertEqual([x["text"] for x in no_fs["unavailable"]], ["Maya"])

        # ISL sentence must NEVER mix ASL-only words or letters into output
        isl_plan = plan_text_to_signs("Namaste love in ASL and ISL", sign_language="ISL")
        self.assertEqual(isl_plan["sign_language"], "ISL")
        self.assertTrue(isl_plan["language_conflict"])
        self.assertEqual([x["sign_key"] for x in isl_plan["signed"]], ["ISL_NAMASTE"])
        self.assertIn("love", [x["text"] for x in isl_plan["unavailable"]])
        for tok in isl_plan["tokens"]:
            if tok.get("sign_key"):
                self.assertEqual(tok["sign_language"], "ISL")

        # HTTP endpoint /api/signs/plan returns planner JSON and rejects bad sign_language with 400
        anon = _CsrfTestClient(sv_app.app.test_client())
        bad = anon.post("/api/signs/plan", json={"text": "hello", "sign_language": "BSL"})
        self.assertEqual(bad.status_code, 400)
        ok = anon.post("/api/signs/plan", json={"text": "Excuse me water", "sign_language": "ASL"})
        self.assertEqual(ok.status_code, 200)
        self.assertEqual([s["sign_key"] for s in ok.get_json()["signed"]], ["EXCUSE ME", "WATER"])

    def test_4_assistant_routes_replies_through_planner_and_never_creates_poses(self):
        client, _ = self._new_user_client("astplan@example.com")
        sv_app.app.config["SV_AI_SERVICE"] = AIService(
            config=AIConfig(reviewer_model=""),
            provider=FakeAIProvider(),
        )
        res = client.post(
            "/api/assistant/chat",
            json={"query": "How do I sign THANK YOU?", "page": "translator", "stream": False},
        )
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertIn("sign_plan", data)
        plan = data["sign_plan"]
        self.assertEqual(plan["sign_language"], "ASL")
        self.assertIn("not full", plan["grammar_disclaimer"].lower())
        catalog_keys = {s["key"].upper() for s in sd.get_all_sign_entries()}
        self.assertTrue(set(plan["sign_keys"]).issubset(catalog_keys))

        # Action sanitizer rejects fabricated poses and nonexistent keys
        stripped = sanitize_actions([
            {"type": "show_sign", "sign_key": "HELLO", "pose": {"custom": True}},
            {"type": "show_sign", "sign_key": "NONEXISTENT_KEY"},
            {"type": "show_sign", "sign_key": "THANK YOU"},
        ])
        self.assertEqual(len(stripped), 1)
        self.assertEqual(stripped[0]["sign_key"], "THANK YOU")
        self.assertNotIn("pose", stripped[0])

    def test_5_honest_camera_support_classifier_geometry_and_admin_multi_angle_review(self):
        # Verify camera_supported is honest on dynamic / occluded / body-contact / two-handed signs
        by_key = {s["key"]: s for s in sd.get_all_sign_entries()}
        for false_key in ("HELLO", "THANK YOU", "YES", "NO", "PLEASE", "HELP", "SORRY", "WATER", "FOOD", "GOOD", "STOP", "HOSPITAL", "EMERGENCY", "EDUCATION", "J", "Z", "M", "N", "R", "T", "K"):
            self.assertFalse(by_key[false_key]["camera_supported"], f"{false_key} must honestly set camera_supported=False")
        for true_key in ("A", "B", "C", "D", "E", "F", "I", "L", "O", "S", "U", "V", "W", "Y", "LOVE", "0", "1", "2", "5", "9"):
            self.assertTrue(by_key[true_key]["camera_supported"], f"{true_key} should be camera_supported=True")

        # Verify client classifier & avatar & planner scripts include upgraded geometry & transition features
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(root, "static", "js", "sign-classifier.js"), "r", encoding="utf-8") as fh:
            clf_js = fh.read()
        self.assertIn("jointFlexRatio", clf_js)
        self.assertIn("computePalmNormal", clf_js)
        self.assertIn("Boolean(s.camera_supported)", clf_js)
        self.assertIn("Sign ambiguous; hold it steady", clf_js)
        self.assertIn("trained_model: false", clf_js)
        self.assertIn("requiredMargin", clf_js)

        with open(os.path.join(root, "static", "js", "sign-avatar.js"), "r", encoding="utf-8") as fh:
            av_js = fh.read()
        self.assertIn("SVPlanTextToSigns", av_js)
        self.assertIn("repeatedFromPrev", av_js)
        self.assertIn('dom.tabIndex = 0', av_js)
        self.assertIn('e.key === "ArrowLeft"', av_js)

        # Admin verification gate: anonymous & non-admin blocked; non-human confirmation rejected; human admin succeeds
        anon = _CsrfTestClient(sv_app.app.test_client())
        self.assertEqual(anon.get("/admin/signs", follow_redirects=False).status_code, 302)
        self.assertEqual(anon.get("/api/admin/signs").status_code, 401)
        self.assertEqual(anon.post("/api/admin/signs/HELLO/review", json={"verification_status": "verified", "human_confirmed": True}).status_code, 401)

        non_admin_client, _ = self._new_user_client("nonadmin@example.com", "Learner")
        self.assertEqual(non_admin_client.get("/admin/signs").status_code, 403)
        self.assertEqual(non_admin_client.get("/api/admin/signs").status_code, 403)
        self.assertEqual(
            non_admin_client.post(
                "/api/admin/signs/HELLO/review",
                json={"verification_status": "verified", "human_confirmed": True, "reference_source": "ASL Guide"},
            ).status_code,
            403,
        )

        admin_client, admin_user = self._new_user_client("reviewer@example.com", "Human Reviewer")
        db.set_user_admin(admin_user["id"], True)

        # Automated / missing human_confirmed rejected even for admin
        auto_reject = admin_client.post(
            "/api/admin/signs/HELLO/review",
            json={"verification_status": "verified", "human_confirmed": False, "reference_source": "ASL Guide"},
        )
        self.assertEqual(auto_reject.status_code, 400)
        ai_reject = admin_client.post(
            "/api/admin/signs/HELLO/review",
            json={"verification_status": "verified", "human_confirmed": True, "reviewer_type": "ai", "reference_source": "ASL Guide"},
        )
        self.assertEqual(ai_reject.status_code, 400)

        # Admin review page loads with all 4 multi-angle stage containers
        admin_html = admin_client.get("/admin/signs").get_data(as_text=True)
        for angle_id in ("adminAngleFront", "adminAngleLeft", "adminAngleSide", "adminAngleHands", "admin-signs.js"):
            self.assertIn(angle_id, admin_html)

        # Valid human reviewer marks HELLO verified -> persists in /api/signs
        ok_rev = admin_client.post(
            "/api/admin/signs/HELLO/review",
            json={
                "verification_status": "verified",
                "human_confirmed": True,
                "reference_source": "NIDCD / Lifeprint Verified ASL Citation",
                "notes": "Checked front, left, side, and hands views.",
            },
        )
        self.assertEqual(ok_rev.status_code, 200)
        self.assertEqual(ok_rev.get_json()["review"]["verification_status"], "verified")

        signs_res = non_admin_client.get("/api/signs").get_json()
        hello_entry = [w for w in signs_res["words"] if w["key"] == "HELLO"][0]
        self.assertEqual(hello_entry["verification_status"], "verified")
        self.assertEqual(hello_entry["reviewed_by"], "Human Reviewer")


if __name__ == "__main__":
    unittest.main()
