"""SILENT VOICE AI core package."""
from ai.config import AIConfig
from ai.evaluation import (
    evaluate_and_gate_model_or_prompt_change,
    load_eval_dataset,
    run_evaluation_suite,
)
from ai.improvement import run_reviewer_scoring_sample
from ai.privacy import contains_personal_details, scrub_personal_details
from ai.providers import (
    AIError,
    AIProvider,
    AIProviderError,
    AITimeoutError,
    FakeAIProvider,
    GeminiProvider,
    OpenAICompatibleProvider,
    ProviderRequest,
    ProviderResponse,
    build_provider_from_env,
)
from ai.retrieval import RetrievalResult, retrieve_context
from ai.safety import (
    ALLOWED_ACTION_TYPES,
    ALLOWED_PAGE_ROUTES,
    ReviewResult,
    SignReviewer,
    build_grounded_prompts,
    detect_prompt_injection,
    sanitize_actions,
    sanitize_user_text,
    suggest_safe_actions,
)
from ai.service import AIService
from ai.terms import check_provider_terms_for_training

__all__ = [
    "AIConfig",
    "AIError",
    "AIProvider",
    "AIProviderError",
    "AIService",
    "AITimeoutError",
    "ALLOWED_ACTION_TYPES",
    "ALLOWED_PAGE_ROUTES",
    "FakeAIProvider",
    "GeminiProvider",
    "OpenAICompatibleProvider",
    "ProviderRequest",
    "ProviderResponse",
    "RetrievalResult",
    "ReviewResult",
    "SignReviewer",
    "build_grounded_prompts",
    "build_provider_from_env",
    "check_provider_terms_for_training",
    "contains_personal_details",
    "detect_prompt_injection",
    "evaluate_and_gate_model_or_prompt_change",
    "load_eval_dataset",
    "retrieve_context",
    "run_evaluation_suite",
    "run_reviewer_scoring_sample",
    "sanitize_actions",
    "sanitize_user_text",
    "scrub_personal_details",
    "suggest_safe_actions",
]
