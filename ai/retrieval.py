"""Grounded retrieval over sign_data.py vocabulary, lessons, pictograms, and app help."""
from dataclasses import dataclass, field
import re
import database as db
from sign_data import (
    ALPHABET_SIGNS,
    BEGINNER_LESSONS,
    COMMON_WORD_SIGNS,
    ISL_SIGNS,
    NUMBER_SIGNS,
    PHRASE_SIGNS,
    PICTOGRAM_ITEMS,
)

APP_HELP_DOCS = [
    {
        "id": "help-home",
        "pages": {"home", ""},
        "title": "Home & 3D Avatar Studio (/)",
        "keywords": {"home", "hero", "3d", "studio", "rotate", "orbit", "angle", "preset"},
        "text": (
            "Home (/) introduces SILENT VOICE and includes an Interactive 3D Virtual Human Studio where you can "
            "type English, Hindi, or Marathi phrases, switch camera angles (Front, Left, Right, Side, Hands), "
            "zoom, Auto-Orbit, and enable Slow-Motion (0.4x)."
        ),
    },
    {
        "id": "help-translator",
        "pages": {"translator"},
        "title": "Live Two-Way Translator (/translator)",
        "keywords": {"translator", "camera", "webcam", "mediapipe", "speech", "mic", "microphone", "3d", "avatar", "slow", "fingerspell", "translate", "grammar", "asl", "isl"},
        "text": (
            "Live Translator (/translator) supports Sign-to-Speech via browser webcam (MediaPipe Hands 21 landmarks + "
            "static posture matching for 14 ASL letters A,B,C,D,E,F,I,L,O,S,U,V,W,Y, numbers 0-9, and I Love You; "
            "dynamic/two-hand/body-contact signs are visual-only) and Speech/Text-to-3D Sign using our phrase/word/"
            "fingerspelling planner (not full sign language grammar) with a rotatable Three.js avatar, plus optional "
            "Sign-Speak ASL API avatar/clip translation (cloud ASL clips upload only with explicit user confirmation)."
        ),
    },
    {
        "id": "help-learning",
        "pages": {"learning"},
        "title": "AI Learning Mode (/learning)",
        "keywords": {"learn", "learning", "lesson", "lessons", "practice", "alphabet", "alphabets", "number", "numbers", "favorite", "favorites", "free"},
        "text": (
            "Learning Mode (/learning) is completely free and works without AI tokens. It offers 4 Beginner Lessons, "
            "26 ASL alphabets (A-Z), 10 numbers (0-9), and 15 daily words with SVG hand guides, 3D avatar demos, "
            "voice pronunciation, favorite stars, and webcam practice."
        ),
    },
    {
        "id": "help-pictograms",
        "pages": {"pictograms", "offline"},
        "title": "Quick Pictograms & Offline Emergency Phrases (/pictograms, /offline)",
        "keywords": {"pictogram", "pictograms", "emergency", "offline", "hospital", "water", "food", "help", "free", "pwa"},
        "text": (
            "Quick Pictograms (/pictograms) and Offline Quick Access (/offline) provide 12 large one-tap cards "
            "for Yes/No, Help, Thank You, Emergency, Food & Water, Hospital, Education, and Daily Needs. "
            "They stay free, speak aloud via Web Speech TTS, and require no AI tokens."
        ),
    },
    {
        "id": "help-accessibility",
        "pages": {"dashboard", "features", "about", "contact", "auth"},
        "title": "Multilingual & Accessibility Settings (/dashboard)",
        "keywords": {"language", "hindi", "marathi", "english", "contrast", "high-contrast", "voice", "dashboard", "token", "tokens", "privacy", "about", "features", "contact", "auth"},
        "text": (
            "SILENT VOICE supports English, Marathi, and Hindi from the navbar language selector, high-contrast "
            "accessibility mode, AI token balance tracking, and voice speed preferences in Dashboard (/dashboard), "
            "with local-only default camera processing and explicit user confirmation before uploading optional Sign-Speak ASL clips. "
            "If you sign in with Google, Silent Voice stores only your Google subject ID (sub), email address, and display name."
        ),
    },
    {
        "id": "help-video-studio",
        "pages": {"video_studio"},
        "title": "Sign Language Video Studio (/video-studio)",
        "keywords": {"video", "studio", "record", "mediarecorder", "webm", "mp4", "script", "captions", "download", "export"},
        "text": (
            "Video Studio (/video-studio) estimates token cost first and asks confirmation, lets AI write a short "
            "grounded script planned into verified/unverified signs, allows script editing and multi-day/length caps, "
            "and renders downloadable WebM/MP4 videos locally via MediaRecorder with captions and optional audio cues."
        ),
    },
]

MULTILINGUAL_TERM_MAP = {
    "नमस्ते": "HELLO",
    "नमस्कार": "HELLO",
    "धन्यवाद": "THANK YOU",
    "शुक्रिया": "THANK YOU",
    "हाँ": "YES",
    "हां": "YES",
    "होय": "YES",
    "नहीं": "NO",
    "नाही": "NO",
    "कृपया": "PLEASE",
    "मदद": "HELP",
    "मदत": "HELP",
    "प्यार": "LOVE",
    "प्रेम": "LOVE",
    "माफ": "SORRY",
    "माफ़": "SORRY",
    "पानी": "WATER",
    "पाणी": "WATER",
    "भोजन": "FOOD",
    "अन्न": "FOOD",
    "अच्छा": "GOOD",
    "चांगले": "GOOD",
    "रुकें": "STOP",
    "थांबा": "STOP",
    "अस्पताल": "HOSPITAL",
    "रुग्णालय": "HOSPITAL",
    "आपातकाल": "EMERGENCY",
    "आणीबाणी": "EMERGENCY",
    "स्कूल": "EDUCATION",
    "शिक्षा": "EDUCATION",
    "शाळा": "EDUCATION",
    "शिक्षण": "EDUCATION",
}


@dataclass
class RetrievalResult:
    query: str
    matched_signs: list = field(default_factory=list)
    matched_lessons: list = field(default_factory=list)
    matched_pictograms: list = field(default_factory=list)
    matched_help: list = field(default_factory=list)
    context_blocks: list = field(default_factory=list)
    sources: list = field(default_factory=list)


_STOPWORDS = {
    "a", "an", "the", "and", "or", "to", "for", "of", "in", "on", "with", "how",
    "do", "i", "is", "use", "can", "you", "your", "me", "about", "what", "when",
}


def _tokenize(text: str) -> list[str]:
    cleaned = re.sub(r"[^\w\u0900-\u097F]+", " ", (text or "").lower())
    return [tok for tok in cleaned.split() if tok]


def _format_sign_block(sign: dict) -> str:
    cam = "yes" if sign.get("camera_supported") else f"no ({sign.get('camera_notes') or 'visual guide only'})"
    motion = sign.get("motion") or "static"
    pose = sign.get("pose") or {}
    rhand = pose.get("right_hand") or {}
    palm = (rhand.get("palm_orientation") or {}).get("facing", "forward")
    zone = (rhand.get("location") or {}).get("zone", "neutral_space")
    lang = sign.get("sign_language", "ASL")
    status = sign.get("verification_status", "unverified")
    ref = sign.get("reference_source", "catalog")
    return (
        f"[SIGN key=\"{sign['key']}\" label=\"{sign['label']}\" sign_language={lang} "
        f"verification_status={status} category={sign['category']} "
        f"difficulty={sign.get('difficulty', 'Beginner')} camera_supported={cam} motion={motion} "
        f"palm={palm} location={zone} two_handed={bool(pose.get('two_handed'))} "
        f"reference_source=\"{ref}\" fingers={sign.get('fingers')}] Instruction: {sign['instruction']}"
    )


def _format_lesson_block(lesson: dict) -> str:
    return (
        f"[LESSON id={lesson['id']} level={lesson['level']}] {lesson['title']}: "
        f"{lesson['description']} Signs: {', '.join(lesson['signs'])}."
    )


def _format_pictogram_block(item: dict) -> str:
    return (
        f"[PICTOGRAM id={item['id']} category={item['category']}] {item['label']}: "
        f"\"{item['phrase']}\""
    )


def retrieve_context(query: str, max_items: int = 8, page: str = "", sign_language: str = "ASL") -> RetrievalResult:
    """Retrieve matching signs, lessons, pictograms, and page-aware app help text for a query."""
    tokens = _tokenize(query)
    token_set = set(tokens)
    meaningful_tokens = token_set - _STOPWORDS
    upper_query = (query or "").upper()
    pref_lang = str(sign_language or "ASL").strip().upper()

    # Expand Devanagari/multilingual aliases into canonical keys
    canonical_hits = set()
    for raw_tok in (query or "").split():
        stripped = raw_tok.strip(".,!?।\"'()")
        if stripped in MULTILINGUAL_TERM_MAP:
            canonical_hits.add(MULTILINGUAL_TERM_MAP[stripped])

    all_signs = (
        list(PHRASE_SIGNS)
        + list(COMMON_WORD_SIGNS)
        + list(ALPHABET_SIGNS)
        + list(NUMBER_SIGNS)
        + list(ISL_SIGNS)
    )
    signs_by_key = {s["key"].upper(): s for s in all_signs}

    # Include ONLY admin-approved custom help docs and phrase mappings
    approved_help_docs = []
    approved_phrase_keys = set()
    try:
        snap = db.get_active_knowledge_snapshot()
        for hd in snap.get("help_docs") or []:
            approved_help_docs.append(
                {
                    "id": hd.get("id") or "help-approved",
                    "pages": set(hd.get("pages") or [""]),
                    "title": hd.get("title") or hd.get("id") or "Approved Help",
                    "keywords": set(hd.get("keywords") or []),
                    "text": hd.get("text") or "",
                    "_is_approved": True,
                }
            )
        for pm in snap.get("phrase_mappings") or []:
            phrase = str(pm.get("phrase") or "").strip().upper()
            target_sk = str(pm.get("sign_key") or "").strip().upper()
            p_lang = str(pm.get("sign_language") or "ASL").strip().upper()
            if phrase and phrase in upper_query and target_sk in signs_by_key:
                if signs_by_key[target_sk].get("sign_language") == p_lang:
                    approved_phrase_keys.add(target_sk)
    except (db.DBError, AttributeError):
        pass

    scored_signs = []
    for sign in all_signs:
        key_upper = sign["key"].upper()
        label_lower = sign["label"].lower()
        score = 0
        if key_upper in approved_phrase_keys:
            score += 11
        if key_upper in canonical_hits or any(str(a).upper() in canonical_hits for a in (sign.get("aliases") or [])):
            score += 10
        if len(key_upper) > 1 and key_upper in upper_query:
            score += 8
        elif len(key_upper) == 1 and key_upper.lower() in token_set:
            ch = re.escape(key_upper.lower())
            explicit_letter = bool(
                re.search(rf"\b(?:letter|alphabet|character|number|digit|sign(?:\s+for)?)\s+['\"]?{ch}['\"]?\b", query or "", re.IGNORECASE)
            )
            if explicit_letter or len(tokens) == 1:
                score += 8
            elif key_upper not in ("A", "I"):
                score += 4 if ("letter" in token_set or "alphabet" in token_set or "number" in token_set or len(tokens) <= 2) else 1
        if label_lower in meaningful_tokens:
            score += 6
        instr_words = set(_tokenize(sign.get("instruction", ""))) - _STOPWORDS
        overlap = len(meaningful_tokens & instr_words)
        if overlap >= 2:
            score += overlap
        if score > 0:
            if sign.get("sign_language") == pref_lang:
                score += 2
            elif pref_lang != "ISL" and "isl" in token_set and sign.get("sign_language") == "ISL":
                score += 3
            scored_signs.append((score, sign))

    scored_signs.sort(key=lambda pair: (-pair[0], pair[1]["key"]))
    matched_signs = [s for _, s in scored_signs[:3]]

    scored_lessons = []
    for lesson in BEGINNER_LESSONS:
        hay = set(_tokenize(f"{lesson['title']} {lesson['description']} {' '.join(lesson['signs'])}")) - _STOPWORDS
        score = len(meaningful_tokens & hay)
        if any(s["key"] in lesson["signs"] for s in matched_signs):
            score += 3
        if "lesson" in token_set or "lessons" in token_set or "beginner" in token_set or "learn" in token_set:
            score += 2
        if score > 0:
            scored_lessons.append((score, lesson))
    scored_lessons.sort(key=lambda pair: -pair[0])
    matched_lessons = [l for _, l in scored_lessons[:2]]

    scored_pictos = []
    for item in PICTOGRAM_ITEMS:
        hay = set(_tokenize(f"{item['label']} {item['category']} {item['phrase']}")) - _STOPWORDS
        score = len(meaningful_tokens & hay)
        if "pictogram" in token_set or "pictograms" in token_set or "emergency" in token_set or "offline" in token_set:
            if item["id"] == "emergency":
                score += 3
        if score > 0:
            scored_pictos.append((score, item))
    scored_pictos.sort(key=lambda pair: -pair[0])
    matched_pictograms = [p for _, p in scored_pictos[:2]]

    clean_page = (page or "").strip().lower()
    scored_help = []
    for doc in APP_HELP_DOCS + approved_help_docs:
        kw_hits = len(token_set & set(doc.get("keywords") or ()))
        score = kw_hits
        if doc.get("_is_approved") and kw_hits > 0:
            score += 5
        if clean_page and clean_page in set(doc.get("pages") or ()):
            score += 4
        if score > 0:
            scored_help.append((score, doc))
    scored_help.sort(key=lambda pair: -pair[0])
    matched_help = [d for _, d in scored_help[:2]]
    if not matched_help:
        matched_help = [APP_HELP_DOCS[1]]

    # Allocate slots across all 4 categories so app help text is always included alongside sign/lesson/pictogram matches
    blocks = []
    sources = []
    for s in matched_signs[:3]:
        blocks.append(_format_sign_block(s))
        sources.append(f"sign:{s['key']}")
    for l in matched_lessons[:2]:
        blocks.append(_format_lesson_block(l))
        sources.append(f"lesson:{l['id']}")
    for p in matched_pictograms[:2]:
        blocks.append(_format_pictogram_block(p))
        sources.append(f"pictogram:{p['id']}")
    for h in matched_help[:2]:
        if len(blocks) < max_items:
            blocks.append(f"[APP_HELP id={h['id']}] {h['title']}: {h['text']}")
            sources.append(f"help:{h['id']}")
        elif not any(src.startswith("help:") for src in sources):
            blocks[-1] = f"[APP_HELP id={h['id']}] {h['title']}: {h['text']}"
            sources[-1] = f"help:{h['id']}"

    return RetrievalResult(
        query=query,
        matched_signs=matched_signs,
        matched_lessons=matched_lessons,
        matched_pictograms=matched_pictograms,
        matched_help=matched_help,
        context_blocks=blocks[:max_items],
        sources=sources[:max_items],
    )
