"""Provider terms compliance checker before using AI outputs to train/distill another model."""

PROVIDER_TERMS_REGISTRY = {
    "openai": {
        "provider": "openai",
        "terms_url": "https://openai.com/policies/row-terms-of-use/",
        "allows_competing_training_by_default": False,
        "summary": (
            "OpenAI Terms of Use prohibit using outputs from OpenAI services to develop models that compete "
            "with OpenAI unless written permission/enterprise exemption is explicitly granted."
        ),
    },
    "gemini": {
        "provider": "gemini",
        "terms_url": "https://ai.google.dev/gemini-api/terms",
        "allows_competing_training_by_default": False,
        "summary": (
            "Google Gemini API Additional Terms of Service forbid using Gemini API outputs to develop machine "
            "learning models or related technology without Google's explicit permission."
        ),
    },
    "custom": {
        "provider": "custom",
        "terms_url": "",
        "allows_competing_training_by_default": False,
        "summary": (
            "Custom OpenAI-compatible or local weights endpoints require verified license/terms documentation "
            "(e.g. Apache-2.0/MIT model card URL + admin sign-off) confirming output redistribution/training rights."
        ),
    },
    "fake": {
        "provider": "fake",
        "terms_url": "local://fake-test-provider",
        "allows_competing_training_by_default": True,
        "summary": "Local synthetic FakeAIProvider for automated tests only (contains no third-party model outputs).",
    },
}


def check_provider_terms_for_training(
    provider_name: str,
    *,
    written_permission_ref: str = "",
    terms_reviewed: bool = False,
    training_purpose: str = "distill_model",
    license_url: str = "",
) -> dict:
    """
    Verify provider Terms of Service before exporting/using AI outputs to train another model.
    Defaults strictly to BLOCKED for commercial APIs (openai, gemini) and unverified custom models.
    """
    clean_prov = str(provider_name or "fake").strip().lower()
    policy = PROVIDER_TERMS_REGISTRY.get(
        clean_prov,
        {
            "provider": clean_prov,
            "terms_url": str(license_url or "").strip(),
            "allows_competing_training_by_default": False,
            "summary": "Unknown external AI provider; output training is blocked until terms are reviewed and permitted.",
        },
    )

    perm_ref = str(written_permission_ref or "").strip()
    lic_url = str(license_url or policy.get("terms_url") or "").strip()

    if clean_prov == "fake":
        return {
            "allowed": True,
            "provider": clean_prov,
            "terms_url": policy["terms_url"],
            "policy_summary": policy["summary"],
            "blocking_reason": "",
            "training_purpose": str(training_purpose or ""),
        }

    if not terms_reviewed:
        return {
            "allowed": False,
            "provider": clean_prov,
            "terms_url": lic_url,
            "policy_summary": policy["summary"],
            "blocking_reason": (
                f"Blocked: Provider '{clean_prov}' terms must be reviewed and confirmed before using outputs to train another model."
            ),
            "training_purpose": str(training_purpose or ""),
        }

    if clean_prov in ("openai", "gemini") and len(perm_ref) < 8:
        return {
            "allowed": False,
            "provider": clean_prov,
            "terms_url": lic_url,
            "policy_summary": policy["summary"],
            "blocking_reason": (
                f"Blocked by {clean_prov.upper()} API Terms: using {clean_prov} outputs to train another model is prohibited "
                "without an explicit written enterprise waiver reference."
            ),
            "training_purpose": str(training_purpose or ""),
        }

    if clean_prov not in PROVIDER_TERMS_REGISTRY or clean_prov == "custom":
        if not (lic_url.startswith("https://") or lic_url.startswith("http://")) or len(perm_ref) < 6:
            return {
                "allowed": False,
                "provider": clean_prov,
                "terms_url": lic_url,
                "policy_summary": policy["summary"],
                "blocking_reason": (
                    "Blocked: External/custom model requires a verified HTTP(S) license/terms URL and explicit permission reference."
                ),
                "training_purpose": str(training_purpose or ""),
            }

    return {
        "allowed": True,
        "provider": clean_prov,
        "terms_url": lic_url,
        "policy_summary": policy["summary"],
        "blocking_reason": "",
        "training_purpose": str(training_purpose or ""),
    }
