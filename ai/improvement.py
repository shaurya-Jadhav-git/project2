"""Reviewer scoring loop for consenting users' anonymized chats and feedback."""
import json
import re
from typing import Optional

from ai.config import AIConfig
from ai.privacy import contains_personal_details, scrub_personal_details
from ai.providers import AIError, AIProvider, ProviderRequest, build_provider_from_env
import database as db
from sign_data import SIGN_LANGUAGES, get_sign_by_key


def _extract_json_payload(raw_text: str) -> dict:
    txt = str(raw_text or "").strip()
    if not txt:
        return {}
    # Strip optional markdown code fences
    fence_m = re.search(r"\{.*\}", txt, re.DOTALL)
    candidate = fence_m.group(0) if fence_m else txt
    try:
        parsed = json.loads(candidate)
        return parsed if isinstance(parsed, dict) else {}
    except ValueError:
        return {}


def run_reviewer_scoring_sample(
    admin_user: dict,
    *,
    provider: Optional[AIProvider] = None,
    config: Optional[AIConfig] = None,
    sample_limit: int = 12,
) -> dict:
    """
    Score a sample of consenting users' scrubbed chats & feedback via the reviewer model
    and enqueue validated suggestions strictly as status='pending' in the admin approval queue.
    """
    if not admin_user or not bool(admin_user.get("is_admin")):
        raise PermissionError("Admin privileges required to run reviewer scoring.")

    cfg = config or AIConfig.from_env()
    prov = provider or build_provider_from_env(cfg)

    samples = db.get_consenting_chat_samples(limit=sample_limit)
    feedback_items = [
        f for f in db.list_feedback_reports(limit=20) if f.get("rating") in ("down", "wrong_sign")
    ]

    if not samples and not feedback_items:
        return {
            "consenting_samples_used": 0,
            "feedback_items_reviewed": 0,
            "average_score": None,
            "created_suggestions": [],
            "skipped_invalid": 0,
            "message": "No consenting chat samples or negative feedback reports available to score.",
        }

    sanitized_lines = []
    for s in samples:
        clean_c = scrub_personal_details(s.get("content", ""), max_len=360)
        if contains_personal_details(clean_c):
            continue
        sanitized_lines.append(
            f"[CHAT sample={s['sample_id']} role={s['role']} page={s.get('page', '')}] {clean_c}"
        )

    for fb in feedback_items[:10]:
        clean_src = scrub_personal_details(fb.get("source_text", ""), max_len=240)
        clean_cmt = scrub_personal_details(fb.get("comment", ""), max_len=240)
        sanitized_lines.append(
            f"[FEEDBACK type={fb['target_type']} rating={fb['rating']} lang={fb.get('sign_language', 'ASL')} key={fb.get('sign_key', '')}] text={clean_src} note={clean_cmt}"
        )

    model_name = cfg.reviewer_model or cfg.primary_model
    req = ProviderRequest(
        model=model_name,
        system_prompt=(
            "SCORE_IMPROVE_MODE "
            "You are SILENT VOICE's quality reviewer. Score the anonymized consenting user interactions "
            "(0.0 to 1.0) and output strictly JSON with keys quality_score (float) and suggestions (list of objects "
            "with suggestion_type 'help_doc'|'phrase_mapping', target_key, proposed_title, proposed_text, sign_language, "
            "keywords, pages, rationale). For phrase_mapping, proposed_text MUST be an existing catalog sign key."
        ),
        user_prompt="Review these anonymized, PII-scrubbed samples:\n" + "\n".join(sanitized_lines),
        context_blocks=sanitized_lines,
        timeout_seconds=cfg.timeout_seconds,
        max_tokens=450,
    )
    resp = prov.generate(req)
    parsed = _extract_json_payload(resp.text)
    if not parsed:
        raise AIError("Reviewer model returned invalid JSON.")

    try:
        quality_score = max(0.0, min(1.0, float(parsed.get("quality_score", 0.7))))
    except (TypeError, ValueError):
        quality_score = 0.7

    raw_suggestions = parsed.get("suggestions") or []
    if not isinstance(raw_suggestions, list):
        raw_suggestions = []

    created = []
    skipped = 0
    excerpt_preview = scrub_personal_details(" | ".join(sanitized_lines[:2]), max_len=240)
    sample_ref = samples[0]["sample_id"] if samples else "feedback-batch"

    for item in raw_suggestions[:8]:
        if not isinstance(item, dict):
            skipped += 1
            continue
        stype = str(item.get("suggestion_type") or "").strip().lower()
        target_key = scrub_personal_details(item.get("target_key") or "", max_len=100)
        proposed_text = scrub_personal_details(item.get("proposed_text") or "", max_len=700)
        sign_lang = str(item.get("sign_language") or "ASL").strip().upper()
        if sign_lang not in SIGN_LANGUAGES:
            sign_lang = "ASL"

        if not target_key or not proposed_text:
            skipped += 1
            continue

        if stype == "phrase_mapping":
            sign_entry = get_sign_by_key(proposed_text.upper())
            if not sign_entry or sign_entry.get("sign_language") != sign_lang:
                skipped += 1
                continue
            proposed_text = sign_entry["key"]
        elif stype != "help_doc":
            skipped += 1
            continue

        sug = db.create_improvement_suggestion(
            suggestion_type=stype,
            target_key=target_key,
            proposed_title=scrub_personal_details(item.get("proposed_title") or target_key, max_len=140),
            proposed_text=proposed_text,
            sign_language=sign_lang,
            keywords=item.get("keywords") if isinstance(item.get("keywords"), list) else [],
            pages=item.get("pages") if isinstance(item.get("pages"), list) else [],
            reviewer_model=resp.model,
            reviewer_score=quality_score,
            rationale=scrub_personal_details(item.get("rationale") or "Suggested by reviewer model", max_len=360),
            source_sample_id=sample_ref,
            sample_excerpt=excerpt_preview,
            created_by_user_id=admin_user["id"],
        )
        created.append(sug)

    return {
        "consenting_samples_used": len(samples),
        "feedback_items_reviewed": len(feedback_items),
        "average_score": round(quality_score, 3),
        "created_suggestions": created,
        "skipped_invalid": skipped,
        "usage_tokens": resp.usage_tokens,
        "reviewer_model": resp.model,
    }
