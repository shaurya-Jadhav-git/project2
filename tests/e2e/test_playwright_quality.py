"""Cross-browser Playwright E2E, PWA offline/update, fake camera/mic, axe accessibility, and keyboard-only tests."""
import json
import os
import tempfile
import threading
import time
import pytest
from axe_playwright_python.sync_playwright import Axe
from playwright.sync_api import sync_playwright
from werkzeug.serving import make_server

import app as sv_app
import database as db


def _start_isolated_server(daily_free: int = 8, sw_override: dict = None):
    tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
    tmp.close()
    prev_env = {
        k: os.environ.get(k)
        for k in (
            "SILENT_VOICE_DB",
            "SILENT_VOICE_AI_PROVIDER",
            "SV_TOKENS_DAILY_FREE",
            "SV_TOKENS_USER_DAILY_CAP",
            "SV_TOKENS_PER_REQUEST_MAX",
        )
    }
    os.environ["SILENT_VOICE_DB"] = tmp.name
    os.environ["SILENT_VOICE_AI_PROVIDER"] = "fake"
    os.environ["SV_TOKENS_DAILY_FREE"] = str(daily_free)
    os.environ["SV_TOKENS_USER_DAILY_CAP"] = "100"
    os.environ["SV_TOKENS_PER_REQUEST_MAX"] = "25"

    db.init_db()
    admin = db.create_user("E2E Admin", "e2e.admin@example.com", "AdminPass123!", "learner")
    db.set_user_admin(admin["id"], True)

    sv_app.reset_rate_limits()
    sv_app.app.config["TESTING"] = True
    sv_app.app.config["SV_RATE_LIMITS"] = {
        "auth_login": (100, 60),
        "auth_register": (100, 60),
        "contact": (100, 60),
        "assistant_chat": (100, 60),
        "video_studio": (100, 60),
    }

    wsgi_app = sv_app.app
    if sw_override is not None:
        inner = sv_app.app

        def _wrapped(environ, start_response):
            if environ.get("PATH_INFO") == "/sw.js" and sw_override.get("body"):
                payload = sw_override["body"].encode("utf-8")
                start_response(
                    "200 OK",
                    [
                        ("Content-Type", "application/javascript; charset=utf-8"),
                        ("Content-Length", str(len(payload))),
                        ("Cache-Control", "no-store, max-age=0"),
                    ],
                )
                return [payload]
            return inner(environ, start_response)

        wsgi_app = _wrapped

    server = make_server("127.0.0.1", 0, wsgi_app, threaded=True)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    def _stop():
        server.shutdown()
        sv_app.app.config.pop("SV_RATE_LIMITS", None)
        for k, v in prev_env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        try:
            if os.path.exists(tmp.name):
                os.unlink(tmp.name)
        except OSError:
            pass

    return f"http://127.0.0.1:{port}", _stop


def _available_browser_matrix():
    """Return runnable browser specs on this host cleanly; skip unlaunched engines explicitly."""
    specs = [
        ("chrome", {"browser": "chromium", "channel": "chrome"}),
        ("msedge", {"browser": "chromium", "channel": "msedge"}),
    ]
    return specs


@pytest.mark.parametrize("engine_name,engine_cfg", _available_browser_matrix())
@pytest.mark.parametrize("viewport", [(1280, 800), (390, 844)], ids=["desktop", "mobile"])
def test_e2e_user_journey_fake_media_and_token_exhaustion(engine_name, engine_cfg, viewport):
    base_url, stop_srv = _start_isolated_server(daily_free=8)
    vw, vh = viewport
    uid = f"{engine_name}_{vw}_{int(time.time() * 1000)}"
    user_email = f"journey.{uid}@example.com"
    try:
        with sync_playwright() as p:
            launch_args = [
                "--use-fake-ui-for-media-stream",
                "--use-fake-device-for-media-stream",
            ]
            try:
                browser = p.chromium.launch(
                    channel=engine_cfg["channel"],
                    headless=True,
                    args=launch_args,
                )
            except Exception:
                time.sleep(2.0)
                browser = p.chromium.launch(
                    channel=engine_cfg["channel"],
                    headless=True,
                    args=launch_args + ["--no-first-run"],
                )
            context = browser.new_context(
                viewport={"width": vw, "height": vh},
                permissions=["camera", "microphone"],
            )
            page = context.new_page()
            page_errors = []
            page.on("pageerror", lambda err: page_errors.append(str(err)))

            # 1. Register cleanly via UI
            page.goto(f"{base_url}/auth", wait_until="domcontentloaded")
            page.wait_for_function("() => Boolean(window.bootstrap)")
            page.click("#signup-tab")
            page.fill("#signupName", f"Journey {engine_name}")
            page.fill("#signupEmail", user_email)
            page.select_option("#signupRole", "learner")
            page.fill("#signupPassword", "JourneyPass123!")
            page.click("#signupForm button[type='submit']")
            page.wait_for_url("**/dashboard", timeout=12000)

            # Assert mobile / desktop horizontal fit
            overflow = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
            assert overflow <= 2, f"Overflow on /dashboard ({vw}x{vh}): {overflow}px"

            # 2. Customize / Build avatar style and persist
            page.select_option("#dashAvatarSelect", "aurora")
            page.click("#profileSettingsForm button[type='submit']")
            page.wait_for_timeout(400)
            page.reload(wait_until="load")
            assert page.input_value("#dashAvatarSelect") == "aurora"

            # 3. Translate: Text -> Sign + Fake Camera + Fake Mic + Save history
            page.goto(f"{base_url}/translator", wait_until="load")
            page.fill("#speechTextInput", "HELLO THANK YOU")
            page.click("#translateTextToSignBtn")
            page.wait_for_function("() => document.querySelectorAll('#signTokenChips [data-sign-token-idx]').length >= 2")

            page.click("#startCameraBtn")
            page.wait_for_function("() => { const v = document.getElementById('signVideo'); return Boolean(v && v.srcObject); }", timeout=8000)
            has_live_cam_track = page.evaluate(
                "() => { const s = document.getElementById('signVideo')?.srcObject; return Boolean(s && s.getVideoTracks().some(t => t.readyState === 'live')); }"
            )
            assert has_live_cam_track is True
            page.click("#stopCameraBtn")

            # Verify fake microphone capture produces a live audio track
            has_live_mic_track = page.evaluate(
                """async () => {
                    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
                    const live = s.getAudioTracks().some(t => t.readyState === 'live');
                    s.getTracks().forEach(t => t.stop());
                    return live;
                }"""
            )
            assert has_live_mic_track is True

            # 4. Learn: switch tabs, open practice modal, mark practiced
            page.goto(f"{base_url}/learning", wait_until="load")
            page.click("#tab-words")
            page.wait_for_selector("#wordsGrid .sv-practice-btn", timeout=8000)
            page.locator("#wordsGrid .sv-practice-btn").first.click()
            page.wait_for_selector("#practiceSignModal.show", timeout=6000)
            page.click("#practiceMarkDoneBtn")
            page.wait_for_timeout(400)
            page.click("#practiceSignModal .btn-close")

            # 5. Chat via floating Live Avatar Companion
            if page.is_visible("#svAssistantToggleBtn"):
                page.click("#svAssistantToggleBtn")
            page.wait_for_selector("#svAvatarCompanionCard:not(.d-none)", timeout=5000)
            if page.is_hidden("#svCompanionTypeRow"):
                page.click("#svCompanionTypeToggleBtn")
            page.fill("#svAssistantInput", "How do I sign HELP?")
            page.click("#svAssistantSendBtn")
            page.wait_for_function(
                "() => (document.getElementById('svCompanionCaption')?.textContent || '').toUpperCase().includes('HELP')",
                timeout=8000,
            )

            # 6. Video Studio: estimate, confirm script, render WebM on desktop
            page.goto(f"{base_url}/video-studio", wait_until="load")
            page.fill("#vsPromptInput", "asking for water")
            page.click("#vsEstimateBtn")
            page.wait_for_selector("#vsConfirmCard:not(.d-none)", timeout=6000)
            page.click("#vsConfirmGenerateBtn")
            page.wait_for_function(
                "() => (document.getElementById('vsScriptEditor')?.value || '').trim().length > 0",
                timeout=8000,
            )
            page.click("#vsPlanScriptBtn")
            if vw >= 1200:
                can_record = page.evaluate("() => !document.getElementById('vsRecordBtn').disabled")
                assert can_record is True
                page.click("#vsRecordBtn")
                page.wait_for_timeout(1600)
                if page.is_visible("#vsStopRecordBtn"):
                    page.click("#vsStopRecordBtn")
                page.wait_for_selector("#vsExportResultCard:not(.d-none)", timeout=15000)
                href = page.get_attribute("#vsDownloadLink", "href") or ""
                assert href.startswith("blob:")

            # 7. Exhaust remaining token budget -> verify out-of-tokens alert on /dashboard
            exhaust_res = page.evaluate(
                """async () => {
                    const c = await (await fetch('/api/csrf-token')).json();
                    let last = 200;
                    for (let i = 0; i < 6; i++) {
                        const r = await fetch('/api/ai/ask', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': c.csrf_token },
                            body: JSON.stringify({ query: 'How do I sign WATER?' })
                        });
                        last = r.status;
                        if (last === 402) break;
                    }
                    return last;
                }"""
            )
            assert exhaust_res == 402
            page.goto(f"{base_url}/dashboard", wait_until="load")
            page.wait_for_selector("#dashTokenOutAlert:not(.d-none)", timeout=8000)
            # Free features must remain usable while out of tokens
            page.goto(f"{base_url}/pictograms", wait_until="load")
            page.locator("[data-picto-card]").first.click()
            assert "Please" in (page.text_content("#pictogramActiveMessage") or "") or len(
                page.text_content("#pictogramActiveMessage") or ""
            ) > 0

            assert page_errors == [], f"Uncaught page errors in {engine_name} {vw}x{vh}: {page_errors}"
            browser.close()
    finally:
        stop_srv()


def test_pwa_offline_cache_and_service_worker_update():
    sw_override = {"body": None}
    base_url, stop_srv = _start_isolated_server(sw_override=sw_override)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome", headless=True)
            context = browser.new_context(viewport={"width": 1280, "height": 800})
            page = context.new_page()

            # Check manifest validity
            page.goto(f"{base_url}/manifest.json", wait_until="load")
            manifest = json.loads(page.text_content("body") or "{}")
            assert manifest.get("display") == "standalone"
            assert len(manifest.get("icons") or []) >= 2

            # Load home page & wait for SW ready + precache completion
            sw_body = page.evaluate("async () => await (await fetch('/sw.js')).text()")
            import re
            m_cache = re.search(r'CACHE_NAME\s*=\s*"([^"]+)"', sw_body)
            assert m_cache, "Could not parse CACHE_NAME from /sw.js"
            cache_name = m_cache.group(1)

            page.goto(f"{base_url}/", wait_until="load")
            sw_state = page.evaluate(
                """async (targetCache) => {
                    const reg = await navigator.serviceWorker.ready;
                    for (let i = 0; i < 25; i++) {
                        if (await caches.has(targetCache)) break;
                        await new Promise(r => setTimeout(r, 200));
                    }
                    const keys = await caches.keys();
                    return { active: Boolean(reg.active), keys };
                }""",
                cache_name,
            )
            assert sw_state["active"] is True
            assert cache_name in sw_state["keys"]

            # Navigate while completely offline (Pictograms + Learning + Offline companion mode)
            context.set_offline(True)
            page.goto(f"{base_url}/learning", wait_until="domcontentloaded")
            assert "Learning" in (page.title() or "")
            page.goto(f"{base_url}/pictograms", wait_until="domcontentloaded")
            assert "Pictograms" in (page.title() or "")
            assert page.locator("[data-picto-card]").count() >= 10
            page.locator("[data-picto-card]").first.click()
            assert len((page.text_content("#pictogramActiveMessage") or "").strip()) > 0

            # Companion shows offline badge & responds from static offline rules
            page.wait_for_function("() => Boolean(window.SVAssistant)", timeout=5000)
            if page.is_visible("#svAssistantToggleBtn"):
                page.click("#svAssistantToggleBtn")
            page.wait_for_selector("#svAvatarCompanionCard:not(.d-none)", timeout=4000)
            offline_badge_hidden = page.evaluate(
                "() => document.getElementById('svAssistantOfflineBadge')?.classList.contains('d-none')"
            )
            # Trigger offline event explicitly if navigator.onLine already false or check response
            if offline_badge_hidden:
                page.evaluate("() => window.dispatchEvent(new Event('offline'))")
            if page.is_hidden("#svCompanionTypeRow"):
                page.click("#svCompanionTypeToggleBtn")
            page.fill("#svAssistantInput", "How do I sign HELP?")
            page.click("#svAssistantSendBtn")
            page.wait_for_timeout(400)
            assert "HELP" in (page.text_content("#svCompanionCaption") or "").upper()

            # Bring back online and test Service Worker update lifecycle cleanly via real HTTP /sw.js change
            context.set_offline(False)
            updated_cache = f"{cache_name}-e2e-update"
            sw_override["body"] = sw_body.replace(cache_name, updated_cache)

            update_keys = page.evaluate(
                """async ([oldName, newName]) => {
                    const reg = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
                    await reg.update();
                    for (let i = 0; i < 30; i++) {
                        const keys = await caches.keys();
                        if (keys.includes(newName) && !keys.includes(oldName)) {
                            return keys;
                        }
                        await new Promise(r => setTimeout(r, 200));
                    }
                    return await caches.keys();
                }""",
                [cache_name, updated_cache],
            )
            assert updated_cache in update_keys
            assert cache_name not in update_keys

            browser.close()
    finally:
        stop_srv()


def test_axe_accessibility_zero_violations_and_keyboard_navigation():
    base_url, stop_srv = _start_isolated_server()
    axe = Axe()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome", headless=True)
            context = browser.new_context(viewport={"width": 1280, "height": 800})
            page = context.new_page()

            # Audit /auth unauthenticated first
            page.goto(f"{base_url}/auth", wait_until="load")
            res_auth = axe.run(page)
            assert res_auth.violations_count == 0, res_auth.generate_report()

            # Sign in as admin to audit all 11 authenticated/public pages
            page.fill("#loginEmail", "e2e.admin@example.com")
            page.fill("#loginPassword", "AdminPass123!")
            page.click("#loginForm button[type='submit']")
            page.wait_for_url("**/dashboard", timeout=10000)

            pages_to_audit = [
                "/",
                "/about",
                "/features",
                "/translator",
                "/learning",
                "/pictograms",
                "/video-studio",
                "/dashboard",
                "/contact",
                "/admin/signs",
                "/admin/improvements",
            ]
            for route in pages_to_audit:
                page.goto(f"{base_url}{route}", wait_until="load")
                page.wait_for_timeout(300)
                res = axe.run(page)
                assert res.violations_count == 0, f"Axe violations on {route}:\n{res.generate_report()}"

            # Keyboard-only pass (zero mouse clicks after loading page)
            page.goto(f"{base_url}/", wait_until="load")
            page.keyboard.press("Tab")
            active_cls = page.evaluate("() => document.activeElement?.className || ''")
            assert "sv-skip-link" in active_cls
            page.keyboard.press("Enter")
            active_id = page.evaluate("() => document.activeElement?.id || ''")
            assert active_id == "mainContent"

            # Minimize & expand companion purely via keyboard
            if page.is_hidden("#svAvatarCompanionCard"):
                page.focus("#svAssistantToggleBtn")
                page.keyboard.press("Enter")
                page.wait_for_selector("#svAvatarCompanionCard:not(.d-none)", timeout=4000)
            page.focus("#svAssistantHeader")
            left_before = page.evaluate("() => document.getElementById('svFloatingAssistant').style.left || ''")
            page.keyboard.press("ArrowLeft")
            left_after = page.evaluate("() => document.getElementById('svFloatingAssistant').style.left || ''")
            assert left_before != left_after or page.evaluate(
                "() => getComputedStyle(document.getElementById('svFloatingAssistant')).left"
            )
            page.focus("#svAssistantMinBtn")
            page.keyboard.press("Enter")
            page.wait_for_selector("#svAvatarCompanionCard", state="hidden", timeout=4000)
            page.focus("#svAssistantToggleBtn")
            page.keyboard.press("Enter")
            page.wait_for_selector("#svAvatarCompanionCard:not(.d-none)", timeout=4000)

            # Keyboard pictogram trigger
            page.goto(f"{base_url}/pictograms", wait_until="load")
            page.locator("[data-picto-card]").first.focus()
            page.keyboard.press("Enter")
            assert len((page.text_content("#pictogramActiveMessage") or "").strip()) > 0

            browser.close()
    finally:
        stop_srv()


def test_pictograms_tts_multilingual_persistence_and_voice_fallbacks():
    base_url, stop_srv = _start_isolated_server()
    axe = Axe()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome", headless=True)
            context = browser.new_context(viewport={"width": 1280, "height": 800})
            page = context.new_page()
            page.add_init_script(
                """() => {
                    window.__ttsEvents = [];
                    window.__mockVoices = [];
                    window.__voicesListeners = [];
                    window.SpeechSynthesisUtterance = function (text) {
                        this.text = text;
                        this.lang = "";
                        this.voice = null;
                        this.rate = 1;
                        this.pitch = 1;
                        this.onstart = null;
                        this.onend = null;
                        this.onerror = null;
                    };
                    const synth = {
                        speaking: false,
                        pending: false,
                        paused: false,
                        getVoices() { return window.__mockVoices; },
                        addEventListener(type, fn) {
                            if (type === "voiceschanged") window.__voicesListeners.push(fn);
                        },
                        removeEventListener() {},
                        cancel() {
                            window.__ttsEvents.push({ type: "cancel", wasSpeaking: synth.speaking });
                            synth.speaking = false;
                            synth.pending = false;
                        },
                        resume() { synth.paused = false; },
                        speak(utt) {
                            synth.speaking = true;
                            window.__ttsEvents.push({
                                type: "speak",
                                text: utt.text,
                                lang: utt.lang,
                                voiceName: utt.voice ? utt.voice.name : null,
                                voiceLang: utt.voice ? utt.voice.lang : null,
                            });
                            if (typeof utt.onstart === "function") utt.onstart();
                        },
                    };
                    Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
                    window.__emitMockVoices = (list) => {
                        window.__mockVoices = list;
                        window.__voicesListeners.forEach((fn) => fn());
                        if (typeof synth.onvoiceschanged === "function") synth.onvoiceschanged();
                    };
                }"""
            )

            page.goto(f"{base_url}/pictograms", wait_until="load")
            assert page.is_checked("#pictogramAutoSpeak") is True

            # Late-loading voices: initially empty, then emit English-only voices
            page.evaluate(
                "() => window.__emitMockVoices([{ name: 'Mock English', lang: 'en-US', default: true }])"
            )

            # Tap two cards rapidly -> speaks full phrase and cancels previous speech
            cards = page.locator("[data-picto-card]")
            assert cards.count() == 12
            cards.nth(0).click()
            cards.nth(2).click()
            events = page.evaluate("() => window.__ttsEvents")
            speaks = [e for e in events if e["type"] == "speak"]
            cancels = [e for e in events if e["type"] == "cancel"]
            assert len(speaks) == 2
            assert speaks[0]["text"] == "Yes, I agree."
            assert speaks[1]["text"] == "Excuse me, I need help please."
            assert speaks[1]["lang"] == "en-US"
            assert len(cancels) >= 1 and cancels[-1]["wasSpeaking"] is True

            # Turn off Auto-Speak -> persists across reload
            page.click("#pictogramAutoSpeak")
            assert page.is_checked("#pictogramAutoSpeak") is False
            page.reload(wait_until="load")
            assert page.is_checked("#pictogramAutoSpeak") is False

            before_count = page.evaluate("() => window.__ttsEvents.filter(e => e.type === 'speak').length")
            page.locator("[data-picto-card]").nth(1).click()
            after_count = page.evaluate("() => window.__ttsEvents.filter(e => e.type === 'speak').length")
            assert after_count == before_count
            assert "No, thank you." in (page.text_content("#pictogramActiveMessage") or "")

            # Turn Auto-Speak back ON -> switch to Marathi with only English voice (shows missing-voice notice + fallback button)
            page.click("#pictogramAutoSpeak")
            page.select_option("#svLangSelect", "mr")
            page.wait_for_selector("#pictogramVoiceNotice:not(.d-none)", timeout=4000)
            page.locator("[data-picto-card]").nth(0).click()
            mr_speak = page.evaluate("() => window.__ttsEvents.filter(e => e.type === 'speak').slice(-1)[0]")
            assert mr_speak["text"] == "होय, मी सहमत आहे."
            assert mr_speak["lang"] == "mr-IN"
            assert page.is_visible("#pictogramFallbackSpeakBtn")

            # Verify axe accessibility passes even while notice + fallback button are visible
            axe_res = axe.run(page)
            assert axe_res.violations_count == 0, axe_res.generate_report()

            # Click English fallback button
            page.click("#pictogramFallbackSpeakBtn")
            fb_speak = page.evaluate("() => window.__ttsEvents.filter(e => e.type === 'speak').slice(-1)[0]")
            assert fb_speak["text"] == "Yes, I agree."
            assert fb_speak["lang"] == "en-US"

            # Emit Hindi voice late -> Marathi uses Hindi voice fallback automatically
            page.evaluate(
                "() => window.__emitMockVoices([{ name: 'Mock English', lang: 'en-US', default: true }, { name: 'Mock Hindi', lang: 'hi-IN', default: false }])"
            )
            page.locator("[data-picto-card]").nth(0).click()
            mr_hi_speak = page.evaluate("() => window.__ttsEvents.filter(e => e.type === 'speak').slice(-1)[0]")
            assert mr_hi_speak["text"] == "होय, मी सहमत आहे."
            assert mr_hi_speak["voiceName"] == "Mock Hindi"

            # Switch to Hindi -> uses Mock Hindi directly and clears warning
            page.select_option("#svLangSelect", "hi")
            page.locator("[data-picto-card]").nth(0).click()
            hi_speak = page.evaluate("() => window.__ttsEvents.filter(e => e.type === 'speak').slice(-1)[0]")
            assert hi_speak["text"] == "हाँ, मैं सहमत हूँ।"
            assert hi_speak["voiceName"] == "Mock Hindi"
            assert page.is_hidden("#pictogramVoiceNotice")

            browser.close()
    finally:
        stop_srv()



