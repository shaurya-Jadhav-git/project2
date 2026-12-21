import os
import re
import tempfile
import unittest

_avatar_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_avatar_tmp_db.close()
os.environ["SILENT_VOICE_DB"] = _avatar_tmp_db.name

import app as sv_app  # noqa: E402
import database as db  # noqa: E402
import sign_data as sd  # noqa: E402
import sign_planner as sp  # noqa: E402


class AvatarEnhancementsTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db.init_db()
        sv_app.app.config["TESTING"] = True

    def setUp(self):
        self.client = sv_app.app.test_client()
        self.root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        self.avatar_js_path = os.path.join(self.root, "static", "js", "sign-avatar.js")
        with open(self.avatar_js_path, "r", encoding="utf-8") as fh:
            self.avatar_js = fh.read()

    def test_handshapes_thumb_opposition_and_sculpted_anatomy(self):
        for token in (
            "wristBall",
            "palmHeel",
            "knuckleBridge",
            "thenarPad",
            "mcpJoint",
            "pipJoint",
            "dipJoint",
            "f.basePivot.rotation.y",
            "thumbMode",
            "signKey === \"R\"",
        ):
            self.assertIn(token, self.avatar_js)

    def test_facial_expression_continuous_morphing_without_flip_snap(self):
        self.assertNotIn("mouthMesh.rotation.z", self.avatar_js)
        for token in (
            "this.eyePupils",
            "this.leftBrowInner",
            "this.leftBrowOuter",
            "this.rightBrowInner",
            "this.rightBrowOuter",
            "this.mouthLipNodes",
            "this.mouthLowerNode",
            "this.mouthCavity",
        ):
            self.assertIn(token, self.avatar_js)

    def test_body_position_clavicle_sockets_and_collision_clearance(self):
        for token in (
            "rightShoulderSocket",
            "leftShoulderSocket",
            "getWorldPosition",
            "torsoGroup.updateMatrixWorld(true)",
            "upperChest",
            "wVec.z = 0.175",
        ):
            self.assertIn(token, self.avatar_js)

    def test_smooth_transitions_slerp_coarticulation_and_motion_envelope(self):
        for token in (
            "function smootherstep(u)",
            "function interpolateWristEuler(a, b, t, THREE)",
            "qa.slerp(qb,",
            "this._transitionTravel",
            "this._motionEnvelope",
            "this._prevMotionOff",
            "coArticZ",
            "Math.exp(-dt * 8.5",
        ):
            self.assertIn(token, self.avatar_js)

    def test_no_sign_speak_assets_copied_and_asl_isl_kept_separate(self):
        lowered = self.avatar_js.lower()
        self.assertNotIn("sign-speak.com", lowered)
        self.assertNotIn("api.sign-speak", lowered)
        self.assertIn('? " [ISL]"', self.avatar_js)

        isl_plan = sp.plan_text_to_signs("namaste", sign_language="ISL")
        asl_plan = sp.plan_text_to_signs("hello", sign_language="ASL")
        self.assertEqual(isl_plan["sign_language"], "ISL")
        self.assertEqual(asl_plan["sign_language"], "ASL")
        self.assertEqual(isl_plan["tokens"][0]["sign_key"], "ISL_NAMASTE")
        self.assertEqual(asl_plan["tokens"][0]["sign_key"], "HELLO")

        # Catalog separates ASL and ISL entries distinctly
        all_entries = sd.get_all_sign_entries()
        isl_items = [item for item in all_entries if item["sign_language"] == "ISL"]
        asl_items = [item for item in all_entries if item["sign_language"] == "ASL"]
        self.assertGreaterEqual(len(isl_items), 1)
        self.assertGreaterEqual(len(asl_items), 30)
        self.assertTrue(all(item["key"].startswith("ISL_") for item in isl_items))

    def test_avatar_pages_render_and_service_worker_cache_bumped(self):
        for route in ("/", "/translator", "/learning", "/video-studio"):
            res = self.client.get(route)
            self.assertEqual(res.status_code, 200, f"{route} failed")
            html = res.get_data(as_text=True)
            self.assertIn("/static/js/sign-avatar.js", html)

        with open(os.path.join(self.root, "static", "sw.js"), "r", encoding="utf-8") as fh:
            sw = fh.read()
        m = re.search(r'const CACHE_NAME = "silent-voice-v(\d+)";', sw)
        self.assertIsNotNone(m)
        self.assertGreaterEqual(int(m.group(1)), 20)


if __name__ == "__main__":
    unittest.main()
