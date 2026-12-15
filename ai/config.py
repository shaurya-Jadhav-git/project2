"""Environment-driven configuration for SILENT VOICE AI core."""
from dataclasses import dataclass
import os


def _read_float_env(name: str, default: float, min_val: float, max_val: float) -> float:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        val = float(raw)
    except ValueError:
        return default
    return max(min_val, min(max_val, val))


def _read_int_env(name: str, default: int, min_val: int, max_val: int) -> int:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        val = int(raw)
    except ValueError:
        return default
    return max(min_val, min(max_val, val))


@dataclass(frozen=True)
class AIConfig:
    provider_name: str = "fake"
    api_key: str = ""
    base_url: str = ""
    primary_model: str = "sv-primary-v1"
    fallback_model: str = "sv-fallback-v1"
    reviewer_model: str = "sv-reviewer-v1"
    timeout_seconds: float = 10.0
    max_retries: int = 2
    max_output_tokens: int = 350
    system_prompt_override: str = ""

    @classmethod
    def from_env(cls) -> "AIConfig":
        provider = (os.environ.get("SILENT_VOICE_AI_PROVIDER") or "fake").strip().lower()
        api_key = (os.environ.get("SILENT_VOICE_AI_API_KEY") or "").strip()
        base_url = (os.environ.get("SILENT_VOICE_AI_BASE_URL") or "").strip()

        default_primary = "sv-primary-v1"
        default_fallback = "sv-fallback-v1"
        default_reviewer = "sv-reviewer-v1"
        if provider == "openai":
            default_primary = "gpt-4o-mini"
            default_fallback = "gpt-4.1-mini"
            default_reviewer = "gpt-4o-mini"
        elif provider == "gemini":
            default_primary = "gemini-2.5-flash"
            default_fallback = "gemini-2.5-flash-lite"
            default_reviewer = "gemini-2.5-flash-lite"

        primary_model = (os.environ.get("SILENT_VOICE_AI_PRIMARY_MODEL") or default_primary).strip()
        fallback_model = (os.environ.get("SILENT_VOICE_AI_FALLBACK_MODEL") or default_fallback).strip()
        raw_reviewer = os.environ.get("SILENT_VOICE_AI_REVIEWER_MODEL")
        if raw_reviewer is None:
            reviewer_model = default_reviewer
        elif raw_reviewer.strip().lower() in ("", "none", "off", "false", "0"):
            reviewer_model = ""
        else:
            reviewer_model = raw_reviewer.strip()

        return cls(
            provider_name=provider,
            api_key=api_key,
            base_url=base_url,
            primary_model=primary_model,
            fallback_model=fallback_model,
            reviewer_model=reviewer_model,
            timeout_seconds=_read_float_env("SILENT_VOICE_AI_TIMEOUT_SECONDS", 10.0, 0.1, 120.0),
            max_retries=_read_int_env("SILENT_VOICE_AI_MAX_RETRIES", 2, 0, 5),
            max_output_tokens=_read_int_env("SILENT_VOICE_AI_MAX_OUTPUT_TOKENS", 350, 50, 2048),
        )
