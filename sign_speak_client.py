"""
Official Sign-Speak REST API v1 Client for SILENT VOICE.
Docs / OpenAPI v1 contract: https://api.sign-speak.com/v1/openapi.json
- Reads SIGN_SPEAK_API_KEY exclusively server-side from environment variables.
- Supports ASL text-to-sign avatar generation (POST /sign/generations + polling),
  ASL sign video-to-text recognition (POST /sign/translations + polling, and /files),
  model/language/usage discovery (/models, /languages, /usage), and repeated-phrase caching.
- Strictly separates ASL from ISL: never labels Sign-Speak ASL output as ISL.
"""
from collections import OrderedDict
from dataclasses import dataclass
import base64
import hashlib
import json
import os
import socket
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

import database as db

TERMINAL_JOB_STATUSES = {"completed", "failed", "canceled"}
ACTIVE_JOB_STATUSES = {"queued", "in_progress"}
SUPPORTED_UPLOAD_MIME_TYPES = {
    "video/webm",
    "video/mp4",
    "video/quicktime",
    "video/x-matroska",
}


class SignSpeakError(Exception):
    """Structured Sign-Speak API error carrying HTTP status, machine code, and fallback hint."""

    def __init__(self, message: str, *, code: str = "sign_speak_error", http_status: int = 502, retry_after: int = None):
        super().__init__(message)
        self.message = message
        self.code = code
        self.http_status = http_status
        self.retry_after = retry_after


class SignSpeakConfigError(SignSpeakError):
    def __init__(self, message: str = "Sign-Speak API key is not configured."):
        super().__init__(message, code="sign_speak_not_configured", http_status=503)


class SignSpeakTimeoutError(SignSpeakError):
    def __init__(self, message: str = "Sign-Speak API request timed out."):
        super().__init__(message, code="sign_speak_timeout", http_status=504)


def _float_env(name: str, default: float, min_val: float = 0.2, max_val: float = 120.0) -> float:
    try:
        val = float(os.environ.get(name, "").strip() or default)
    except ValueError:
        return default
    return max(min_val, min(max_val, val))


@dataclass
class SignSpeakConfig:
    api_key: str = ""
    base_url: str = "https://api.sign-speak.com/v1"
    generation_model: str = "slg.3.md"
    translation_model: str = "iris.5.glance"
    avatar: str = ""
    size: str = "720p"
    timeout_seconds: float = 15.0
    poll_wait_seconds: float = 6.0
    poll_interval_seconds: float = 1.0

    @classmethod
    def from_env(cls) -> "SignSpeakConfig":
        return cls(
            api_key=os.environ.get("SIGN_SPEAK_API_KEY", "").strip(),
            base_url=(os.environ.get("SIGN_SPEAK_BASE_URL", "https://api.sign-speak.com/v1").strip() or "https://api.sign-speak.com/v1").rstrip("/"),
            generation_model=os.environ.get("SIGN_SPEAK_GENERATION_MODEL", "slg.3.md").strip() or "slg.3.md",
            translation_model=os.environ.get("SIGN_SPEAK_TRANSLATION_MODEL", "iris.5.glance").strip() or "iris.5.glance",
            avatar=os.environ.get("SIGN_SPEAK_AVATAR", "").strip(),
            size=os.environ.get("SIGN_SPEAK_SIZE", "720p").strip() or "720p",
            timeout_seconds=_float_env("SIGN_SPEAK_TIMEOUT_SECONDS", 15.0, 1.0, 60.0),
            poll_wait_seconds=_float_env("SIGN_SPEAK_POLL_WAIT_SECONDS", 6.0, 0.0, 45.0),
            poll_interval_seconds=_float_env("SIGN_SPEAK_POLL_INTERVAL_SECONDS", 1.0, 0.05, 10.0),
        )


def normalize_phrase_text(text: str) -> str:
    return " ".join(str(text or "").strip().split())


def build_generation_cache_key(text: str, sign_language: str, model: str, avatar: str, size: str) -> str:
    norm = normalize_phrase_text(text).lower()
    raw = f"{sign_language.upper()}|{model}|{avatar}|{size}|{norm}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:32]


def _default_http_transport(
    method: str,
    url: str,
    *,
    headers: dict = None,
    body: bytes = None,
    timeout: float = 15.0,
) -> tuple[int, dict, bytes]:
    req = urllib.request.Request(url, data=body, method=method.upper(), headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status = getattr(resp, "status", 200)
            resp_headers = {k.lower(): v for k, v in resp.headers.items()}
            return status, resp_headers, resp.read()
    except urllib.error.HTTPError as exc:
        resp_headers = {k.lower(): v for k, v in exc.headers.items()} if exc.headers else {}
        payload = exc.read() if hasattr(exc, "read") else b""
        return exc.code, resp_headers, payload
    except (urllib.error.URLError, TimeoutError, socket.timeout, OSError) as exc:
        if isinstance(exc, (TimeoutError, socket.timeout)) or "timed out" in str(exc).lower():
            raise SignSpeakTimeoutError("Sign-Speak request timed out.") from exc
        raise SignSpeakError(
            "Unable to reach Sign-Speak API. Falling back to local mode.",
            code="sign_speak_network_error",
            http_status=503,
        ) from exc


class SignSpeakClient:
    """Server-side client for Sign-Speak v1 REST API."""

    _VIDEO_CACHE_MAX_ITEMS = 24
    _VIDEO_CACHE_MAX_BYTES = 8 * 1024 * 1024

    def __init__(self, config: SignSpeakConfig = None, transport=None):
        self.config = config or SignSpeakConfig.from_env()
        self.transport = transport or _default_http_transport
        self._lock = threading.Lock()
        self._cap_cache = None
        self._cap_cache_ts = 0.0
        self._video_bytes_cache = OrderedDict()

    def is_configured(self) -> bool:
        return bool(self.config.api_key)

    def _auth_headers(self, extra: dict = None) -> dict:
        if not self.config.api_key:
            raise SignSpeakConfigError()
        headers = {
            "Authorization": f"Bearer {self.config.api_key}",
            "Accept": "application/json",
        }
        if extra:
            headers.update(extra)
        return headers

    def _parse_error(self, status: int, headers: dict, raw_body: bytes) -> SignSpeakError:
        err_obj = {}
        try:
            parsed = json.loads(raw_body.decode("utf-8", errors="replace"))
            if isinstance(parsed, dict):
                err_obj = parsed.get("error") if isinstance(parsed.get("error"), dict) else parsed
        except ValueError:
            err_obj = {}

        api_code = str(err_obj.get("code") or "").strip().lower()
        api_msg = str(err_obj.get("message") or "").strip()
        retry_after = None
        if "retry-after" in headers:
            try:
                retry_after = int(float(headers["retry-after"]))
            except ValueError:
                retry_after = None

        if status == 401 or api_code in ("missing_api_key", "invalid_api_key"):
            return SignSpeakError(
                api_msg or "Sign-Speak API key is invalid or unauthorized.",
                code=api_code or "sign_speak_auth_error",
                http_status=502,
            )
        if status == 402 or api_code in ("insufficient_credits", "account_suspended"):
            return SignSpeakError(
                api_msg or "Sign-Speak account credits exhausted or plan inactive.",
                code=api_code or "insufficient_credits",
                http_status=402,
            )
        if status == 403 or api_code == "wrong_key_type":
            return SignSpeakError(
                api_msg or "Your Sign-Speak API key or plan does not permit this operation.",
                code=api_code or "sign_speak_plan_restricted",
                http_status=403,
            )
        if status == 409:
            return SignSpeakError(
                api_msg or "Sign-Speak resource is not ready yet.",
                code=api_code or "file_not_ready",
                http_status=409,
            )
        if status == 413:
            return SignSpeakError(
                api_msg or "Video clip is too large for Sign-Speak inline processing.",
                code=api_code or "payload_too_large",
                http_status=413,
            )
        if status == 429 or api_code in ("rate_limited", "quota_exceeded"):
            return SignSpeakError(
                api_msg or "Sign-Speak rate limit or rolling quota exceeded.",
                code=api_code or "rate_limited",
                http_status=429,
                retry_after=retry_after,
            )
        if status >= 500:
            return SignSpeakError(
                api_msg or "Sign-Speak service is temporarily unavailable.",
                code=api_code or "sign_speak_upstream_error",
                http_status=502,
            )
        return SignSpeakError(
            api_msg or f"Sign-Speak request failed with HTTP {status}.",
            code=api_code or "sign_speak_bad_request",
            http_status=400 if 400 <= status < 500 else 502,
        )

    def _call_api(self, method: str, path: str, *, json_body: dict = None, extra_headers: dict = None, raw_body: bytes = None) -> tuple[int, dict, dict]:
        url = f"{self.config.base_url}{path}" if path.startswith("/") else path
        headers = self._auth_headers(extra_headers)
        body_bytes = raw_body
        if json_body is not None:
            headers.setdefault("Content-Type", "application/json")
            body_bytes = json.dumps(json_body).encode("utf-8")

        status, resp_headers, resp_bytes = self.transport(
            method,
            url,
            headers=headers,
            body=body_bytes,
            timeout=self.config.timeout_seconds,
        )
        if status >= 400:
            raise self._parse_error(status, resp_headers, resp_bytes)

        try:
            data = json.loads(resp_bytes.decode("utf-8")) if resp_bytes else {}
        except ValueError as exc:
            raise SignSpeakError("Invalid JSON response from Sign-Speak.", code="invalid_upstream_json", http_status=502) from exc
        return status, resp_headers, data

    def get_capabilities(self, *, force_refresh: bool = False) -> dict:
        if not self.is_configured():
            return {
                "configured": False,
                "text_to_sign": False,
                "video_to_text": False,
                "asl_supported": False,
                "isl_supported": False,
                "generation_model": self.config.generation_model,
                "translation_model": self.config.translation_model,
                "quota": None,
                "message": "SIGN_SPEAK_API_KEY is not configured; using Silent Voice local 3D avatar and browser MediaPipe.",
            }

        now = time.monotonic()
        with self._lock:
            if not force_refresh and self._cap_cache is not None and (now - self._cap_cache_ts) < 300.0:
                return dict(self._cap_cache)

        slg_models = []
        slr_models = []
        sign_langs = []
        quota_info = None
        plan_note = ""
        video_to_text_allowed = True

        try:
            _, _, models_res = self._call_api("GET", "/models")
            for m in models_res.get("data") or []:
                status = str(m.get("status") or "").lower()
                if status not in ("active", "preview"):
                    continue
                mod = str(m.get("modality") or "").lower()
                if mod == "slg":
                    slg_models.append(m)
                elif mod == "slr":
                    slr_models.append(m)
        except SignSpeakError as exc:
            if exc.http_status in (402, 403, 502):
                plan_note = exc.message
                if exc.code in ("insufficient_credits", "account_suspended", "sign_speak_auth_error"):
                    video_to_text_allowed = False

        try:
            _, _, lang_res = self._call_api("GET", "/languages")
            for lang in lang_res.get("data") or []:
                if str(lang.get("kind") or "").lower() == "sign" and str(lang.get("status") or "").lower() in ("active", "preview"):
                    sign_langs.append(str(lang.get("code") or "").lower())
        except SignSpeakError:
            pass

        try:
            _, _, usage_res = self._call_api("GET", "/usage")
            q_in = ((usage_res.get("quota") or {}).get("input_seconds")) or None
            if isinstance(q_in, dict):
                limit_sec = q_in.get("limit_seconds")
                used_sec = float(q_in.get("used_seconds") or 0.0)
                quota_info = {
                    "limit_seconds": limit_sec,
                    "used_seconds": used_sec,
                    "remaining_seconds": max(0.0, float(limit_sec) - used_sec) if limit_sec is not None else None,
                }
                if limit_sec is not None and used_sec >= float(limit_sec):
                    plan_note = "Sign-Speak 30-day input-seconds quota is currently exhausted."
        except SignSpeakError as exc:
            # Publishable keys (s8k_pk_) are restricted from /usage by Sign-Speak design; do not fail capabilities
            if exc.code in ("insufficient_credits", "account_suspended"):
                plan_note = exc.message
                video_to_text_allowed = False

        active_slg_ids = [m["id"] for m in slg_models if m.get("id")]
        active_slr_ids = [m["id"] for m in slr_models if m.get("id")]

        gen_model = (
            self.config.generation_model
            if not active_slg_ids or self.config.generation_model in active_slg_ids
            else active_slg_ids[0]
        )
        trans_model = (
            self.config.translation_model
            if not active_slr_ids or self.config.translation_model in active_slr_ids
            else active_slr_ids[0]
        )
        if slr_models == [] and slg_models != []:
            # /models succeeded and listed no SLR models for this account/key
            video_to_text_allowed = False

        asl_supported = ("ase" in sign_langs) if sign_langs else True
        isl_supported = "isl" in sign_langs

        caps = {
            "configured": True,
            "text_to_sign": bool(asl_supported) and (not plan_note or "quota" not in plan_note.lower()),
            "video_to_text": bool(video_to_text_allowed),
            "asl_supported": asl_supported,
            "isl_supported": isl_supported,
            "generation_model": gen_model,
            "translation_model": trans_model,
            "available_generation_models": active_slg_ids,
            "available_translation_models": active_slr_ids,
            "quota": quota_info,
            "message": plan_note or "Sign-Speak ASL API is connected. ISL remains on Silent Voice's local 3D avatar.",
        }
        with self._lock:
            self._cap_cache = dict(caps)
            self._cap_cache_ts = now
        return caps

    def _validate_sign_language(self, sign_language: str) -> str:
        lang = str(sign_language or "ASL").strip().upper()
        if lang not in ("ASL", "ISL"):
            raise SignSpeakError("sign_language must be ASL or ISL.", code="invalid_sign_language", http_status=400)
        if lang == "ISL":
            caps = self.get_capabilities()
            if not caps.get("isl_supported"):
                raise SignSpeakError(
                    "Sign-Speak supports ASL only. Keeping ISL separate on Silent Voice's local ISL 3D avatar.",
                    code="isl_not_supported_by_sign_speak",
                    http_status=400,
                )
        return lang

    def _poll_job_until_window(self, path: str, initial_job: dict) -> dict:
        job = dict(initial_job or {})
        deadline = time.monotonic() + self.config.poll_wait_seconds
        while str(job.get("status") or "").lower() in ACTIVE_JOB_STATUSES:
            if time.monotonic() >= deadline:
                break
            time.sleep(min(self.config.poll_interval_seconds, max(0.05, deadline - time.monotonic())))
            _, _, job = self._call_api("GET", path)
        return job

    def _format_generation_result(self, job: dict, *, cache_key: str, cached: bool, sign_language: str) -> dict:
        status = str(job.get("status") or "queued").lower()
        if status == "failed":
            err = job.get("error") or {}
            raise SignSpeakError(
                err.get("message") or "Sign-Speak generation job failed.",
                code=err.get("code") or "generation_failed",
                http_status=502,
            )
        if status == "canceled":
            raise SignSpeakError("Sign-Speak generation job was canceled.", code="generation_canceled", http_status=502)

        output = job.get("output") or {}
        if status == "completed" and output.get("url"):
            db.upsert_sign_speak_cache(
                cache_key=cache_key,
                normalized_text=normalize_phrase_text(job.get("_normalized_text") or ""),
                sign_language=sign_language,
                model=str(job.get("model") or self.config.generation_model),
                avatar=str(job.get("avatar") or self.config.avatar or ""),
                job_id=str(job.get("id") or ""),
                file_id=str(output.get("file_id") or ""),
                video_url=str(output.get("url") or ""),
                expires_at=int(output.get("expires_at") or 0),
                mime_type=str(output.get("mime_type") or "video/mp4"),
                duration_sec=float(output.get("duration_sec") or 0.0),
                segments=job.get("segments") or [],
            )
            return {
                "status": "completed",
                "cached": cached,
                "cache_key": cache_key,
                "job_id": job.get("id"),
                "sign_language": sign_language,
                "model": job.get("model"),
                "avatar": job.get("avatar"),
                "video_url": f"/api/sign-speak/video/{cache_key}",
                "duration_sec": output.get("duration_sec"),
                "segments": job.get("segments") or [],
                "usage": job.get("usage"),
            }

        return {
            "status": status,
            "cached": False,
            "cache_key": cache_key,
            "job_id": job.get("id"),
            "sign_language": sign_language,
            "model": job.get("model"),
            "poll_url": f"/api/sign-speak/generations/{job.get('id')}",
        }

    def generate_sign_avatar(
        self,
        text: str,
        *,
        sign_language: str = "ASL",
        avatar: str = "",
        background: str = "original",
    ) -> dict:
        if not self.is_configured():
            raise SignSpeakConfigError()

        lang = self._validate_sign_language(sign_language)
        clean_text = normalize_phrase_text(text)
        if not clean_text or len(clean_text) > 10000:
            raise SignSpeakError("Text must be between 1 and 10000 characters.", code="invalid_text", http_status=400)

        caps = self.get_capabilities()
        model = caps.get("generation_model") or self.config.generation_model
        chosen_avatar = (avatar or self.config.avatar or "").strip()
        cache_key = build_generation_cache_key(clean_text, lang, model, chosen_avatar, self.config.size)

        # 1. Serve cached phrase when available (refreshing presigned URL if expired)
        cached_row = db.get_sign_speak_cache_by_key(cache_key)
        if cached_row and cached_row.get("job_id"):
            now_epoch = int(time.time())
            if cached_row.get("video_url") and int(cached_row.get("expires_at") or 0) > now_epoch + 20:
                db.increment_sign_speak_cache_hit(cache_key)
                return {
                    "status": "completed",
                    "cached": True,
                    "cache_key": cache_key,
                    "job_id": cached_row["job_id"],
                    "sign_language": cached_row["sign_language"],
                    "model": cached_row["model"],
                    "avatar": cached_row["avatar"],
                    "video_url": f"/api/sign-speak/video/{cache_key}",
                    "duration_sec": cached_row.get("duration_sec"),
                    "segments": cached_row.get("segments") or [],
                }
            try:
                _, _, refreshed = self._call_api("GET", f"/sign/generations/{cached_row['job_id']}")
                if str(refreshed.get("status") or "").lower() == "completed" and (refreshed.get("output") or {}).get("url"):
                    refreshed["_normalized_text"] = clean_text
                    db.increment_sign_speak_cache_hit(cache_key)
                    return self._format_generation_result(refreshed, cache_key=cache_key, cached=True, sign_language=lang)
            except SignSpeakError:
                pass

        # 2. Submit new SignGenerationRequest per OpenAPI v1 schema
        payload = {
            "model": model,
            "input": {"text": clean_text},
            "size": self.config.size,
        }
        if chosen_avatar:
            payload["avatar"] = chosen_avatar
        if background in ("solid", "transparent") and chosen_avatar.startswith("v2-subject-"):
            payload["background"] = background

        _, resp_headers, created_job = self._call_api(
            "POST",
            "/sign/generations",
            json_body=payload,
            extra_headers={"Idempotency-Key": str(uuid.uuid4())},
        )
        job_id = created_job.get("id")
        if not job_id:
            raise SignSpeakError("Sign-Speak did not return a generation job id.", code="missing_job_id", http_status=502)

        job_path = f"/sign/generations/{job_id}"
        polled = self._poll_job_until_window(job_path, created_job)
        polled["_normalized_text"] = clean_text
        # Store initial stub in cache so poll_generation & video lookup know the cache_key & text
        if str(polled.get("status") or "").lower() in ACTIVE_JOB_STATUSES:
            db.upsert_sign_speak_cache(
                cache_key=cache_key,
                normalized_text=clean_text,
                sign_language=lang,
                model=str(polled.get("model") or model),
                avatar=chosen_avatar,
                job_id=job_id,
            )
        return self._format_generation_result(polled, cache_key=cache_key, cached=False, sign_language=lang)

    def poll_generation(self, job_id: str) -> dict:
        if not self.is_configured():
            raise SignSpeakConfigError()
        clean_id = str(job_id or "").strip()
        if not clean_id or len(clean_id) > 128 or "/" in clean_id:
            raise SignSpeakError("Invalid generation job_id.", code="invalid_job_id", http_status=400)

        _, _, job = self._call_api("GET", f"/sign/generations/{clean_id}")
        existing = db.get_sign_speak_cache_by_job(clean_id)
        lang = (existing or {}).get("sign_language") or "ASL"
        norm_text = (existing or {}).get("normalized_text") or ""
        model = str(job.get("model") or (existing or {}).get("model") or self.config.generation_model)
        avatar = str(job.get("avatar") or (existing or {}).get("avatar") or self.config.avatar or "")
        cache_key = (existing or {}).get("cache_key") or build_generation_cache_key(norm_text or clean_id, lang, model, avatar, self.config.size)
        job["_normalized_text"] = norm_text
        return self._format_generation_result(job, cache_key=cache_key, cached=False, sign_language=lang)

    def fetch_generation_video(self, identifier: str) -> tuple[bytes, str]:
        if not self.is_configured():
            raise SignSpeakConfigError()
        clean = str(identifier or "").strip()
        row = db.get_sign_speak_cache_by_key(clean) or db.get_sign_speak_cache_by_job(clean)
        if not row:
            raise SignSpeakError("Cached Sign-Speak video not found.", code="video_not_found", http_status=404)

        file_id = row.get("file_id") or ""
        if file_id and file_id in self._video_bytes_cache:
            with self._lock:
                if file_id in self._video_bytes_cache:
                    self._video_bytes_cache.move_to_end(file_id)
                    return self._video_bytes_cache[file_id]

        video_url = row.get("video_url") or ""
        expires_at = int(row.get("expires_at") or 0)
        now_epoch = int(time.time())
        if not video_url or (expires_at and expires_at <= now_epoch + 15):
            _, _, refreshed = self._call_api("GET", f"/sign/generations/{row['job_id']}")
            output = refreshed.get("output") or {}
            video_url = output.get("url") or ""
            if not video_url:
                raise SignSpeakError("Sign-Speak video URL is not ready yet.", code="video_not_ready", http_status=404)
            file_id = output.get("file_id") or file_id
            db.upsert_sign_speak_cache(
                cache_key=row["cache_key"],
                normalized_text=row["normalized_text"],
                sign_language=row["sign_language"],
                model=row["model"],
                avatar=row["avatar"],
                job_id=row["job_id"],
                file_id=file_id,
                video_url=video_url,
                expires_at=int(output.get("expires_at") or 0),
                mime_type=output.get("mime_type") or row.get("mime_type") or "video/mp4",
                duration_sec=float(output.get("duration_sec") or row.get("duration_sec") or 0.0),
                segments=refreshed.get("segments") or row.get("segments") or [],
            )

        status, resp_headers, raw = self.transport(
            "GET",
            video_url,
            headers={"Accept": "video/mp4,*/*"},
            body=None,
            timeout=self.config.timeout_seconds,
        )
        if status >= 400 or not raw:
            raise SignSpeakError("Could not download Sign-Speak avatar video.", code="video_download_failed", http_status=502)

        mime_type = resp_headers.get("content-type") or row.get("mime_type") or "video/mp4"
        if file_id and len(raw) <= self._VIDEO_CACHE_MAX_BYTES:
            with self._lock:
                self._video_bytes_cache[file_id] = (raw, mime_type)
                self._video_bytes_cache.move_to_end(file_id)
                while len(self._video_bytes_cache) > self._VIDEO_CACHE_MAX_ITEMS:
                    self._video_bytes_cache.popitem(last=False)
        return raw, mime_type

    def _upload_file_for_translation(self, video_bytes: bytes, mime_type: str) -> str:
        """Upload video via POST /v1/files with 'purpose' before 'file' as required by Sign-Speak docs."""
        boundary = f"----SilentVoiceBoundary{uuid.uuid4().hex}"
        ext = "mp4" if "mp4" in mime_type else "webm"
        parts = [
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"purpose\"\r\n\r\ninput\r\n".encode("utf-8"),
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"clip.{ext}\"\r\nContent-Type: {mime_type}\r\n\r\n".encode("utf-8"),
            video_bytes,
            f"\r\n--{boundary}--\r\n".encode("utf-8"),
        ]
        body = b"".join(parts)
        _, _, file_obj = self._call_api(
            "POST",
            "/files",
            raw_body=body,
            extra_headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        )
        file_id = file_obj.get("id")
        if not file_id:
            raise SignSpeakError("Sign-Speak file upload failed.", code="file_upload_failed", http_status=502)

        deadline = time.monotonic() + min(15.0, max(5.0, self.config.poll_wait_seconds))
        while str(file_obj.get("status") or "").lower() == "processing":
            if time.monotonic() >= deadline:
                break
            time.sleep(min(self.config.poll_interval_seconds, 0.75))
            _, _, file_obj = self._call_api("GET", f"/files/{file_id}")

        if str(file_obj.get("status") or "").lower() == "rejected":
            err = file_obj.get("error") or {}
            raise SignSpeakError(err.get("message") or "Uploaded video was rejected by Sign-Speak.", code=err.get("code") or "file_rejected", http_status=400)
        if str(file_obj.get("status") or "").lower() != "ready":
            raise SignSpeakError("Uploaded clip is still processing; please retry.", code="file_not_ready", http_status=409)
        return file_id

    def _format_translation_result(self, job: dict) -> dict:
        status = str(job.get("status") or "queued").lower()
        if status == "failed":
            err = job.get("error") or {}
            raise SignSpeakError(
                err.get("message") or "Sign-Speak translation job failed.",
                code=err.get("code") or "translation_failed",
                http_status=502,
            )
        if status == "canceled":
            raise SignSpeakError("Sign-Speak translation job was canceled.", code="translation_canceled", http_status=502)

        if status == "completed":
            return {
                "status": "completed",
                "job_id": job.get("id"),
                "model": job.get("model"),
                "sign_language": "ASL",
                "source_sign_language_code": job.get("sign_language") or "ase",
                "language": job.get("language") or "en",
                "text": (job.get("text") or "").strip(),
                "confidence": job.get("confidence"),
                "segments": job.get("segments") or [],
                "usage": job.get("usage"),
            }
        return {
            "status": status,
            "job_id": job.get("id"),
            "model": job.get("model"),
            "sign_language": "ASL",
            "poll_url": f"/api/sign-speak/translations/{job.get('id')}",
        }

    def translate_sign_video(
        self,
        video_bytes: bytes,
        *,
        mime_type: str = "video/webm",
        sign_language: str = "ASL",
        hint: str = "",
    ) -> dict:
        if not self.is_configured():
            raise SignSpeakConfigError()
        self._validate_sign_language(sign_language)

        if not video_bytes:
            raise SignSpeakError("Video clip is empty.", code="empty_video", http_status=400)
        if len(video_bytes) > 4 * 1024 * 1024:
            raise SignSpeakError("Video clip exceeds 4 MB upload limit.", code="payload_too_large", http_status=413)

        clean_mime = str(mime_type or "video/webm").split(";")[0].strip().lower()
        if clean_mime not in SUPPORTED_UPLOAD_MIME_TYPES:
            raise SignSpeakError(f"Unsupported video format: {clean_mime}", code="unsupported_media", http_status=400)

        caps = self.get_capabilities()
        if not caps.get("video_to_text"):
            raise SignSpeakError(
                caps.get("message") or "Sign video-to-text is not enabled on your Sign-Speak plan.",
                code="video_to_text_unavailable",
                http_status=403,
            )

        model = caps.get("translation_model") or self.config.translation_model
        if len(video_bytes) <= 2_200_000:
            media_input = {
                "data": base64.b64encode(video_bytes).decode("ascii"),
                "mime_type": clean_mime,
            }
        else:
            file_id = self._upload_file_for_translation(video_bytes, clean_mime)
            media_input = {"file_id": file_id}

        payload = {
            "model": model,
            "input": media_input,
            "response_format": "json",
        }
        if hint and hint.strip():
            payload["hint"] = hint.strip()[:200]

        _, _, created_job = self._call_api(
            "POST",
            "/sign/translations",
            json_body=payload,
            extra_headers={"Idempotency-Key": str(uuid.uuid4())},
        )
        job_id = created_job.get("id")
        if not job_id:
            raise SignSpeakError("Sign-Speak did not return a translation job id.", code="missing_job_id", http_status=502)

        polled = self._poll_job_until_window(f"/sign/translations/{job_id}", created_job)
        return self._format_translation_result(polled)

    def poll_translation(self, job_id: str) -> dict:
        if not self.is_configured():
            raise SignSpeakConfigError()
        clean_id = str(job_id or "").strip()
        if not clean_id or len(clean_id) > 128 or "/" in clean_id:
            raise SignSpeakError("Invalid translation job_id.", code="invalid_job_id", http_status=400)
        _, _, job = self._call_api("GET", f"/sign/translations/{clean_id}")
        return self._format_translation_result(job)
