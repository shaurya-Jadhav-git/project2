"""Unified AI provider interface, fake test provider, and HTTP providers."""
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
import json
import re
import socket
from typing import Callable, Iterator, Optional, Union
import urllib.error
import urllib.request

from ai.config import AIConfig


class AIError(Exception):
    """Base error raised by AI providers and orchestration."""


class AITimeoutError(AIError):
    """Raised when an AI provider request exceeds its configured timeout."""


class AIProviderError(AIError):
    """Raised when an AI provider fails or returns an invalid response."""


@dataclass
class ProviderRequest:
    model: str
    system_prompt: str
    user_prompt: str
    context_blocks: list = field(default_factory=list)
    timeout_seconds: float = 10.0
    stream: bool = False
    max_tokens: int = 350


@dataclass
class ProviderResponse:
    text: str
    model: str
    usage_tokens: int
    prompt_tokens: int = 0
    completion_tokens: int = 0


class AIProvider(ABC):
    """Unified interface for all LLM backends (real HTTP providers and test doubles)."""

    @abstractmethod
    def generate(self, req: ProviderRequest) -> ProviderResponse:
        """Execute a single completion request within req.timeout_seconds."""

    @abstractmethod
    def stream(self, req: ProviderRequest) -> Iterator[Union[str, ProviderResponse]]:
        """Yield string text chunks followed by a final ProviderResponse."""


def _estimate_tokens(text: str) -> int:
    return max(1, (len(text or "") + 3) // 4)


class FakeAIProvider(AIProvider):
    """Deterministic fake provider for offline development and automated tests."""

    def __init__(
        self,
        *,
        fail_models: Optional[set] = None,
        timeout_models: Optional[set] = None,
        fail_once_models: Optional[set] = None,
        stream_fail_after_chunks: Optional[dict] = None,
        canned_responses: Optional[dict] = None,
        responder: Optional[Callable[[ProviderRequest], str]] = None,
        usage_override: Optional[dict] = None,
    ):
        self.fail_models = set(fail_models or ())
        self.timeout_models = set(timeout_models or ())
        self.fail_once_models = set(fail_once_models or ())
        self.stream_fail_after_chunks = dict(stream_fail_after_chunks or {})
        self.canned_responses = dict(canned_responses or {})
        self.responder = responder
        self.usage_override = dict(usage_override or {})
        self.calls: list[ProviderRequest] = []
        self._failed_once_seen: set[str] = set()

    def _maybe_fail(self, model: str) -> None:
        if model in self.timeout_models:
            raise AITimeoutError(f"Simulated timeout for model {model}")
        if model in self.fail_models:
            raise AIProviderError(f"Simulated provider failure for model {model}")
        if model in self.fail_once_models and model not in self._failed_once_seen:
            self._failed_once_seen.add(model)
            raise AIProviderError(f"Simulated transient failure for model {model}")

    def _build_default_answer(self, req: ProviderRequest) -> str:
        if "SCORE_IMPROVE_MODE" in req.system_prompt:
            combined = f"{req.user_prompt}\n" + "\n".join(req.context_blocks)
            low = combined.lower()
            suggestions = []
            if "lighting" in low or "dark" in low or "camera" in low or "blurred" in low:
                suggestions.append(
                    {
                        "suggestion_type": "help_doc",
                        "target_key": "help-camera-lighting-guide",
                        "proposed_title": "Camera Lighting & Framing Help",
                        "proposed_text": "Face steady front lighting, avoid strong backlighting, and center one hand cleanly inside the webcam stage.",
                        "keywords": ["lighting", "dark", "camera", "webcam", "framing", "blurred"],
                        "pages": ["translator", "learning"],
                        "rationale": "Consenting sample mentioned camera lighting or framing difficulties.",
                    }
                )
            if "need assistance" in low or "assist me" in low or "phrase" in low or "wrong_sign" in low:
                suggestions.append(
                    {
                        "suggestion_type": "phrase_mapping",
                        "target_key": "NEED ASSISTANCE",
                        "proposed_text": "HELP",
                        "sign_language": "ASL",
                        "rationale": "Maps everyday phrase 'NEED ASSISTANCE' cleanly to verified catalog key HELP.",
                    }
                )
            if not suggestions:
                suggestions.append(
                    {
                        "suggestion_type": "help_doc",
                        "target_key": "help-clarity-guide",
                        "proposed_title": "Clear Sign & Offline Help Guide",
                        "proposed_text": "Use Beginner Lessons in Learning Mode and Offline Quick Pictograms anytime without spending AI tokens.",
                        "keywords": ["clarity", "lessons", "pictograms", "offline", "free", "tokens"],
                        "pages": ["learning", "pictograms", "dashboard"],
                        "rationale": "Standard clarity suggestion from consenting chat review.",
                    }
                )
            return json.dumps({"quality_score": 0.78, "suggestions": suggestions})

        # Reviewer prompt handling
        if "REVIEW_MODE" in req.system_prompt:
            return "APPROVED"

        if "VIDEO_SCRIPT_MODE" in req.system_prompt:
            lang_m = re.search(r"TARGET_SIGN_LANGUAGE=(ASL|ISL)", req.system_prompt)
            t_lang = lang_m.group(1) if lang_m else "ASL"
            matching_keys = []
            for ln in req.context_blocks:
                if not ln.startswith("[SIGN "):
                    continue
                if f"sign_language={t_lang}" not in ln:
                    continue
                mk = re.search(r'key="([^"]+)"', ln)
                ml = re.search(r'label="([^"]+)"', ln)
                if mk:
                    matching_keys.append((mk.group(1), ml.group(1) if ml else mk.group(1)))
            if t_lang == "ISL":
                words = ["Namaste"]
                key_set = {k for k, _ in matching_keys}
                if "ISL_WATER" in key_set or "water" in (req.user_prompt or "").lower():
                    words.append("water")
                if "ISL_GOOD" in key_set:
                    words.append("good")
                words.append("thank you")
                return " ".join(words)

            # Construct short grounded ASL script matching user intent
            selected = []
            q_low = (req.user_prompt or "").lower()
            for k, _ in matching_keys:
                if k in ("WATER", "FOOD", "HELP", "EMERGENCY", "HOSPITAL", "EDUCATION", "GOOD MORNING", "EXCUSE ME", "HOW ARE YOU"):
                    selected.append(k.lower())
            if not selected:
                for tok_word in ("water", "food", "help", "hospital", "emergency", "sorry", "good", "yes", "no"):
                    if tok_word in q_low:
                        selected.append(tok_word)
            if not selected:
                selected = ["help"]
            lead = "Excuse me," if "excuse me" in selected else "Please"
            core = " ".join(w for w in selected if w != "excuse me")
            return f"Hello! {lead} {core}. Thank you."

        context_text = "\n".join(req.context_blocks)
        sign_lines = [ln for ln in req.context_blocks if ln.startswith("[SIGN ")]
        picto_lines = [ln for ln in req.context_blocks if ln.startswith("[PICTOGRAM ")]
        help_lines = [ln for ln in req.context_blocks if ln.startswith("[APP_HELP ")]
        lesson_lines = [ln for ln in req.context_blocks if ln.startswith("[LESSON ")]

        parts = []
        sign_query_m = re.search(
            r"\b(?:how\s+(?:do\s+i|to)\s+sign|sign\s+for|gesture\s+for)\s+['\"]?([A-Za-z0-9_-]{1,30})['\"]?",
            req.user_prompt or "",
            re.IGNORECASE,
        )
        if sign_lines:
            # Surface grounded instructions directly from retrieved sign_data.py entries
            for ln in sign_lines[:3]:
                m_lbl = re.search(r'label="([^"]+)"', ln) or re.search(r"label=([^\s\]]+)", ln)
                m_key = re.search(r'key="([^"]+)"', ln) or re.search(r"key=([^\s\]]+)", ln)
                m_lang = re.search(r"sign_language=([A-Z]+)", ln)
                m_ver = re.search(r"verification_status=([a-z]+)", ln)
                m_instr = ln.split("Instruction:", 1)[-1].strip()
                label = m_lbl.group(1) if m_lbl else (m_key.group(1) if m_key else "Sign")
                lang = m_lang.group(1) if m_lang else "ASL"
                status = m_ver.group(1) if m_ver else "unverified"
                if status == "verified":
                    parts.append(f"Verified {lang} sign '{label}': {m_instr}")
                else:
                    parts.append(f"Catalog {lang} sign '{label}' (status: unverified, awaiting human review): {m_instr}")
        elif sign_query_m:
            term = sign_query_m.group(1)
            clean_fs = re.sub(r"[^A-Za-z0-9]", "", term).upper()
            fs_hint = f" You can fingerspell it as: {' - '.join(clean_fs)}." if clean_fs else ""
            return (
                f"The sign '{term}' is not verified in SILENT VOICE's current sign_data.py vocabulary.{fs_hint} "
                "Sign lessons, pictograms, and emergency phrases remain free without AI."
            )
        elif picto_lines:
            for ln in picto_lines[:2]:
                parts.append(ln.split("]", 1)[-1].strip())
        elif lesson_lines:
            parts.append(lesson_lines[0].split("]", 1)[-1].strip())

        if help_lines and not sign_lines:
            parts.append(help_lines[0].split("]", 1)[-1].strip())

        if not parts:
            return (
                "This sign is not verified in SILENT VOICE's current sign_data.py vocabulary. "
                "Please use fingerspelling (A-Z, 0-9) in Live Translator or browse free Learning Mode and Pictograms."
            )
        if context_text and not sign_lines:
            parts.append("Sign lessons, pictograms, and emergency phrases remain free without AI tokens.")
        return " ".join(parts)

    def generate(self, req: ProviderRequest) -> ProviderResponse:
        self.calls.append(req)
        self._maybe_fail(req.model)

        if req.model in self.canned_responses:
            text = self.canned_responses[req.model]
        elif self.responder is not None:
            text = self.responder(req)
        else:
            text = self._build_default_answer(req)

        if "REVIEW_MODE" in req.system_prompt:
            total = self.usage_override.get(req.model, 2)
            return ProviderResponse(
                text=text,
                model=req.model,
                usage_tokens=total,
                prompt_tokens=1,
                completion_tokens=1,
            )

        prompt_toks = min(6, max(1, len(req.user_prompt) // 120))
        comp_toks = min(8, max(2, len(text) // 40))
        total = self.usage_override.get(req.model, max(2, min(12, prompt_toks + comp_toks)))
        return ProviderResponse(
            text=text,
            model=req.model,
            usage_tokens=total,
            prompt_tokens=prompt_toks,
            completion_tokens=comp_toks,
        )

    def stream(self, req: ProviderRequest) -> Iterator[Union[str, ProviderResponse]]:
        self.calls.append(req)
        self._maybe_fail(req.model)

        if req.model in self.canned_responses:
            text = self.canned_responses[req.model]
        elif self.responder is not None:
            text = self.responder(req)
        else:
            text = self._build_default_answer(req)

        words = text.split(" ")
        chunk_size = max(1, len(words) // 3)
        fail_after = self.stream_fail_after_chunks.get(req.model)
        emitted = 0
        for idx in range(0, len(words), chunk_size):
            piece = " ".join(words[idx : idx + chunk_size])
            if idx > 0:
                piece = " " + piece
            yield piece
            emitted += 1
            if fail_after is not None and emitted >= fail_after:
                raise AIProviderError(f"Simulated mid-stream failure for model {req.model}")

        prompt_toks = min(6, max(1, len(req.user_prompt) // 120))
        comp_toks = min(8, max(2, len(text) // 40))
        total = self.usage_override.get(req.model, max(2, min(12, prompt_toks + comp_toks)))
        yield ProviderResponse(
            text=text,
            model=req.model,
            usage_tokens=total,
            prompt_tokens=prompt_toks,
            completion_tokens=comp_toks,
        )


class OpenAICompatibleProvider(AIProvider):
    """OpenAI-compatible Chat Completions HTTP provider using stdlib urllib."""

    def __init__(self, config: AIConfig):
        self.config = config
        self.base_url = (config.base_url or "https://api.openai.com/v1").rstrip("/")

    def _build_payload(self, req: ProviderRequest, stream: bool) -> dict:
        context_block = "\n".join(req.context_blocks)
        messages = [
            {"role": "system", "content": req.system_prompt},
            {
                "role": "user",
                "content": f"<retrieved_knowledge>\n{context_block}\n</retrieved_knowledge>\n\n{req.user_prompt}",
            },
        ]
        payload = {
            "model": req.model,
            "messages": messages,
            "max_tokens": req.max_tokens,
            "temperature": 0.2,
            "stream": stream,
        }
        if stream:
            payload["stream_options"] = {"include_usage": True}
        return payload

    def _open_request(self, payload: dict, timeout_seconds: float):
        if not self.config.api_key:
            raise AIProviderError("SILENT_VOICE_AI_API_KEY is not configured.")
        body = json.dumps(payload).encode("utf-8")
        request = urllib.request.Request(
            f"{self.base_url}/chat/completions",
            data=body,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.config.api_key}",
            },
            method="POST",
        )
        try:
            return urllib.request.urlopen(request, timeout=timeout_seconds)
        except urllib.error.HTTPError as exc:
            raise AIProviderError(f"AI provider HTTP {exc.code}") from exc
        except (TimeoutError, socket.timeout) as exc:
            raise AITimeoutError("AI provider request timed out.") from exc
        except urllib.error.URLError as exc:
            if isinstance(exc.reason, (TimeoutError, socket.timeout)):
                raise AITimeoutError("AI provider request timed out.") from exc
            raise AIProviderError("AI provider network failure.") from exc

    def generate(self, req: ProviderRequest) -> ProviderResponse:
        with self._open_request(self._build_payload(req, stream=False), req.timeout_seconds) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
        try:
            data = json.loads(raw)
            text = data["choices"][0]["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise AIProviderError("Malformed AI provider response.") from exc
        usage = data.get("usage") or {}
        prompt_toks = int(usage.get("prompt_tokens") or 0)
        comp_toks = int(usage.get("completion_tokens") or 0)
        total_toks = int(usage.get("total_tokens") or (prompt_toks + comp_toks) or _estimate_tokens(text))
        return ProviderResponse(
            text=text.strip(),
            model=req.model,
            usage_tokens=max(1, total_toks),
            prompt_tokens=prompt_toks,
            completion_tokens=comp_toks,
        )

    def stream(self, req: ProviderRequest) -> Iterator[Union[str, ProviderResponse]]:
        chunks = []
        usage_tokens = 0
        with self._open_request(self._build_payload(req, stream=True), req.timeout_seconds) as resp:
            for raw_line in resp:
                line = raw_line.decode("utf-8", errors="replace").strip()
                if not line.startswith("data:"):
                    continue
                data_str = line[5:].strip()
                if data_str == "[DONE]":
                    break
                try:
                    event = json.loads(data_str)
                except ValueError:
                    continue
                if isinstance(event.get("usage"), dict):
                    usage_tokens = int(event["usage"].get("total_tokens") or usage_tokens)
                choices = event.get("choices") or []
                if choices:
                    delta = (choices[0].get("delta") or {}).get("content")
                    if delta:
                        chunks.append(delta)
                        yield delta
        full_text = "".join(chunks).strip()
        if usage_tokens <= 0:
            usage_tokens = max(1, _estimate_tokens(req.user_prompt) + _estimate_tokens(full_text))
        yield ProviderResponse(text=full_text, model=req.model, usage_tokens=usage_tokens)


class GeminiProvider(AIProvider):
    """Google Gemini REST provider using stdlib urllib (API key read from env config only)."""

    def __init__(self, config: AIConfig):
        self.config = config
        self.base_url = (config.base_url or "https://generativelanguage.googleapis.com/v1beta").rstrip("/")

    def generate(self, req: ProviderRequest) -> ProviderResponse:
        if not self.config.api_key:
            raise AIProviderError("SILENT_VOICE_AI_API_KEY is not configured.")
        context_block = "\n".join(req.context_blocks)
        payload = {
            "system_instruction": {"parts": [{"text": req.system_prompt}]},
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {
                            "text": f"<retrieved_knowledge>\n{context_block}\n</retrieved_knowledge>\n\n{req.user_prompt}"
                        }
                    ],
                }
            ],
            "generationConfig": {"maxOutputTokens": req.max_tokens, "temperature": 0.2},
        }
        url = f"{self.base_url}/models/{req.model}:generateContent"
        request = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json", "x-goog-api-key": self.config.api_key},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=req.timeout_seconds) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
        except urllib.error.HTTPError as exc:
            raise AIProviderError(f"Gemini HTTP {exc.code}") from exc
        except (TimeoutError, socket.timeout) as exc:
            raise AITimeoutError("Gemini request timed out.") from exc
        except urllib.error.URLError as exc:
            raise AIProviderError("Gemini network error.") from exc

        try:
            data = json.loads(raw)
            parts = data["candidates"][0]["content"]["parts"]
            text = "".join(p.get("text", "") for p in parts).strip()
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise AIProviderError("Malformed Gemini response.") from exc
        meta = data.get("usageMetadata") or {}
        prompt_toks = int(meta.get("promptTokenCount") or 0)
        comp_toks = int(meta.get("candidatesTokenCount") or 0)
        total_toks = int(meta.get("totalTokenCount") or (prompt_toks + comp_toks) or _estimate_tokens(text))
        return ProviderResponse(
            text=text,
            model=req.model,
            usage_tokens=max(1, total_toks),
            prompt_tokens=prompt_toks,
            completion_tokens=comp_toks,
        )

    def stream(self, req: ProviderRequest) -> Iterator[Union[str, ProviderResponse]]:
        # Graceful chunked streaming over generate response when SSE endpoint isn't used
        resp = self.generate(req)
        words = resp.text.split(" ")
        step = max(1, len(words) // 3)
        for idx in range(0, len(words), step):
            chunk = " ".join(words[idx : idx + step])
            yield (" " + chunk) if idx > 0 else chunk
        yield resp


def build_provider_from_env(config: Optional[AIConfig] = None) -> AIProvider:
    """Instantiate the configured AIProvider from environment config."""
    cfg = config or AIConfig.from_env()
    if cfg.provider_name == "openai":
        return OpenAICompatibleProvider(cfg)
    if cfg.provider_name == "gemini":
        return GeminiProvider(cfg)
    return FakeAIProvider()
