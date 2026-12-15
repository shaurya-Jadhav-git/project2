"""PII & credential scrubbing helpers shared across feedback, consent sampling, and improvement scoring."""
import re

_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_KV_SECRET_RE = re.compile(
    r"\b(?:password|passwd|pwd|passphrase|secret|api[_\s-]?key|token|bearer)\b\s*(?:is|:|=)\s*\S+",
    re.IGNORECASE,
)
_OPENAI_KEY_RE = re.compile(r"\bsk-[A-Za-z0-9_-]{8,}\b")
_GOOGLE_KEY_RE = re.compile(r"\bAIza[A-Za-z0-9_-]{12,}\b")
_JWT_RE = re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}\b")
_PHONE_RE = re.compile(r"(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b")
_LONG_DIGIT_RE = re.compile(r"\b\d{6,}\b")
_NAME_INTRO_RE = re.compile(
    r"\b(?i:my\s+name\s+is|i\s+am|call\s+me)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b"
)


def scrub_personal_details(text: str, *, max_len: int = 1000) -> str:
    """Remove emails, passwords, tokens, phone numbers, IDs, and self-stated names from text."""
    cleaned = str(text or "")
    cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", cleaned)
    cleaned = _KV_SECRET_RE.sub("[REDACTED_SECRET]", cleaned)
    cleaned = _OPENAI_KEY_RE.sub("[REDACTED_SECRET]", cleaned)
    cleaned = _GOOGLE_KEY_RE.sub("[REDACTED_SECRET]", cleaned)
    cleaned = _JWT_RE.sub("[REDACTED_SECRET]", cleaned)
    cleaned = _PHONE_RE.sub("[REDACTED_PHONE]", cleaned)
    cleaned = _LONG_DIGIT_RE.sub("[REDACTED_ID]", cleaned)
    cleaned = _NAME_INTRO_RE.sub(lambda m: m.group(0).replace(m.group(1), "[REDACTED_NAME]"), cleaned)
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", " ", cleaned).strip()[:max_len]


def contains_personal_details(text: str) -> bool:
    """Return True if raw email addresses, API keys, passwords, or phone patterns appear in text."""
    s = str(text or "")
    return any(
        pat.search(s)
        for pat in (_EMAIL_RE, _KV_SECRET_RE, _OPENAI_KEY_RE, _GOOGLE_KEY_RE, _JWT_RE, _PHONE_RE)
    )
