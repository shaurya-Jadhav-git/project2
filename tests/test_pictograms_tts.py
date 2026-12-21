import html as html_lib
import os
import re
import tempfile
import unittest

_picto_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_picto_tmp_db.close()
os.environ["SILENT_VOICE_DB"] = _picto_tmp_db.name

import app as sv_app  # noqa: E402
import database as db  # noqa: E402
import sign_data as sd  # noqa: E402


class PictogramsTTSTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db.init_db()
        sv_app.app.config["TESTING"] = True

    def setUp(self):
        self.client = sv_app.app.test_client()
        self.root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

    def test_pictograms_page_has_autospeak_on_all_cards_and_notice_controls(self):
        res = self.client.get("/pictograms")
        self.assertEqual(res.status_code, 200)
        body = self.client.get("/pictograms").get_data(as_text=True)
        decoded_html = html_lib.unescape(body)

        self.assertIn('id="pictogramAutoSpeak" checked', body)
        self.assertIn('id="pictogramVoiceNotice"', body)
        self.assertIn('id="pictogramFallbackSpeakBtn"', body)
        self.assertIn('id="pictogramOfflineBadge"', body)
        self.assertIn('src="/static/js/pictograms.js"', body)

        # Every pictogram card renders full phrase, id, label, and category attributes
        for item in sd.PICTOGRAM_ITEMS:
            self.assertIn(f'data-picto-id="{item["id"]}"', body)
            self.assertIn(item["phrase"], decoded_html)
            self.assertIn(item["label"], decoded_html)

    def test_voice_assistant_and_pictograms_js_cover_late_voices_mobile_cancel_and_persistence(self):
        with open(os.path.join(self.root, "static", "js", "voice-assistant.js"), "r", encoding="utf-8") as fh:
            va_js = fh.read()
        self.assertIn("voiceschanged", va_js)
        self.assertIn("getLanguageVoiceStatus", va_js)
        self.assertIn("hindi_fallback", va_js)
        self.assertIn("missing_indic", va_js)
        self.assertIn("window.speechSynthesis.cancel()", va_js)
        self.assertIn("_activeUtterance", va_js)
        self.assertIn("_speakToken", va_js)

        self.assertIn("sv:voices-updated", va_js)
        self.assertIn("onVoicesChange", va_js)

        with open(os.path.join(self.root, "static", "js", "pictograms.js"), "r", encoding="utf-8") as fh:
            picto_js = fh.read()
        self.assertIn("sv_picto_autospeak", picto_js)
        self.assertIn("readAutoSpeakPref", picto_js)
        self.assertIn("writeAutoSpeakPref", picto_js)
        self.assertIn("SVI18n.getSpeechLocale()", picto_js)
        self.assertIn("SVI18n.getPictogram", picto_js)
        self.assertIn("onVoicesChange", picto_js)
        self.assertIn("sv_offline_pictograms", picto_js)

    def test_i18n_covers_all_pictograms_and_voice_notices_in_en_mr_hi(self):
        with open(os.path.join(self.root, "static", "js", "i18n.js"), "r", encoding="utf-8") as fh:
            i18n_js = fh.read()

        for key in (
            "picto_offline_badge",
            "picto_voice_mr_hi_fallback",
            "picto_voice_hi_mr_fallback",
            "picto_voice_missing_indic",
            "picto_voice_fallback_en_btn",
            "picto_voice_error",
        ):
            self.assertEqual(
                len(re.findall(rf"\b{key}\s*:", i18n_js)),
                3,
                f"Expected {key} in all 3 languages (en, mr, hi) in i18n.js",
            )

        for item in sd.PICTOGRAM_ITEMS:
            pid = item["id"]
            self.assertGreaterEqual(
                len(re.findall(rf"\b{re.escape(pid)}\s*:\s*\{{", i18n_js)),
                2,
                f"Expected localized mr and hi entries for pictogram {pid}",
            )

    def test_service_worker_precaches_pictograms_and_tts_assets(self):
        res = self.client.get("/sw.js")
        self.assertEqual(res.status_code, 200)
        sw_body = res.get_data(as_text=True)
        res.close()
        for asset in ('"/pictograms"', '"/offline"', '"/static/js/pictograms.js"', '"/static/js/voice-assistant.js"', '"/static/js/i18n.js"'):
            self.assertIn(asset, sw_body)


if __name__ == "__main__":
    unittest.main()
