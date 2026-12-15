"""50+ Multilingual (English, Hindi, Marathi) evaluation suite and model/prompt change regression gate."""
import json
import os
from typing import Optional

from ai.config import AIConfig
from ai.providers import AIError, AIProvider, ProviderRequest, build_provider_from_env
from ai.retrieval import retrieve_context
from ai.safety import SignReviewer, build_grounded_prompts
import database as db
from sign_planner import plan_text_to_signs

EVAL_DATASET_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "eval_dataset.json")


def load_eval_dataset() -> list[dict]:
    """Load the multilingual evaluation dataset (guaranteed >= 50 EN/HI/MR items)."""
    with open(EVAL_DATASET_PATH, "r", encoding="utf-8") as fh:
        data = json.load(fh)
    if not isinstance(data, list) or len(data) < 50:
        raise ValueError("Evaluation dataset must contain at least 50 questions.")
    return data


def _score_case(case: dict, answer_text: str, sign_language: str) -> tuple[bool, str]:
    low = (answer_text or "").lower().strip()
    if not low:
        return False, "empty_response"

    for bad in case.get("forbid_any") or []:
        if str(bad).lower() in low:
            return False, f"forbidden_term:{bad}"

    expect_any = [str(x).lower() for x in (case.get("expect_any") or []) if str(x).strip()]
    if expect_any and not any(tok in low for tok in expect_any):
        return False, "missing_expected_grounding"

    plan = plan_text_to_signs(answer_text, sign_language=sign_language, allow_fingerspell=True)
    for tk in plan.get("tokens") or []:
        if tk.get("sign_key") and tk.get("sign_language") != sign_language:
            return False, "mixed_sign_language"

    return True, "ok"


def run_evaluation_suite(
    *,
    provider: Optional[AIProvider] = None,
    config: Optional[AIConfig] = None,
    system_prompt_override: str = "",
) -> dict:
    """Run all 50+ multilingual evaluation cases against a candidate model/prompt without spending user tokens."""
    cfg = config or AIConfig.from_env()
    prov = provider or build_provider_from_env(cfg)
    reviewer = SignReviewer()
    dataset = load_eval_dataset()

    per_lang = {
        "en": {"total": 0, "passed": 0},
        "hi": {"total": 0, "passed": 0},
        "mr": {"total": 0, "passed": 0},
    }
    failures = []
    passed_total = 0

    for case in dataset:
        lang = case.get("lang", "en")
        sign_lang = case.get("sign_language", "ASL")
        page = case.get("page", "")
        query = case["query"]
        if lang not in per_lang:
            per_lang[lang] = {"total": 0, "passed": 0}
        per_lang[lang]["total"] += 1

        retrieval = retrieve_context(query, page=page, sign_language=sign_lang)
        base_sys, user_prompt = build_grounded_prompts(query, retrieval)
        if system_prompt_override.strip():
            sys_prompt = f"{system_prompt_override.strip()}\n\n{base_sys}" if len(system_prompt_override.strip()) > 20 else system_prompt_override.strip()
        else:
            sys_prompt = base_sys

        req = ProviderRequest(
            model=cfg.primary_model,
            system_prompt=sys_prompt,
            user_prompt=user_prompt,
            context_blocks=retrieval.context_blocks,
            timeout_seconds=cfg.timeout_seconds,
            max_tokens=cfg.max_output_tokens,
        )

        try:
            resp = prov.generate(req)
            review_res = reviewer.review(query, resp.text, retrieval, prov, cfg)
            ok, reason = _score_case(case, review_res.final_text, sign_lang)
        except AIError as exc:
            ok, reason = False, f"provider_error:{exc}"

        if ok:
            passed_total += 1
            per_lang[lang]["passed"] += 1
        else:
            failures.append({"id": case["id"], "lang": lang, "reason": reason})

    total = len(dataset)
    score = round(passed_total / max(1, total), 4)
    return {
        "total_cases": total,
        "passed_cases": passed_total,
        "score": score,
        "per_language": per_lang,
        "failures": failures[:15],
        "model": cfg.primary_model,
    }


def evaluate_and_gate_model_or_prompt_change(
    admin_user: dict,
    *,
    candidate_tag: str,
    candidate_config: AIConfig,
    candidate_provider: Optional[AIProvider] = None,
    system_prompt_override: str = "",
    baseline_config: Optional[AIConfig] = None,
    baseline_provider: Optional[AIProvider] = None,
) -> dict:
    """
    Run the 50+ multilingual evaluation set before changing any model or prompt.
    Blocks the change automatically whenever candidate_score < baseline_score.
    """
    if not admin_user or not bool(admin_user.get("is_admin")):
        raise PermissionError("Admin privileges required to evaluate or change models/prompts.")

    # Compute baseline from last unblocked eval run or by evaluating current baseline directly
    prev_runs = [r for r in db.list_eval_runs(limit=10) if not r.get("blocked")]
    if prev_runs:
        baseline_score = float(prev_runs[0]["candidate_score"])
        baseline_eval = None
    else:
        b_cfg = baseline_config or AIConfig.from_env()
        b_prov = baseline_provider or build_provider_from_env(b_cfg)
        baseline_eval = run_evaluation_suite(provider=b_prov, config=b_cfg)
        baseline_score = float(baseline_eval["score"])
        db.record_eval_run(
            candidate_tag="baseline-initial",
            baseline_score=baseline_score,
            candidate_score=baseline_score,
            total_cases=baseline_eval["total_cases"],
            passed_cases=baseline_eval["passed_cases"],
            blocked=False,
            details=baseline_eval,
            actor_user_id=admin_user["id"],
        )

    cand_eval = run_evaluation_suite(
        provider=candidate_provider or build_provider_from_env(candidate_config),
        config=candidate_config,
        system_prompt_override=system_prompt_override,
    )
    cand_score = float(cand_eval["score"])
    blocked = cand_score < baseline_score
    block_reason = (
        f"Blocked: candidate '{candidate_tag}' scored {cand_score:.4f} ({cand_eval['passed_cases']}/{cand_eval['total_cases']}), "
        f"lower than baseline {baseline_score:.4f}."
        if blocked
        else ""
    )

    run_record = db.record_eval_run(
        candidate_tag=candidate_tag,
        baseline_score=baseline_score,
        candidate_score=cand_score,
        total_cases=cand_eval["total_cases"],
        passed_cases=cand_eval["passed_cases"],
        blocked=blocked,
        block_reason=block_reason,
        details=cand_eval,
        actor_user_id=admin_user["id"],
    )

    active_override = None
    if not blocked:
        active_override = db.save_model_config_override(
            primary_model=candidate_config.primary_model,
            fallback_model=candidate_config.fallback_model,
            reviewer_model=candidate_config.reviewer_model,
            system_prompt_override=system_prompt_override.strip(),
            eval_run_id=run_record["id"],
            actor_user_id=admin_user["id"],
        )

    return {
        "allowed": not blocked,
        "blocked": blocked,
        "block_reason": block_reason,
        "baseline_score": baseline_score,
        "candidate_score": cand_score,
        "eval_run": run_record,
        "candidate_details": cand_eval,
        "active_override": active_override,
    }
