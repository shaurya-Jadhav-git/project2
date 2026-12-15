"""
Unified Text-to-Sign Planner for SILENT VOICE.
- Plans input text strictly in a single sign_language ('ASL' or 'ISL') — never mixing languages.
- Splits text deterministically: known phrases -> known words/numbers -> fingerspelling -> unavailable.
- References ONLY existing sign_data.py sign keys (never creates or invents poses).
- Explicitly reports signed, fingerspelled, unavailable items, transition hints (for repeated letters),
  and states that this output is not full sign language grammar.
"""
import re
import sqlite3

import database as db
from sign_data import (
    ALPHABET_SIGNS,
    COMMON_WORD_SIGNS,
    ISL_SIGNS,
    NUMBER_SIGNS,
    PHRASE_SIGNS,
    SIGN_LANGUAGES,
    get_all_signs_payload,
)

GRAMMAR_DISCLAIMER = (
    "Note: This sequence maps known phrases, words, and fingerspelling in source word order; "
    "it is not full ASL/ISL spatial or topic-comment grammar."
)

# Multilingual spoken/typed aliases mapped to canonical concept keys
_BASE_WORD_ALIASES = {
    "HI": "HELLO",
    "THANKS": "THANK YOU",
    "नमस्ते": "HELLO",
    "नमस्कार": "HELLO",
    "धन्यवाद": "THANK YOU",
    "शुक्रिया": "THANK YOU",
    "आभार": "THANK YOU",
    "हाँ": "YES",
    "हां": "YES",
    "होय": "YES",
    "हो": "YES",
    "नहीं": "NO",
    "नाही": "NO",
    "कृपया": "PLEASE",
    "मदद": "HELP",
    "सहायता": "HELP",
    "मदत": "HELP",
    "प्यार": "LOVE",
    "प्रेम": "LOVE",
    "माफ": "SORRY",
    "माफ़": "SORRY",
    "क्षमा": "SORRY",
    "पानी": "WATER",
    "पाणी": "WATER",
    "जल": "WATER",
    "भोजन": "FOOD",
    "खाना": "FOOD",
    "अन्न": "FOOD",
    "जेवण": "FOOD",
    "अच्छा": "GOOD",
    "बढ़िया": "GOOD",
    "चांगले": "GOOD",
    "छान": "GOOD",
    "रुकें": "STOP",
    "रुको": "STOP",
    "थांबा": "STOP",
    "थांब": "STOP",
    "अस्पताल": "HOSPITAL",
    "डॉक्टर": "HOSPITAL",
    "रुग्णालय": "HOSPITAL",
    "आपातकाल": "EMERGENCY",
    "आणीबाणी": "EMERGENCY",
    "शिक्षा": "EDUCATION",
    "स्कूल": "EDUCATION",
    "शाळा": "EDUCATION",
    "शिक्षण": "EDUCATION",
    "NAMASTE": "HELLO",
    "NAMASKAR": "HELLO",
    "DHANYAWAD": "THANK YOU",
    "SHUKRIYA": "THANK YOU",
    "MADAT": "HELP",
    "MADAD": "HELP",
    "PAANI": "WATER",
    "PANI": "WATER",
    "HOY": "YES",
    "NAHI": "NO",
}

_BASE_PHRASE_ALIASES = {
    "I LOVE YOU": "LOVE",
    "THANK YOU": "THANK YOU",
    "EXCUSE ME": "EXCUSE ME",
    "GOOD MORNING": "GOOD MORNING",
    "HOW ARE YOU": "HOW ARE YOU",
    "माफ करा": "SORRY",
}

_STRIP_PUNCT_RE = re.compile(r"^[\s.,!?;:\"'()\[\]{}।\-]+|[\s.,!?;:\"'()\[\]{}।\-]+$")
_MIXED_LANG_TAG_RE = re.compile(r"\b(ASL|ISL)\b", re.IGNORECASE)


def _clean_token(tok: str) -> str:
    return _STRIP_PUNCT_RE.sub("", tok or "").strip()


def _build_language_indexes(target_language: str, reviews_map: dict = None):
    payload = get_all_signs_payload(reviews_map=reviews_map)
    all_entries = (
        list(payload.get("phrases", PHRASE_SIGNS))
        + list(payload.get("words", COMMON_WORD_SIGNS))
        + list(payload.get("numbers", NUMBER_SIGNS))
        + list(payload.get("alphabets", ALPHABET_SIGNS))
        + list(payload.get("isl_signs", ISL_SIGNS))
    )
    lang_entries = [s for s in all_entries if s.get("sign_language") == target_language]
    by_key = {s["key"].upper(): s for s in lang_entries}

    phrase_lookup = {}
    word_lookup = {}
    alpha_lookup = {}

    for s in lang_entries:
        k_up = s["key"].upper()
        cat = s.get("category")
        if cat == "alphabet":
            alpha_lookup[k_up] = s
            continue
        if " " in k_up:
            phrase_lookup[k_up] = s
        else:
            word_lookup[k_up] = s
        for alias in s.get("aliases") or []:
            al_up = str(alias).strip().upper()
            if " " in al_up:
                phrase_lookup.setdefault(al_up, s)
            else:
                word_lookup.setdefault(al_up, s)

    if target_language == "ASL":
        for p_alias, target_key in _BASE_PHRASE_ALIASES.items():
            if target_key in by_key:
                phrase_lookup.setdefault(p_alias.upper(), by_key[target_key])
        for w_alias, target_key in _BASE_WORD_ALIASES.items():
            if target_key in by_key:
                word_lookup.setdefault(w_alias.upper(), by_key[target_key])

    # Include ONLY admin-approved custom phrase mappings for this sign_language
    try:
        snap = db.get_active_knowledge_snapshot()
        for pm in snap.get("phrase_mappings") or []:
            if str(pm.get("sign_language") or "ASL").strip().upper() != target_language:
                continue
            phrase_up = str(pm.get("phrase") or "").strip().upper()
            target_key = str(pm.get("sign_key") or "").strip().upper()
            if phrase_up and target_key in by_key:
                if " " in phrase_up:
                    phrase_lookup[phrase_up] = by_key[target_key]
                else:
                    word_lookup[phrase_up] = by_key[target_key]
    except (sqlite3.Error, AttributeError):
        pass

    return {
        "by_key": by_key,
        "phrases": phrase_lookup,
        "words": word_lookup,
        "alphabets": alpha_lookup,
    }


def plan_text_to_signs(
    text: str,
    *,
    sign_language: str = "ASL",
    allow_fingerspell: bool = True,
    reviews_map: dict = None,
) -> dict:
    """
    Plan an input sentence into an ordered sequence of existing sign keys.
    Priority: known phrases -> known words/numbers -> fingerspelling -> unavailable.
    Strictly enforces a single sign_language per sentence (never mixes ASL and ISL).
    """
    target_lang = str(sign_language or "ASL").strip().upper()
    if target_lang not in SIGN_LANGUAGES:
        raise ValueError(f"Unsupported sign_language {sign_language!r}. Choose one of {SIGN_LANGUAGES}.")

    raw_text = str(text or "").strip()
    mentioned_langs = {m.upper() for m in _MIXED_LANG_TAG_RE.findall(raw_text)}
    language_conflict = len(mentioned_langs) > 1 or (len(mentioned_langs) == 1 and target_lang not in mentioned_langs)
    notes = []
    if len(mentioned_langs) > 1:
        notes.append(
            f"Mixed sign language request ({', '.join(sorted(mentioned_langs))}) ignored; "
            f"planned strictly in {target_lang} without mixing languages."
        )
    elif len(mentioned_langs) == 1 and target_lang not in mentioned_langs:
        other = next(iter(mentioned_langs))
        notes.append(
            f"Input mentioned {other} while target sign_language is {target_lang}; "
            f"keeping output strictly in {target_lang}."
        )

    other_lang = "ISL" if target_lang == "ASL" else "ASL"
    idx = _build_language_indexes(target_lang, reviews_map=reviews_map)
    other_idx = _build_language_indexes(other_lang, reviews_map=reviews_map)

    raw_tokens = raw_text.split()
    cleaned_words = [_clean_token(t) for t in raw_tokens]

    plan_tokens = []
    signed_items = []
    fingerspelled_items = []
    unavailable_items = []

    def _push_token(tok: dict):
        prev_supported = next((t for t in reversed(plan_tokens) if t.get("supported")), None)
        is_repeated = bool(
            tok.get("supported")
            and prev_supported
            and prev_supported.get("sign_key") == tok.get("sign_key")
        )
        tok["index"] = len(plan_tokens)
        tok["repeated_from_prev"] = is_repeated
        tok["transition_mode"] = "rearticulate_bounce" if is_repeated else "smooth_blend"
        tok["transition_ms"] = 280 if is_repeated else 240
        tok["hold_ms"] = 850 if tok.get("kind") == "fingerspell" else 1150
        plan_tokens.append(tok)

    i = 0
    n = len(raw_tokens)
    while i < n:
        c = cleaned_words[i]
        if not c:
            i += 1
            continue

        # 1) Known phrases (check 4, 3, 2 word spans cleanly)
        matched_phrase = None
        matched_span = 0
        for span in (4, 3, 2):
            if i + span <= n:
                parts = [p for p in cleaned_words[i : i + span] if p]
                if len(parts) != span:
                    continue
                cand = " ".join(parts).upper()
                if cand in idx["phrases"]:
                    matched_phrase = (idx["phrases"][cand], " ".join(parts))
                    matched_span = span
                    break
        if matched_phrase:
            sign_entry, disp = matched_phrase
            _push_token({
                "display": disp,
                "source_word": disp,
                "sign_key": sign_entry["key"],
                "sign_language": target_lang,
                "verification_status": sign_entry.get("verification_status", "unverified"),
                "status": "signed",
                "kind": "phrase",
                "supported": True,
            })
            signed_items.append({
                "text": disp,
                "sign_key": sign_entry["key"],
                "kind": "phrase",
                "verification_status": sign_entry.get("verification_status", "unverified"),
            })
            i += matched_span
            continue

        upper_word = c.upper()

        # 2) Known words / numbers / multilingual aliases in target_language
        if upper_word in idx["words"]:
            sign_entry = idx["words"][upper_word]
            kind = "number" if sign_entry.get("category") == "number" else "word"
            _push_token({
                "display": c,
                "source_word": c,
                "sign_key": sign_entry["key"],
                "sign_language": target_lang,
                "verification_status": sign_entry.get("verification_status", "unverified"),
                "status": "signed",
                "kind": kind,
                "supported": True,
            })
            signed_items.append({
                "text": c,
                "sign_key": sign_entry["key"],
                "kind": kind,
                "verification_status": sign_entry.get("verification_status", "unverified"),
            })
            i += 1
            continue

        # 3) Fingerspelling using existing alphabet/number keys in target_language ONLY
        if allow_fingerspell and re.fullmatch(r"[A-Za-z0-9]+", upper_word):
            missing_chars = [
                ch for ch in upper_word
                if ch not in idx["alphabets"] and ch not in idx["words"]
            ]
            if not missing_chars:
                letters_used = []
                for ch in upper_word:
                    char_entry = idx["alphabets"].get(ch) or idx["words"].get(ch)
                    _push_token({
                        "display": ch,
                        "source_word": c,
                        "sign_key": char_entry["key"],
                        "sign_language": target_lang,
                        "verification_status": char_entry.get("verification_status", "unverified"),
                        "status": "fingerspelled",
                        "kind": "fingerspell",
                        "supported": True,
                    })
                    letters_used.append(char_entry["key"])
                fingerspelled_items.append({"text": c, "letters": letters_used})
                i += 1
                continue

        # 4) Unavailable in target_language (never invent or mix across languages!)
        if upper_word in other_idx["words"] or upper_word in other_idx["phrases"]:
            reason = f"Available only in {other_lang}, not {target_lang} (languages cannot be mixed)."
        elif not allow_fingerspell and re.fullmatch(r"[A-Za-z0-9]+", upper_word):
            reason = f"No word sign in {target_lang} and fingerspelling is disabled."
        else:
            reason = f"No {target_lang} sign or fingerspelling available."

        _push_token({
            "display": c,
            "source_word": c,
            "sign_key": None,
            "sign_language": target_lang,
            "verification_status": None,
            "status": "unavailable",
            "kind": "unavailable",
            "supported": False,
            "reason": reason,
        })
        unavailable_items.append({"text": c, "reason": reason})
        i += 1

    sign_keys = [tok["sign_key"] for tok in plan_tokens if tok.get("sign_key")]

    return {
        "input_text": raw_text,
        "sign_language": target_lang,
        "allow_fingerspell": bool(allow_fingerspell),
        "grammar_disclaimer": GRAMMAR_DISCLAIMER,
        "language_conflict": language_conflict,
        "notes": notes,
        "signed": signed_items,
        "fingerspelled": fingerspelled_items,
        "unavailable": unavailable_items,
        "sign_keys": sign_keys,
        "tokens": plan_tokens,
    }
