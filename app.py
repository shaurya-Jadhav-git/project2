import hmac
import json
import math
import os
import re
import secrets
import threading
import time
import uuid
from functools import wraps
import base64
from authlib.integrations.base_client.errors import OAuthError
from authlib.integrations.flask_client import OAuth
from flask import (
    Flask,
    Response,
    jsonify,
    redirect,
    render_template,
    request,
    send_from_directory,
    session,
    stream_with_context,
    url_for,
)
from joserfc.errors import JoseError
from werkzeug.middleware.proxy_fix import ProxyFix

from ai import (
    AIConfig,
    ALLOWED_PAGE_ROUTES,
    AIError,
    AIService,
    AITimeoutError,
    check_provider_terms_for_training,
    evaluate_and_gate_model_or_prompt_change,
    retrieve_context,
    run_evaluation_suite,
    run_reviewer_scoring_sample,
    sanitize_actions,
)
from ai.terms import PROVIDER_TERMS_REGISTRY
import database as db
from sign_data import (
    ALPHABET_SIGNS,
    BEGINNER_LESSONS,
    COMMON_WORD_SIGNS,
    NUMBER_SIGNS,
    PICTOGRAM_ITEMS,
    SIGN_LANGUAGES,
    get_all_signs_payload,
    get_sign_by_key,
)
from sign_planner import plan_text_to_signs
from sign_speak_client import SignSpeakClient, SignSpeakConfig, SignSpeakError


def _load_local_env(env_path: str) -> None:
    """Load simple KEY=VALUE pairs from a local .env file without overriding existing env vars."""
    if not os.path.isfile(env_path):
        return
    try:
        with open(env_path, "r", encoding="utf-8") as fh:
            for raw_line in fh:
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, value = line.split("=", 1)
                key = key.strip()
                value = value.strip().strip('"').strip("'")
                if key:
                    os.environ.setdefault(key, value)
    except OSError:
        pass


_load_local_env(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))


def is_production_env() -> bool:
    """Return True when running in a configured production environment."""
    for var in ("SILENT_VOICE_ENV", "FLASK_ENV", "APP_ENV", "VERCEL_ENV"):
        if os.environ.get(var, "").strip().lower() == "production":
            return True
    return False


def resolve_secret_key() -> str:
    """Read SECRET_KEY or SILENT_VOICE_SECRET in production; generate a random key in development."""
    secret = (
        os.environ.get("SECRET_KEY", "").strip()
        or os.environ.get("SILENT_VOICE_SECRET", "").strip()
    )
    if secret:
        return secret
    if is_production_env():
        raise RuntimeError(
            "SECRET_KEY or SILENT_VOICE_SECRET environment variable must be set in production."
        )
    return secrets.token_hex(32)


def should_use_secure_cookies() -> bool:
    """Enable Secure cookies in production, on Vercel, or when explicitly requested for HTTPS."""
    override = os.environ.get("SILENT_VOICE_COOKIE_SECURE", "").strip().lower()
    if override in ("1", "true", "yes"):
        return True
    if override in ("0", "false", "no"):
        return False
    return is_production_env() or bool(os.environ.get("VERCEL"))


app = Flask(__name__)
app.wsgi_app = ProxyFix(app.wsgi_app, x_proto=1, x_host=1, x_for=1)
app.secret_key = resolve_secret_key()
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = should_use_secure_cookies()
app.config["MAX_CONTENT_LENGTH"] = 4 * 1024 * 1024

GOOGLE_OIDC_DISCOVERY_URL = "https://accounts.google.com/.well-known/openid-configuration"
GOOGLE_OIDC_SCOPES = "openid email profile"
oauth = OAuth(app)


def _get_google_oauth_client():
    """Return configured Authlib Google OIDC client reading client creds strictly from environment."""
    override = app.config.get("SV_GOOGLE_OAUTH_CLIENT")
    if override is not None:
        return override
    client_id = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
    client_secret = os.environ.get("GOOGLE_CLIENT_SECRET", "").strip()
    if not client_id or not client_secret:
        return None
    client = oauth.create_client("google")
    if client is None:
        client = oauth.register(
            name="google",
            client_id=client_id,
            client_secret=client_secret,
            server_metadata_url=GOOGLE_OIDC_DISCOVERY_URL,
            client_kwargs={"scope": GOOGLE_OIDC_SCOPES},
        )
    else:
        client.client_id = client_id
        client.client_secret = client_secret
    return client


def _google_redirect_uri() -> str:
    override = os.environ.get("GOOGLE_REDIRECT_URI", "").strip()
    if override:
        return override
    return url_for("auth_google_callback", _external=True)

DEFAULT_RATE_LIMITS = {
    "auth_login": (8, 60),
    "auth_register": (8, 60),
    "auth_oauth": (15, 60),
    "auth_link": (8, 60),
    "contact": (8, 60),
    "assistant_chat": (12, 60),
    "video_studio": (12, 60),
    "sign_speak_generate": (20, 60),
    "sign_speak_translate": (12, 60),
}
_rate_lock = threading.Lock()
_rate_buckets = {}
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def reset_rate_limits() -> None:
    """Clear in-memory rate-limit counters (used by isolated tests)."""
    with _rate_lock:
        _rate_buckets.clear()


def rate_limit(bucket_name: str):
    """Apply a sliding-window per-IP rate limit to sensitive public endpoints."""

    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            limits = app.config.get("SV_RATE_LIMITS", DEFAULT_RATE_LIMITS)
            max_reqs, window_sec = limits.get(bucket_name, (10, 60))
            client_ip = request.remote_addr or "unknown"
            key = (bucket_name, client_ip)
            now = time.monotonic()
            cutoff = now - window_sec
            with _rate_lock:
                hits = [ts for ts in _rate_buckets.get(key, []) if ts > cutoff]
                if len(hits) >= max_reqs:
                    retry_after = max(1, int(math.ceil(window_sec - (now - hits[0]))))
                    _rate_buckets[key] = hits
                    resp = jsonify({"error": "Too many requests. Please try again later."})
                    resp.status_code = 429
                    resp.headers["Retry-After"] = str(retry_after)
                    return resp
                hits.append(now)
                _rate_buckets[key] = hits
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def get_csrf_token() -> str:
    """Return the current session's CSRF token, creating one if absent."""
    token = session.get("csrf_token")
    if not isinstance(token, str) or not token:
        token = secrets.token_urlsafe(32)
        session["csrf_token"] = token
    return token


@app.before_request
def assign_request_id():
    request_id = uuid.uuid4().hex
    request.environ["SILENT_VOICE_REQUEST_ID"] = request_id
    return None


@app.before_request
def enforce_csrf_protection():
    """Verify session-bound CSRF token on all state-changing HTTP requests."""
    if request.method not in ("POST", "PUT", "PATCH", "DELETE"):
        return None
    expected = session.get("csrf_token")
    provided = (
        request.headers.get("X-CSRF-Token")
        or request.headers.get("X-CSRFToken")
        or request.form.get("csrf_token")
    )
    if (
        not isinstance(expected, str)
        or not expected
        or not isinstance(provided, str)
        or not provided
        or not hmac.compare_digest(expected, provided)
    ):
        return jsonify({"error": "Invalid or missing CSRF token."}), 403
    return None


@app.after_request
def apply_security_headers(response):
    """Attach security headers compatible with camera, microphone, Three.js, MediaPipe, and CDNs."""
    request_id = request.environ.get("SILENT_VOICE_REQUEST_ID") or uuid.uuid4().hex
    response.headers.setdefault("X-Request-ID", request_id)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault(
        "Permissions-Policy",
        "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()",
    )
    csp = (
        "default-src 'self'; "
        "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' 'unsafe-eval' "
        "https://cdn.jsdelivr.net https://storage.googleapis.com blob:; "
        "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com; "
        "font-src 'self' https://cdn.jsdelivr.net https://fonts.gstatic.com data:; "
        "img-src 'self' data: blob:; "
        "connect-src 'self' https://cdn.jsdelivr.net https://fonts.googleapis.com "
        "https://fonts.gstatic.com https://storage.googleapis.com data: blob:; "
        "worker-src 'self' blob:; "
        "media-src 'self' blob: mediastream:; "
        "frame-ancestors 'self'; "
        "base-uri 'self'; "
        "form-action 'self'"
    )
    response.headers.setdefault("Content-Security-Policy", csp)
    if request.is_secure or is_production_env():
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    if response.status_code >= 400:
        app.logger.warning(
            "request_completed request_id=%s method=%s path=%s status=%s",
            request_id,
            request.method,
            request.path,
            response.status_code,
        )
    return response


def parse_json_object():
    """Parse a JSON request body ensuring it is a dict (empty body yields {}, invalid yields 400)."""
    raw = request.get_data()
    if not raw or not raw.strip():
        return {}, None
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return None, (jsonify({"error": "Request body must be a valid JSON object."}), 400)
    return data, None


def _get_str_field(data: dict, key: str, default: str = "", strip: bool = True) -> str:
    """Extract an optional string field, raising ValueError on non-string values."""
    if key not in data or data[key] is None:
        return default
    val = data[key]
    if not isinstance(val, str):
        raise ValueError(f"{key} must be a string.")
    return val.strip() if strip else val


def _validate_bool_field(val, field: str) -> bool:
    if isinstance(val, bool):
        return val
    if isinstance(val, int) and val in (0, 1):
        return bool(val)
    raise ValueError(f"{field} must be a boolean.")


db.init_db()


def get_logged_in_user():
    user_id = session.get("user_id")
    if not user_id:
        return None
    return db.get_user_by_id(user_id)


def api_login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = get_logged_in_user()
        if not user:
            return jsonify({"error": "Authentication required."}), 401
        return fn(user, *args, **kwargs)

    return wrapper


def api_admin_required(fn):
    @wraps(fn)
    def wrapper(user, *args, **kwargs):
        if not user.get("is_admin"):
            return jsonify({"error": "Admin privileges required."}), 403
        return fn(user, *args, **kwargs)

    return wrapper


@app.context_processor
def inject_globals():
    return {
        "current_user": get_logged_in_user(),
        "csrf_token": get_csrf_token(),
        "app_name": "SILENT VOICE",
        "tagline": "Breaking Communication Barriers, Connecting Every Voice.",
    }


# ---------------------------------------------------------------------------
# Web Pages
# ---------------------------------------------------------------------------

def _get_signs_payload() -> dict:
    return get_all_signs_payload(reviews_map=db.get_sign_reviews())


@app.route("/")
def index():
    return render_template("index.html", active_page="home", signs_payload=_get_signs_payload())


@app.route("/about")
def about():
    return render_template("about.html", active_page="about")


@app.route("/features")
def features():
    return render_template(
        "features.html",
        active_page="features",
        pictograms=PICTOGRAM_ITEMS,
    )


@app.route("/translator")
def translator():
    return render_template(
        "translator.html",
        active_page="translator",
        pictograms=PICTOGRAM_ITEMS,
        signs_payload=_get_signs_payload(),
    )


@app.route("/learning")
def learning():
    payload = _get_signs_payload()
    return render_template(
        "learning.html",
        active_page="learning",
        alphabets=payload["alphabets"],
        numbers=payload["numbers"],
        words=payload["words"],
        lessons=payload["lessons"],
        signs_payload=payload,
    )


@app.route("/pictograms")
def pictograms():
    return render_template(
        "pictograms.html",
        active_page="pictograms",
        pictograms=PICTOGRAM_ITEMS,
    )


@app.route("/video-studio")
def video_studio():
    return render_template(
        "video_studio.html",
        active_page="video_studio",
        signs_payload=_get_signs_payload(),
        video_config=db.get_video_studio_config(),
    )


@app.route("/dashboard")
def dashboard():
    return render_template(
        "dashboard.html",
        active_page="dashboard",
        signs_payload=_get_signs_payload(),
    )


@app.route("/admin/signs")
def admin_signs_review():
    user = get_logged_in_user()
    if not user:
        return redirect(url_for("auth_page"))
    if not user.get("is_admin"):
        return jsonify({"error": "Admin privileges required."}), 403
    return render_template(
        "admin_signs.html",
        active_page="admin_signs",
        signs_payload=_get_signs_payload(),
    )


@app.route("/contact")
def contact():
    return render_template("contact.html", active_page="contact")


_OAUTH_ERROR_MESSAGES = {
    "not_configured": "Google Sign-In is not configured on this server yet. Please use email login or set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
    "access_denied": "Google Sign-In was cancelled before completion.",
    "state_mismatch": "Google Sign-In verification failed (invalid or expired OAuth state). Please try again.",
    "invalid_nonce": "Google Sign-In verification failed (missing or invalid nonce). Please try again.",
    "invalid_token": "Could not verify the Google ID token. Please try signing in again.",
    "unverified_email": "Google did not confirm a verified email address for this account.",
    "different_google_account": "This email is already linked to a different Google account.",
    "no_local_password": "This email already uses a different sign-in method without a local password.",
    "link_expired": "Your Google account link session expired. Please click Continue with Google again.",
    "oauth_failed": "Google Sign-In could not be completed. Please try again.",
}


def _active_pending_google_link():
    pending = session.get("pending_google_link")
    if not isinstance(pending, dict):
        return None
    created_at = int(pending.get("created_at") or 0)
    if not pending.get("user_id") or not pending.get("google_sub") or (int(time.time()) - created_at) > 600:
        session.pop("pending_google_link", None)
        return None
    return pending


def _render_auth_page(*, oauth_error_code: str = "", status_code: int = 200):
    pending = _active_pending_google_link()
    pending_view = (
        {"email": pending["email"], "full_name": pending.get("full_name", "")}
        if pending
        else None
    )
    err_msg = _OAUTH_ERROR_MESSAGES.get(oauth_error_code, "")
    logged_out_msg = (
        "You have been signed out securely."
        if request.args.get("logged_out") == "1"
        else ""
    )
    rendered = render_template(
        "auth.html",
        active_page="auth",
        google_enabled=bool(_get_google_oauth_client() is not None),
        pending_google_link=pending_view,
        oauth_error_message=err_msg,
        logged_out_message=logged_out_msg,
    )
    return rendered, status_code


@app.route("/auth")
def auth_page():
    if get_logged_in_user():
        return redirect(url_for("dashboard"))
    code = (request.args.get("oauth_error") or "").strip()
    return _render_auth_page(oauth_error_code=code, status_code=200)


@app.route("/auth/google")
@rate_limit("auth_oauth")
def auth_google_start():
    if get_logged_in_user():
        return redirect(url_for("dashboard"))
    session.pop("pending_google_link", None)
    google = _get_google_oauth_client()
    if google is None:
        return redirect(url_for("auth_page", oauth_error="not_configured"))
    nonce = secrets.token_urlsafe(32)
    state = secrets.token_urlsafe(32)
    session["google_oauth_nonce"] = nonce
    session["google_oauth_state"] = state
    return google.authorize_redirect(
        _google_redirect_uri(),
        nonce=nonce,
        state=state,
        scope=GOOGLE_OIDC_SCOPES,
    )


@app.route("/auth/google/callback")
@rate_limit("auth_oauth")
def auth_google_callback():
    if request.args.get("error"):
        session.pop("google_oauth_nonce", None)
        session.pop("google_oauth_state", None)
        return redirect(url_for("auth_page", oauth_error="access_denied"))

    google = _get_google_oauth_client()
    if google is None:
        return redirect(url_for("auth_page", oauth_error="not_configured"))

    expected_state = session.pop("google_oauth_state", None)
    expected_nonce = session.pop("google_oauth_nonce", None)
    returned_state = (request.args.get("state") or "").strip()
    if (
        not isinstance(expected_state, str)
        or not expected_state
        or not returned_state
        or not hmac.compare_digest(expected_state, returned_state)
    ):
        return _render_auth_page(oauth_error_code="state_mismatch", status_code=400)
    if not isinstance(expected_nonce, str) or not expected_nonce:
        return _render_auth_page(oauth_error_code="invalid_nonce", status_code=400)

    try:
        token = google.authorize_access_token(
            claims_options={"iss": {"values": ["https://accounts.google.com", "accounts.google.com"]}}
        )
    except (OAuthError, JoseError, ValueError, KeyError, RuntimeError) as exc:
        app.logger.warning("google_oauth_exchange_failed error=%s", type(exc).__name__)
        return _render_auth_page(oauth_error_code="oauth_failed", status_code=400)

    if not isinstance(token, dict) or not token.get("id_token"):
        return _render_auth_page(oauth_error_code="invalid_token", status_code=400)

    try:
        claims = google.parse_id_token(
            token,
            nonce=expected_nonce,
            claims_options={"iss": {"values": ["https://accounts.google.com", "accounts.google.com"]}},
        )
    except (OAuthError, JoseError, ValueError, KeyError, TypeError) as exc:
        app.logger.warning("google_id_token_validation_failed error=%s", type(exc).__name__)
        return _render_auth_page(oauth_error_code="invalid_token", status_code=400)

    if not claims or not str(claims.get("sub") or "").strip():
        return _render_auth_page(oauth_error_code="invalid_token", status_code=400)

    google_sub = str(claims.get("sub")).strip()
    existing_by_sub = db.get_user_by_google_sub(google_sub)
    if existing_by_sub:
        session.pop("pending_google_link", None)
        session["user_id"] = existing_by_sub["id"]
        session["csrf_token"] = secrets.token_urlsafe(32)
        return redirect(url_for("dashboard"))

    email = str(claims.get("email") or "").strip().lower()
    email_verified = claims.get("email_verified") is True
    full_name = str(claims.get("name") or "").strip()
    if not email or not email_verified:
        return _render_auth_page(oauth_error_code="unverified_email", status_code=400)

    existing_by_email = db.get_user_by_email(email)
    if existing_by_email:
        if existing_by_email.get("google_linked"):
            return _render_auth_page(oauth_error_code="different_google_account", status_code=409)
        if not db.user_has_password(existing_by_email["id"]):
            return _render_auth_page(oauth_error_code="no_local_password", status_code=400)
        session["pending_google_link"] = {
            "user_id": existing_by_email["id"],
            "email": existing_by_email["email"],
            "google_sub": google_sub,
            "full_name": full_name or existing_by_email["full_name"],
            "created_at": int(time.time()),
        }
        return redirect(url_for("auth_page", link_google="1"))

    created = db.create_google_user(
        full_name=full_name or email.split("@", 1)[0],
        email=email,
        google_sub=google_sub,
        role="learner",
    )
    session["user_id"] = created["id"]
    session["csrf_token"] = secrets.token_urlsafe(32)
    return redirect(url_for("dashboard"))


@app.route("/logout", methods=["GET", "POST"])
def logout_page():
    session.clear()
    session["csrf_token"] = secrets.token_urlsafe(32)
    return redirect(url_for("auth_page", logged_out="1"))


@app.route("/offline")
def offline():
    return render_template(
        "offline.html",
        active_page="offline",
        pictograms=PICTOGRAM_ITEMS,
    )


# ---------------------------------------------------------------------------
# PWA Root Routes
# ---------------------------------------------------------------------------

@app.route("/manifest.json")
def manifest():
    return send_from_directory(
        os.path.join(app.root_path, "static"),
        "manifest.json",
        mimetype="application/manifest+json",
    )


@app.route("/sw.js")
def service_worker():
    response = send_from_directory(
        os.path.join(app.root_path, "static"),
        "sw.js",
        mimetype="application/javascript",
    )
    response.headers["Cache-Control"] = "no-cache"
    return response


# ---------------------------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------------------------

@app.route("/api/health")
def api_health():
    return jsonify({"status": "ok", "app": "SILENT VOICE"})


@app.route("/api/ready")
def api_ready():
    try:
        with db.get_connection() as conn:
            conn.execute("SELECT 1 AS ok").fetchone()
        return jsonify({"status": "ready", "database": "ok", "backend": db.get_database_backend()})
    except db.DBError as exc:
        app.logger.error("readiness_check_failed error=%s", type(exc).__name__)
        return jsonify({"status": "not_ready", "database": "unavailable"}), 503


@app.route("/api/csrf-token")
def api_csrf_token():
    resp = jsonify({"csrf_token": get_csrf_token()})
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.route("/api/signs")
def api_signs():
    return jsonify(_get_signs_payload())


@app.route("/api/signs/plan", methods=["POST"])
def api_signs_plan():
    data, err = parse_json_object()
    if err:
        return err
    try:
        text = _get_str_field(data, "text", strip=False)
        sign_language = (_get_str_field(data, "sign_language", default="ASL") or "ASL").upper()
        allow_fingerspell = _validate_bool_field(data.get("allow_fingerspell", True), "allow_fingerspell")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if not text.strip() or len(text) > 1000:
        return jsonify({"error": "text must be between 1 and 1000 characters."}), 400
    if sign_language not in SIGN_LANGUAGES:
        return jsonify({"error": f"sign_language must be one of {SIGN_LANGUAGES}."}), 400

    plan = plan_text_to_signs(
        text,
        sign_language=sign_language,
        allow_fingerspell=allow_fingerspell,
        reviews_map=db.get_sign_reviews(),
    )
    return jsonify(plan)


# ---------------------------------------------------------------------------
# Sign-Speak Official API Proxy Endpoints (Server-Side Key Only, ASL Only)
# ---------------------------------------------------------------------------

_sign_speak_lock = threading.Lock()
_sign_speak_cached = {"key": None, "client": None}


def _get_sign_speak_client() -> SignSpeakClient:
    override = app.config.get("SV_SIGN_SPEAK_CLIENT")
    if override is not None:
        return override
    cfg = SignSpeakConfig.from_env()
    with _sign_speak_lock:
        if _sign_speak_cached["client"] is None or _sign_speak_cached["key"] != cfg.api_key:
            _sign_speak_cached["client"] = SignSpeakClient(config=cfg)
            _sign_speak_cached["key"] = cfg.api_key
        return _sign_speak_cached["client"]


def _sign_speak_error_response(exc: SignSpeakError):
    payload = {
        "error": exc.message,
        "code": exc.code,
        "fallback": True,
    }
    resp = jsonify(payload)
    resp.status_code = exc.http_status
    if exc.retry_after is not None:
        resp.headers["Retry-After"] = str(exc.retry_after)
    return resp


@app.route("/api/sign-speak/status")
def api_sign_speak_status():
    client = _get_sign_speak_client()
    force = request.args.get("refresh", "").strip() in ("1", "true")
    caps = client.get_capabilities(force_refresh=force)
    return jsonify(caps)


@app.route("/api/sign-speak/generate", methods=["POST"])
@rate_limit("sign_speak_generate")
def api_sign_speak_generate():
    data, err = parse_json_object()
    if err:
        return err
    try:
        text = _get_str_field(data, "text", strip=False)
        sign_language = (_get_str_field(data, "sign_language", default="ASL") or "ASL").upper()
        avatar = _get_str_field(data, "avatar", default="")
        background = _get_str_field(data, "background", default="original") or "original"
    except ValueError as exc:
        return jsonify({"error": str(exc), "fallback": True}), 400

    if not text.strip() or len(text) > 1000:
        return jsonify({"error": "text must be between 1 and 1000 characters.", "fallback": True}), 400
    if sign_language not in SIGN_LANGUAGES:
        return jsonify({"error": f"sign_language must be one of {SIGN_LANGUAGES}.", "fallback": True}), 400
    if background not in ("original", "solid", "transparent"):
        return jsonify({"error": "background must be original, solid, or transparent.", "fallback": True}), 400

    client = _get_sign_speak_client()
    try:
        result = client.generate_sign_avatar(
            text,
            sign_language=sign_language,
            avatar=avatar,
            background=background,
        )
    except SignSpeakError as exc:
        return _sign_speak_error_response(exc)

    status_code = 200 if result.get("status") == "completed" else 202
    return jsonify(result), status_code


@app.route("/api/sign-speak/generations/<job_id>")
def api_sign_speak_generation_poll(job_id):
    client = _get_sign_speak_client()
    try:
        result = client.poll_generation(job_id)
    except SignSpeakError as exc:
        return _sign_speak_error_response(exc)
    status_code = 200 if result.get("status") == "completed" else 202
    return jsonify(result), status_code


@app.route("/api/sign-speak/video/<identifier>")
def api_sign_speak_video_proxy(identifier):
    client = _get_sign_speak_client()
    try:
        video_bytes, mime_type = client.fetch_generation_video(identifier)
    except SignSpeakError as exc:
        return _sign_speak_error_response(exc)
    resp = Response(video_bytes, mimetype=mime_type or "video/mp4")
    resp.headers["Cache-Control"] = "private, max-age=300"
    return resp


@app.route("/api/sign-speak/translate", methods=["POST"])
@rate_limit("sign_speak_translate")
def api_sign_speak_translate():
    sign_language = "ASL"
    consent_confirmed = False
    hint = ""
    video_bytes = b""
    mime_type = "video/webm"

    if request.content_type and "multipart/form-data" in request.content_type.lower():
        consent_raw = (request.form.get("consent_confirmed") or "").strip().lower()
        consent_confirmed = consent_raw in ("1", "true", "yes")
        sign_language = (request.form.get("sign_language") or "ASL").strip().upper()
        hint = (request.form.get("hint") or "").strip()
        uploaded = request.files.get("file") or request.files.get("video")
        if uploaded is not None:
            video_bytes = uploaded.read()
            mime_type = uploaded.mimetype or "video/webm"
    else:
        data, err = parse_json_object()
        if err:
            return err
        try:
            consent_confirmed = _validate_bool_field(data.get("consent_confirmed", False), "consent_confirmed")
            sign_language = (_get_str_field(data, "sign_language", default="ASL") or "ASL").upper()
            mime_type = _get_str_field(data, "mime_type", default="video/webm") or "video/webm"
            hint = _get_str_field(data, "hint", default="")
            b64_data = _get_str_field(data, "data", default="", strip=False)
        except ValueError as exc:
            return jsonify({"error": str(exc), "fallback": True}), 400
        if b64_data:
            if "," in b64_data and b64_data.lstrip().startswith("data:"):
                b64_data = b64_data.split(",", 1)[1]
            try:
                video_bytes = base64.b64decode(b64_data.strip(), validate=True)
            except (ValueError, TypeError):
                return jsonify({"error": "Invalid base64 video payload.", "fallback": True}), 400

    if not consent_confirmed:
        return jsonify({
            "error": "Explicit user permission is required before uploading any camera video clip.",
            "code": "consent_required",
            "fallback": True,
        }), 400

    if sign_language not in SIGN_LANGUAGES:
        return jsonify({"error": f"sign_language must be one of {SIGN_LANGUAGES}.", "fallback": True}), 400

    client = _get_sign_speak_client()
    try:
        result = client.translate_sign_video(
            video_bytes,
            mime_type=mime_type,
            sign_language=sign_language,
            hint=hint,
        )
    except SignSpeakError as exc:
        return _sign_speak_error_response(exc)

    status_code = 200 if result.get("status") == "completed" else 202
    return jsonify(result), status_code


@app.route("/api/sign-speak/translations/<job_id>")
def api_sign_speak_translation_poll(job_id):
    client = _get_sign_speak_client()
    try:
        result = client.poll_translation(job_id)
    except SignSpeakError as exc:
        return _sign_speak_error_response(exc)
    status_code = 200 if result.get("status") == "completed" else 202
    return jsonify(result), status_code


@app.route("/api/admin/signs")
@api_login_required
@api_admin_required
def api_admin_signs(user):
    return jsonify({"payload": _get_signs_payload()})


@app.route("/api/admin/signs/<path:sign_key>/review", methods=["POST"])
@api_login_required
@api_admin_required
def api_admin_sign_review(user, sign_key):
    data, err = parse_json_object()
    if err:
        return err

    target_sign = get_sign_by_key(sign_key)
    if not target_sign:
        return jsonify({"error": "Sign key not found in catalog."}), 404

    reviewer_type = data.get("reviewer_type", "human")
    if reviewer_type != "human" or data.get("human_confirmed") is not True:
        return jsonify({"error": "Only an explicitly confirmed human reviewer can mark a sign verified/unverified."}), 400

    try:
        status = _get_str_field(data, "verification_status", default="").lower()
        reference_source = _get_str_field(
            data,
            "reference_source",
            default=target_sign.get("reference_source", ""),
        )
        notes = _get_str_field(data, "notes", default="")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    try:
        review_record = db.set_sign_review(
            target_sign["key"],
            user,
            status,
            reference_source,
            notes,
            is_human_reviewer=True,
        )
    except PermissionError as exc:
        return jsonify({"error": str(exc)}), 403
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    return jsonify({"review": review_record, "sign_key": target_sign["key"]})


@app.route("/api/auth/register", methods=["POST"])
@rate_limit("auth_register")
def api_register():
    data, err = parse_json_object()
    if err:
        return err

    try:
        full_name = _get_str_field(data, "full_name")
        email = _get_str_field(data, "email").lower()
        password = _get_str_field(data, "password", strip=False)
        role_raw = _get_str_field(data, "role")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    role = role_raw or "learner"
    if not (2 <= len(full_name) <= 100):
        return jsonify({"error": "Please enter your full name (2 to 100 characters)."}), 400
    if len(email) > 254 or not _EMAIL_RE.match(email):
        return jsonify({"error": "Please provide a valid email address."}), 400
    if not (6 <= len(password) <= 128):
        return jsonify({"error": "Password must be between 6 and 128 characters long."}), 400
    if role not in db.ALLOWED_ROLES:
        return jsonify({"error": "Invalid communication role."}), 400

    try:
        user = db.create_user(full_name, email, password, role)
    except db.DBIntegrityError:
        return jsonify({"error": "An account with this email already exists."}), 409
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    session["user_id"] = user["id"]
    return jsonify({"user": user, "message": "Account created successfully."}), 201


@app.route("/api/auth/login", methods=["POST"])
@rate_limit("auth_login")
def api_login():
    data, err = parse_json_object()
    if err:
        return err

    try:
        email = _get_str_field(data, "email").lower()
        password = _get_str_field(data, "password", strip=False)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if not email or not password:
        return jsonify({"error": "Email and password are required."}), 400
    if len(email) > 254 or len(password) > 128:
        return jsonify({"error": "Invalid email or password format."}), 400

    user = db.authenticate_user(email, password)
    if not user:
        return jsonify({"error": "Invalid email or password."}), 401

    session["user_id"] = user["id"]
    return jsonify({"user": user, "message": "Signed in successfully."})


@app.route("/api/auth/logout", methods=["POST"])
def api_logout():
    session.clear()
    session["csrf_token"] = secrets.token_urlsafe(32)
    return jsonify({"message": "Logged out successfully."})


def _complete_google_account_link(password: str):
    pending = _active_pending_google_link()
    if not pending:
        return None, ("Your Google link session expired. Please click Continue with Google again.", 400)
    if not password or len(password) > 128:
        return None, ("Please enter your existing account password to link Google Sign-In.", 400)
    authed = db.authenticate_user(pending["email"], password)
    if not authed or int(authed["id"]) != int(pending["user_id"]):
        return None, ("Incorrect password. Your accounts remain separate.", 401)
    try:
        linked_user = db.link_google_account(authed["id"], pending["google_sub"])
    except (ValueError, LookupError) as exc:
        return None, (str(exc), 400)
    session.pop("pending_google_link", None)
    session["user_id"] = linked_user["id"]
    session["csrf_token"] = secrets.token_urlsafe(32)
    return linked_user, None


@app.route("/api/auth/google/link", methods=["POST"])
@rate_limit("auth_link")
def api_link_google_account():
    data, err = parse_json_object()
    if err:
        return err
    try:
        password = _get_str_field(data, "password", strip=False)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    linked_user, fail = _complete_google_account_link(password)
    if fail:
        msg, code = fail
        return jsonify({"error": msg}), code
    return jsonify({"user": linked_user, "message": "Google account linked and signed in."})


@app.route("/api/auth/google/link/cancel", methods=["POST"])
def api_cancel_google_link():
    session.pop("pending_google_link", None)
    return jsonify({"message": "Google link cancelled."})


@app.route("/auth/link-google", methods=["POST"])
@rate_limit("auth_link")
def form_link_google_account():
    password = request.form.get("password", "")
    linked_user, fail = _complete_google_account_link(password)
    if fail:
        msg, code = fail
        pending = _active_pending_google_link()
        pending_view = {"email": pending["email"], "full_name": pending.get("full_name", "")} if pending else None
        return (
            render_template(
                "auth.html",
                active_page="auth",
                google_enabled=bool(_get_google_oauth_client() is not None),
                pending_google_link=pending_view,
                oauth_error_message=msg,
                logged_out_message="",
            ),
            code,
        )
    return redirect(url_for("dashboard"))


@app.route("/api/auth/me")
def api_me():
    user = get_logged_in_user()
    if not user:
        return jsonify({"authenticated": False, "user": None})
    return jsonify({"authenticated": True, "user": user})


@app.route("/api/profile", methods=["PUT"])
@api_login_required
def api_update_profile(user):
    data, err = parse_json_object()
    if err:
        return err
    if "is_admin" in data:
        return jsonify({"error": "Admin status cannot be modified through /api/profile."}), 400
    try:
        updated = db.update_user_profile(user["id"], data)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    return jsonify({"user": updated, "message": "Profile and settings updated."})


@app.route("/api/history", methods=["GET", "POST", "DELETE"])
@api_login_required
def api_history(user):
    if request.method == "GET":
        return jsonify({"history": db.get_translation_history(user["id"])})

    if request.method == "DELETE":
        db.clear_translation_history(user["id"])
        return jsonify({"message": "Translation history cleared."})

    data, err = parse_json_object()
    if err:
        return err

    try:
        direction = _get_str_field(data, "direction", default="sign_to_speech") or "sign_to_speech"
        source_text = _get_str_field(data, "source_text")
        translated_text = _get_str_field(data, "translated_text")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if not source_text or not translated_text:
        return jsonify({"error": "Both source_text and translated_text are required."}), 400

    confidence = data.get("confidence", 1.0) if "confidence" in data else 1.0
    try:
        item = db.add_translation_history(
            user["id"], direction, source_text, translated_text, confidence
        )
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    return jsonify({"item": item}), 201


@app.route("/api/history/<int:item_id>", methods=["DELETE"])
@api_login_required
def api_history_delete_item(user, item_id):
    deleted = db.delete_translation_history_item(user["id"], item_id)
    if not deleted:
        return jsonify({"error": "History item not found."}), 404
    return jsonify({"message": "Item deleted."})


@app.route("/api/learning/progress", methods=["GET", "POST"])
@api_login_required
def api_learning_progress(user):
    if request.method == "GET":
        return jsonify({"progress": db.get_learning_progress(user["id"])})

    data, err = parse_json_object()
    if err:
        return err

    try:
        sign_key = _get_str_field(data, "sign_key").upper()
        category = (_get_str_field(data, "category", default="alphabet") or "alphabet").lower()
        success = _validate_bool_field(data.get("success", False), "success")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if not sign_key or len(sign_key) > 64:
        return jsonify({"error": "sign_key must be between 1 and 64 characters."}), 400
    if category not in db.ALLOWED_CATEGORIES:
        return jsonify({"error": "Invalid sign category."}), 400

    record = db.record_learning_attempt(user["id"], sign_key, category, success)
    return jsonify({"record": record})


@app.route("/api/favorites", methods=["GET"])
@api_login_required
def api_favorites_list(user):
    return jsonify({"favorites": db.get_favorite_signs(user["id"])})


@app.route("/api/favorites/toggle", methods=["POST"])
@api_login_required
def api_favorites_toggle(user):
    data, err = parse_json_object()
    if err:
        return err

    try:
        sign_key = _get_str_field(data, "sign_key").upper()
        category = (_get_str_field(data, "category", default="word") or "word").lower()
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if not sign_key or len(sign_key) > 64:
        return jsonify({"error": "sign_key must be between 1 and 64 characters."}), 400
    if category not in db.ALLOWED_CATEGORIES:
        return jsonify({"error": "Invalid sign category."}), 400

    result = db.toggle_favorite_sign(user["id"], sign_key, category)
    return jsonify(result)


@app.route("/api/custom-signs", methods=["GET", "POST"])
@api_login_required
def api_custom_signs(user):
    if request.method == "GET":
        return jsonify({"custom_signs": db.get_custom_signs(user["id"])})

    data, err = parse_json_object()
    if err:
        return err
    try:
        sign_key = _get_str_field(data, "sign_key").upper()
        label = _get_str_field(data, "label")
        feature_vector = data.get("feature_vector")
        item = db.save_custom_sign(user["id"], sign_key, label, feature_vector)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    return jsonify({"custom_sign": item}), 201


@app.route("/api/custom-signs/<path:sign_key>", methods=["DELETE"])
@api_login_required
def api_custom_sign_delete(user, sign_key):
    deleted = db.delete_custom_sign(user["id"], sign_key)
    if not deleted:
        return jsonify({"error": "Custom sign not found."}), 404
    return jsonify({"deleted": True, "sign_key": sign_key.upper()})


@app.route("/api/contact", methods=["POST"])
@rate_limit("contact")
def api_contact():
    data, err = parse_json_object()
    if err:
        return err

    try:
        name = _get_str_field(data, "name")
        email = _get_str_field(data, "email")
        subject = _get_str_field(data, "subject")
        message = _get_str_field(data, "message")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if (
        not (2 <= len(name) <= 100)
        or len(email) > 254
        or not _EMAIL_RE.match(email)
        or not (2 <= len(subject) <= 150)
        or not (5 <= len(message) <= 2000)
    ):
        return jsonify({"error": "Please fill in all fields with valid details."}), 400

    saved = db.save_contact_message(name, email, subject, message)
    return jsonify(
        {
            "message": "Thank you for reaching out! Your message has been received by the Silent Voice team.",
            "ticket": saved,
        }
    ), 201


# ---------------------------------------------------------------------------
# Token Service & AI Assistant Endpoints
# ---------------------------------------------------------------------------

def _get_ai_service() -> AIService:
    override = app.config.get("SV_AI_SERVICE")
    if override is not None:
        return override
    cfg = AIConfig.from_env()
    try:
        reg = db.get_active_model_config_override()
    except db.DBError:
        reg = None
    if reg:
        cfg = AIConfig(
            provider_name=cfg.provider_name,
            api_key=cfg.api_key,
            base_url=cfg.base_url,
            primary_model=reg.get("primary_model") or cfg.primary_model,
            fallback_model=reg.get("fallback_model") or cfg.fallback_model,
            reviewer_model=reg.get("reviewer_model") if reg.get("reviewer_model") is not None else cfg.reviewer_model,
            timeout_seconds=cfg.timeout_seconds,
            max_retries=cfg.max_retries,
            max_output_tokens=cfg.max_output_tokens,
            system_prompt_override=reg.get("system_prompt_override") or "",
        )
    return AIService(config=cfg)


def _parse_admin_token_request(data: dict):
    """Validate target user (user_id or email), integer amount, and reason."""
    raw_amount = data.get("amount")
    if isinstance(raw_amount, bool) or not isinstance(raw_amount, int) or not (1 <= raw_amount <= 100000):
        return None, (jsonify({"error": "amount must be an integer between 1 and 100000."}), 400)

    try:
        reason = _get_str_field(data, "reason")
    except ValueError as exc:
        return None, (jsonify({"error": str(exc)}), 400)
    if len(reason) > 200:
        return None, (jsonify({"error": "reason must be at most 200 characters."}), 400)

    target_user = None
    if "user_id" in data and data["user_id"] is not None:
        uid = data["user_id"]
        if isinstance(uid, bool) or not isinstance(uid, int) or uid <= 0:
            return None, (jsonify({"error": "user_id must be a positive integer."}), 400)
        target_user = db.get_user_by_id(uid)
    elif "email" in data and data["email"] is not None:
        try:
            email = _get_str_field(data, "email").lower()
        except ValueError as exc:
            return None, (jsonify({"error": str(exc)}), 400)
        if not email or len(email) > 254:
            return None, (jsonify({"error": "Valid email is required."}), 400)
        target_user = db.get_user_by_email(email)
    else:
        return None, (jsonify({"error": "Either user_id or email is required."}), 400)

    if not target_user:
        return None, (jsonify({"error": "Target user not found."}), 404)

    return (target_user["id"], raw_amount, reason), None


@app.route("/api/tokens/balance")
@api_login_required
def api_tokens_balance(user):
    summary = db.get_token_balance(user["id"])
    summary["is_admin"] = bool(user.get("is_admin"))
    return jsonify(summary)


@app.route("/api/tokens/history")
@api_login_required
def api_tokens_history(user):
    raw_limit = request.args.get("limit", "50").strip()
    try:
        limit = int(raw_limit)
    except ValueError:
        return jsonify({"error": "limit must be an integer."}), 400
    if not (1 <= limit <= 100):
        return jsonify({"error": "limit must be between 1 and 100."}), 400
    return jsonify(db.get_token_history(user["id"], limit=limit))


@app.route("/api/tokens/grant", methods=["POST"])
@api_login_required
@api_admin_required
def api_tokens_grant(user):
    data, err = parse_json_object()
    if err:
        return err
    parsed, p_err = _parse_admin_token_request(data)
    if p_err:
        return p_err
    target_id, amount, reason = parsed
    try:
        res = db.grant_tokens(target_id, user["id"], amount, reason)
    except (ValueError, LookupError) as exc:
        return jsonify({"error": str(exc)}), 400
    return jsonify(res)


@app.route("/api/tokens/revoke", methods=["POST"])
@api_login_required
@api_admin_required
def api_tokens_revoke(user):
    data, err = parse_json_object()
    if err:
        return err
    parsed, p_err = _parse_admin_token_request(data)
    if p_err:
        return p_err
    target_id, amount, reason = parsed
    try:
        res = db.revoke_tokens(target_id, user["id"], amount, reason)
    except (ValueError, LookupError) as exc:
        return jsonify({"error": str(exc)}), 400
    return jsonify(res)


@app.route("/api/ai/ask", methods=["POST"])
@api_login_required
def api_ai_ask(user):
    data, err = parse_json_object()
    if err:
        return err
    try:
        query = _get_str_field(data, "query")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    if not (1 <= len(query) <= 500):
        return jsonify({"error": "query must be between 1 and 500 characters."}), 400

    service = _get_ai_service()
    try:
        result = service.ask(user["id"], query)
        return jsonify(result)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except db.InsufficientTokensError as exc:
        return jsonify({"error": str(exc), "code": "out_of_tokens"}), 402
    except db.TokenCapError as exc:
        return jsonify({"error": str(exc), "code": "daily_cap_reached"}), 429
    except db.TokenLimitError as exc:
        return jsonify({"error": str(exc), "code": "per_request_limit"}), 400
    except AITimeoutError:
        return jsonify({"error": "AI provider timed out. Reserved tokens were refunded.", "code": "ai_timeout"}), 504
    except AIError:
        return jsonify({"error": "AI provider failed. Reserved tokens were refunded.", "code": "ai_provider_error"}), 502


@app.route("/api/ai/stream", methods=["POST"])
@api_login_required
def api_ai_stream(user):
    data, err = parse_json_object()
    if err:
        return err
    try:
        query = _get_str_field(data, "query")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    if not (1 <= len(query) <= 500):
        return jsonify({"error": "query must be between 1 and 500 characters."}), 400

    service = _get_ai_service()
    gen = service.stream_ask(user["id"], query)
    return _stream_sse_response(gen)


def _stream_sse_response(gen, on_done=None):
    """Consume an AIService stream generator into an SSE Response with proper HTTP error codes on preflight failures."""
    try:
        first_event = next(gen, None)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except db.InsufficientTokensError as exc:
        return jsonify({"error": str(exc), "code": "out_of_tokens"}), 402
    except db.TokenCapError as exc:
        return jsonify({"error": str(exc), "code": "daily_cap_reached"}), 429
    except db.TokenLimitError as exc:
        return jsonify({"error": str(exc), "code": "per_request_limit"}), 400
    except AITimeoutError:
        return jsonify({"error": "AI provider timed out. Reserved tokens were refunded.", "code": "ai_timeout"}), 504
    except AIError:
        return jsonify({"error": "AI provider failed. Reserved tokens were refunded.", "code": "ai_provider_error"}), 502

    def event_stream():
        try:
            if first_event is not None:
                if on_done and first_event.get("event") == "done":
                    on_done(first_event)
                yield f"data: {json.dumps(first_event)}\n\n"
            for event in gen:
                if on_done and event.get("event") == "done":
                    on_done(event)
                yield f"data: {json.dumps(event)}\n\n"
        except AITimeoutError:
            yield f"data: {json.dumps({'event': 'error', 'code': 'ai_timeout', 'error': 'AI stream timed out. Reserved tokens were refunded.'})}\n\n"
        except AIError:
            yield f"data: {json.dumps({'event': 'error', 'code': 'ai_provider_error', 'error': 'AI stream failed. Reserved tokens were refunded.'})}\n\n"
        finally:
            gen.close()

    resp = Response(stream_with_context(event_stream()), mimetype="text/event-stream")
    resp.headers["Cache-Control"] = "no-cache"
    resp.headers["X-Accel-Buffering"] = "no"
    return resp


@app.route("/api/assistant/history", methods=["GET", "DELETE"])
@api_login_required
def api_assistant_history(user):
    if request.method == "DELETE":
        db.clear_assistant_messages(user["id"])
        return jsonify({"message": "Assistant conversation cleared."})

    raw_limit = request.args.get("limit", "50").strip()
    try:
        limit = int(raw_limit)
    except ValueError:
        return jsonify({"error": "limit must be an integer."}), 400
    if not (1 <= limit <= 100):
        return jsonify({"error": "limit must be between 1 and 100."}), 400
    return jsonify({"messages": db.get_assistant_messages(user["id"], limit=limit)})


@app.route("/api/assistant/chat", methods=["POST"])
@api_login_required
@rate_limit("assistant_chat")
def api_assistant_chat(user):
    data, err = parse_json_object()
    if err:
        return err

    try:
        query = _get_str_field(data, "query")
        raw_page = _get_str_field(data, "page").lower()
        want_stream = _validate_bool_field(data.get("stream", True), "stream")
        raw_lang = _get_str_field(data, "sign_language", default="").upper()
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if not (1 <= len(query) <= 500):
        return jsonify({"error": "query must be between 1 and 500 characters."}), 400
    if len(raw_page) > 64:
        return jsonify({"error": "page is too long."}), 400
    if raw_lang and raw_lang not in SIGN_LANGUAGES:
        return jsonify({"error": f"sign_language must be one of {SIGN_LANGUAGES}."}), 400
    page = raw_page if raw_page in ALLOWED_PAGE_ROUTES else ""
    req_lang = raw_lang or None

    service = _get_ai_service()
    if not want_stream:
        try:
            result = service.ask(user["id"], query, page=page, sign_language=req_lang)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        except db.InsufficientTokensError as exc:
            return jsonify({"error": str(exc), "code": "out_of_tokens"}), 402
        except db.TokenCapError as exc:
            return jsonify({"error": str(exc), "code": "daily_cap_reached"}), 429
        except db.TokenLimitError as exc:
            return jsonify({"error": str(exc), "code": "per_request_limit"}), 400
        except AITimeoutError:
            return jsonify({"error": "AI provider timed out. Reserved tokens were refunded.", "code": "ai_timeout"}), 504
        except AIError:
            return jsonify({"error": "AI provider failed. Reserved tokens were refunded.", "code": "ai_provider_error"}), 502

        safe_actions = sanitize_actions(result.get("actions") or [], sign_language=result.get("sign_language"))
        result["actions"] = safe_actions
        db.add_assistant_message(user["id"], "user", query, page=page)
        db.add_assistant_message(
            user["id"],
            "assistant",
            result["answer"],
            page=page,
            actions=safe_actions,
            model_used=result.get("model_used", ""),
        )
        return jsonify(result)

    gen = service.stream_ask(user["id"], query, page=page, sign_language=req_lang)

    def _persist_turn(done_evt):
        safe_actions = sanitize_actions(done_evt.get("actions") or [], sign_language=done_evt.get("sign_language"))
        done_evt["actions"] = safe_actions
        db.add_assistant_message(user["id"], "user", query, page=page)
        db.add_assistant_message(
            user["id"],
            "assistant",
            done_evt.get("answer") or "",
            page=page,
            actions=safe_actions,
            model_used=done_evt.get("model_used", ""),
        )

    return _stream_sse_response(gen, on_done=_persist_turn)


# ---------------------------------------------------------------------------
# Video Studio Endpoints (Estimate, Reserve/Confirm, Generate, Cancel/Refund, History)
# ---------------------------------------------------------------------------

def _parse_video_settings(data: dict) -> tuple[dict, object]:
    try:
        sign_language = (_get_str_field(data, "sign_language", default="ASL") or "ASL").upper()
        allow_fingerspell = _validate_bool_field(data.get("allow_fingerspell", True), "allow_fingerspell")
        include_captions = _validate_bool_field(data.get("include_captions", True), "include_captions")
        include_audio = _validate_bool_field(data.get("include_audio", False), "include_audio")
        preferred_format = (_get_str_field(data, "preferred_format", default="webm") or "webm").lower()
    except ValueError as exc:
        return None, (jsonify({"error": str(exc)}), 400)

    if sign_language not in SIGN_LANGUAGES:
        return None, (jsonify({"error": f"sign_language must be one of {SIGN_LANGUAGES}."}), 400)
    if preferred_format not in ("webm", "mp4"):
        return None, (jsonify({"error": "preferred_format must be 'webm' or 'mp4'."}), 400)

    raw_speed = data.get("speed", 1.0)
    if isinstance(raw_speed, bool) or not isinstance(raw_speed, (int, float)):
        return None, (jsonify({"error": "speed must be a number."}), 400)
    speed = float(raw_speed)
    if not math.isfinite(speed) or not (0.5 <= speed <= 1.5):
        return None, (jsonify({"error": "speed must be between 0.5 and 1.5."}), 400)

    return {
        "sign_language": sign_language,
        "allow_fingerspell": allow_fingerspell,
        "include_captions": include_captions,
        "include_audio": include_audio,
        "preferred_format": preferred_format,
        "speed": speed,
    }, None


def _analyze_plan_verification(sign_plan: dict) -> tuple[list, bool, list]:
    sign_keys = []
    unverified_keys = []
    for tok in sign_plan.get("tokens", []):
        sk = tok.get("sign_key")
        if sk:
            sign_keys.append(sk)
            if tok.get("verification_status") != "verified" and sk not in unverified_keys:
                unverified_keys.append(sk)
    return sign_keys, len(unverified_keys) > 0, unverified_keys


@app.route("/api/video-studio/estimate", methods=["POST"])
@api_login_required
def api_video_studio_estimate(user):
    data, err = parse_json_object()
    if err:
        return err
    vcfg = db.get_video_studio_config()
    try:
        prompt = _get_str_field(data, "prompt")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if not (1 <= len(prompt) <= vcfg["max_prompt_chars"]):
        return jsonify({"error": f"prompt must be between 1 and {vcfg['max_prompt_chars']} characters."}), 400

    settings, s_err = _parse_video_settings(data)
    if s_err:
        return s_err

    service = _get_ai_service()
    retrieval = retrieve_context(prompt, max_items=10, page="video_studio", sign_language=settings["sign_language"])
    est_tokens = service.estimate_video_script_tokens(prompt, retrieval)
    wallet = db.get_token_balance(user["id"])
    used_today = db.count_user_videos_today(user["id"])

    return jsonify({
        "prompt": prompt,
        "sign_language": settings["sign_language"],
        "estimated_tokens": est_tokens,
        "balance": wallet["balance"],
        "user_daily_spent": wallet["user_daily_spent"],
        "user_daily_cap": wallet["user_daily_cap"],
        "videos_used_today": used_today,
        "daily_video_limit": vcfg["daily_video_limit"],
        "max_script_words": vcfg["max_script_words"],
        "max_duration_seconds": vcfg["max_duration_seconds"],
        "can_afford": wallet["balance"] >= est_tokens and wallet["user_daily_remaining"] >= est_tokens and wallet["global_daily_remaining"] >= est_tokens,
        "within_daily_limit": used_today < vcfg["daily_video_limit"],
    })


@app.route("/api/video-studio/reserve", methods=["POST"])
@api_login_required
@rate_limit("video_studio")
def api_video_studio_reserve(user):
    data, err = parse_json_object()
    if err:
        return err
    vcfg = db.get_video_studio_config()
    try:
        prompt = _get_str_field(data, "prompt")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if not (1 <= len(prompt) <= vcfg["max_prompt_chars"]):
        return jsonify({"error": f"prompt must be between 1 and {vcfg['max_prompt_chars']} characters."}), 400

    settings, s_err = _parse_video_settings(data)
    if s_err:
        return s_err

    if data.get("confirmed") is not True:
        return jsonify({"error": "Token confirmation is required before reserving Video Studio tokens."}), 400

    used_today = db.count_user_videos_today(user["id"])
    if used_today >= vcfg["daily_video_limit"]:
        return jsonify({
            "error": f"Daily video limit ({vcfg['daily_video_limit']}) reached. Saved videos remain available in Video History.",
            "code": "video_daily_limit",
        }), 429

    service = _get_ai_service()
    retrieval = retrieve_context(prompt, max_items=10, page="video_studio", sign_language=settings["sign_language"])
    est_tokens = service.estimate_video_script_tokens(prompt, retrieval)
    req_id = uuid.uuid4().hex

    try:
        wallet = db.reserve_tokens(user["id"], est_tokens, req_id, note="video_studio_reserve")
    except db.InsufficientTokensError as exc:
        return jsonify({"error": str(exc), "code": "out_of_tokens"}), 402
    except db.TokenCapError as exc:
        return jsonify({"error": str(exc), "code": "daily_cap_reached"}), 429
    except db.TokenLimitError as exc:
        return jsonify({"error": str(exc), "code": "per_request_limit"}), 400

    project = db.create_video_project(
        user["id"],
        req_id,
        prompt,
        sign_language=settings["sign_language"],
        include_captions=settings["include_captions"],
        include_audio=settings["include_audio"],
        preferred_format=settings["preferred_format"],
        speed=settings["speed"],
        reserved_tokens=est_tokens,
        charged_tokens=0,
        status="reserved",
    )
    return jsonify({
        "request_id": req_id,
        "project_id": project["id"],
        "estimated_tokens": est_tokens,
        "balance": wallet["balance"],
        "status": "reserved",
    })


@app.route("/api/video-studio/generate", methods=["POST"])
@api_login_required
@rate_limit("video_studio")
def api_video_studio_generate(user):
    data, err = parse_json_object()
    if err:
        return err
    vcfg = db.get_video_studio_config()
    try:
        prompt = _get_str_field(data, "prompt")
        req_id = _get_str_field(data, "request_id", default="")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if not (1 <= len(prompt) <= vcfg["max_prompt_chars"]):
        return jsonify({"error": f"prompt must be between 1 and {vcfg['max_prompt_chars']} characters."}), 400

    settings, s_err = _parse_video_settings(data)
    if s_err:
        return s_err

    used_today = db.count_user_videos_today(user["id"])
    if used_today >= vcfg["daily_video_limit"]:
        return jsonify({
            "error": f"Daily video limit ({vcfg['daily_video_limit']}) reached. Saved videos remain available in Video History.",
            "code": "video_daily_limit",
        }), 429

    existing_job = db.get_video_project_by_request(user["id"], req_id) if req_id else None
    already_reserved = bool(existing_job and existing_job["status"] == "reserved")
    if existing_job and existing_job["status"] == "cancelled":
        return jsonify({"error": "This video job was already cancelled and refunded."}), 409

    if not already_reserved and data.get("confirmed") is not True:
        return jsonify({"error": "Explicit token cost confirmation is required before generating."}), 400

    service = _get_ai_service()
    active_req_id = existing_job["request_id"] if already_reserved else uuid.uuid4().hex
    try:
        result = service.generate_video_script(
            user["id"],
            prompt,
            sign_language=settings["sign_language"],
            allow_fingerspell=settings["allow_fingerspell"],
            max_words=vcfg["max_script_words"],
            request_id=active_req_id,
            reserved_tokens=existing_job["reserved_tokens"] if already_reserved else None,
            already_reserved=already_reserved,
        )
    except ValueError as exc:
        if already_reserved:
            db.update_video_project(user["id"], existing_job["id"], {"status": "failed"})
        return jsonify({"error": str(exc)}), 400
    except db.InsufficientTokensError as exc:
        return jsonify({"error": str(exc), "code": "out_of_tokens"}), 402
    except db.TokenCapError as exc:
        return jsonify({"error": str(exc), "code": "daily_cap_reached"}), 429
    except db.TokenLimitError as exc:
        return jsonify({"error": str(exc), "code": "per_request_limit"}), 400
    except AITimeoutError:
        if already_reserved:
            db.update_video_project(user["id"], existing_job["id"], {"status": "failed"})
        return jsonify({"error": "AI provider timed out. Reserved tokens were refunded.", "code": "ai_timeout"}), 504
    except AIError:
        if already_reserved:
            db.update_video_project(user["id"], existing_job["id"], {"status": "failed"})
        return jsonify({"error": "AI provider failed. Reserved tokens were refunded.", "code": "ai_provider_error"}), 502

    if already_reserved:
        project = db.update_video_project(
            user["id"],
            existing_job["id"],
            {
                "script_text": result["script_text"],
                "sign_language": result["sign_language"],
                "sign_keys": result["sign_keys"],
                "sign_plan": result["sign_plan"],
                "has_unverified_signs": result["has_unverified_signs"],
                "unverified_keys": result["unverified_keys"],
                "include_captions": settings["include_captions"],
                "include_audio": settings["include_audio"],
                "preferred_format": settings["preferred_format"],
                "speed": settings["speed"],
                "charged_tokens": result["usage_tokens"],
                "status": "ready",
            },
        )
    else:
        project = db.create_video_project(
            user["id"],
            active_req_id,
            prompt,
            script_text=result["script_text"],
            sign_language=result["sign_language"],
            sign_keys=result["sign_keys"],
            sign_plan=result["sign_plan"],
            has_unverified_signs=result["has_unverified_signs"],
            unverified_keys=result["unverified_keys"],
            include_captions=settings["include_captions"],
            include_audio=settings["include_audio"],
            preferred_format=settings["preferred_format"],
            speed=settings["speed"],
            reserved_tokens=result["reserved_tokens"],
            charged_tokens=result["usage_tokens"],
            status="ready",
        )

    result["project"] = project
    result["videos_used_today"] = db.count_user_videos_today(user["id"])
    result["daily_video_limit"] = vcfg["daily_video_limit"]
    result["max_script_words"] = vcfg["max_script_words"]
    result["max_duration_seconds"] = vcfg["max_duration_seconds"]
    return jsonify(result)


@app.route("/api/video-studio/cancel", methods=["POST"])
@api_login_required
def api_video_studio_cancel(user):
    data, err = parse_json_object()
    if err:
        return err
    try:
        req_id = _get_str_field(data, "request_id")
        reason = _get_str_field(data, "reason", default="video_cancelled") or "video_cancelled"
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    if not req_id:
        return jsonify({"error": "request_id is required."}), 400

    try:
        res = db.cancel_video_project_and_refund(user["id"], req_id, reason=reason[:120])
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    return jsonify({
        "refunded": res["refunded"],
        "project": res["project"],
        "balance": res["wallet"]["balance"],
        "user_daily_spent": res["wallet"]["user_daily_spent"],
    })


@app.route("/api/video-studio/history", methods=["GET", "POST"])
@api_login_required
def api_video_studio_history(user):
    vcfg = db.get_video_studio_config()
    if request.method == "GET":
        projects = db.list_video_projects(user["id"], limit=30)
        return jsonify({
            "projects": projects,
            "videos_used_today": db.count_user_videos_today(user["id"]),
            "daily_video_limit": vcfg["daily_video_limit"],
            "max_script_words": vcfg["max_script_words"],
            "max_duration_seconds": vcfg["max_duration_seconds"],
        })

    data, err = parse_json_object()
    if err:
        return err
    try:
        script_text = _get_str_field(data, "script_text")
        prompt = _get_str_field(data, "prompt", default="") or script_text[:120]
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if not script_text:
        return jsonify({"error": "script_text is required."}), 400
    words = script_text.split()
    if len(words) > vcfg["max_script_words"]:
        return jsonify({"error": f"Script exceeds maximum length of {vcfg['max_script_words']} words."}), 400

    settings, s_err = _parse_video_settings(data)
    if s_err:
        return s_err

    reviews_map = db.get_sign_reviews()
    sign_plan = plan_text_to_signs(
        script_text,
        sign_language=settings["sign_language"],
        allow_fingerspell=settings["allow_fingerspell"],
        reviews_map=reviews_map,
    )
    sign_keys, has_unverified, unverified_keys = _analyze_plan_verification(sign_plan)

    project_id = data.get("project_id")
    if project_id is not None:
        if isinstance(project_id, bool) or not isinstance(project_id, int):
            return jsonify({"error": "project_id must be an integer."}), 400
        existing = db.get_video_project(user["id"], project_id)
        if not existing:
            return jsonify({"error": "Video project not found."}), 404
        updated = db.update_video_project(
            user["id"],
            project_id,
            {
                "script_text": script_text,
                "sign_language": settings["sign_language"],
                "sign_keys": sign_keys,
                "sign_plan": sign_plan,
                "has_unverified_signs": has_unverified,
                "unverified_keys": unverified_keys,
                "include_captions": settings["include_captions"],
                "include_audio": settings["include_audio"],
                "preferred_format": settings["preferred_format"],
                "speed": settings["speed"],
            },
        )
        return jsonify({"project": updated})

    if db.count_user_videos_today(user["id"]) >= vcfg["daily_video_limit"]:
        return jsonify({
            "error": f"Daily video limit ({vcfg['daily_video_limit']}) reached.",
            "code": "video_daily_limit",
        }), 429

    created = db.create_video_project(
        user["id"],
        uuid.uuid4().hex,
        prompt[:vcfg["max_prompt_chars"]],
        script_text=script_text,
        sign_language=settings["sign_language"],
        sign_keys=sign_keys,
        sign_plan=sign_plan,
        has_unverified_signs=has_unverified,
        unverified_keys=unverified_keys,
        include_captions=settings["include_captions"],
        include_audio=settings["include_audio"],
        preferred_format=settings["preferred_format"],
        speed=settings["speed"],
        reserved_tokens=0,
        charged_tokens=0,
        status="ready",
    )
    return jsonify({"project": created}), 201


@app.route("/api/video-studio/history/<int:project_id>", methods=["GET", "DELETE"])
@api_login_required
def api_video_studio_project_detail(user, project_id):
    if request.method == "DELETE":
        ok = db.delete_video_project(user["id"], project_id)
        if not ok:
            return jsonify({"error": "Video project not found."}), 404
        return jsonify({"message": "Video project deleted."})
    proj = db.get_video_project(user["id"], project_id)
    if not proj:
        return jsonify({"error": "Video project not found."}), 404
    return jsonify({"project": proj})


# ---------------------------------------------------------------------------
# Improvement Loop: Feedback, Consent, Admin Approval Queue, Rollback & Eval Gate
# ---------------------------------------------------------------------------

@app.route("/api/feedback", methods=["POST"])
@rate_limit("contact")
def api_submit_feedback():
    data, err = parse_json_object()
    if err:
        return err
    user = get_logged_in_user()
    try:
        target_type = _get_str_field(data, "target_type", default="assistant_reply").lower()
        rating = _get_str_field(data, "rating", default="").lower()
        target_ref = _get_str_field(data, "target_ref", default="")
        sign_key = _get_str_field(data, "sign_key", default="")
        sign_language = _get_str_field(data, "sign_language", default="ASL").upper()
        source_text = _get_str_field(data, "source_text", default="")
        comment = _get_str_field(data, "comment", default="")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    try:
        saved = db.add_feedback_report(
            user_id=user["id"] if user else None,
            target_type=target_type,
            rating=rating,
            target_ref=target_ref,
            sign_key=sign_key,
            sign_language=sign_language,
            source_text=source_text,
            comment=comment,
        )
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    return jsonify({"report": saved, "message": "Feedback recorded cleanly."}), 201


@app.route("/api/improvements/consent", methods=["GET", "POST"])
@api_login_required
def api_improvement_consent(user):
    if request.method == "GET":
        return jsonify({"consent": bool(user.get("ai_improvement_consent"))})
    data, err = parse_json_object()
    if err:
        return err
    try:
        consent_val = _validate_bool_field(data.get("consent", False), "consent")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    updated = db.set_user_improvement_consent(user["id"], consent_val)
    return jsonify({"consent": bool(updated["ai_improvement_consent"]), "user": updated})


@app.route("/admin/improvements")
def admin_improvements_page():
    user = get_logged_in_user()
    if not user:
        return redirect(url_for("auth_page"))
    if not user.get("is_admin"):
        return jsonify({"error": "Admin privileges required."}), 403
    return render_template("admin_improvements.html", active_page="admin_improvements")


@app.route("/api/admin/improvements/overview")
@api_login_required
@api_admin_required
def api_admin_improvements_overview(user):
    return jsonify(
        {
            "consenting_users": db.count_consenting_users(),
            "feedback_summary": db.get_feedback_summary(),
            "feedback_reports": db.list_feedback_reports(limit=30),
            "suggestions": db.list_improvement_suggestions(limit=50),
            "active_snapshot": db.get_active_knowledge_snapshot(),
            "versions": db.list_knowledge_versions(limit=30),
            "eval_runs": db.list_eval_runs(limit=20),
            "active_model_override": db.get_active_model_config_override(),
            "provider_terms": PROVIDER_TERMS_REGISTRY,
        }
    )


@app.route("/api/admin/improvements/score-chats", methods=["POST"])
@api_login_required
@api_admin_required
def api_admin_score_chats(user):
    data, err = parse_json_object()
    if err:
        return err
    raw_limit = data.get("sample_limit", 12)
    if isinstance(raw_limit, bool) or not isinstance(raw_limit, int) or not (1 <= raw_limit <= 50):
        return jsonify({"error": "sample_limit must be an integer between 1 and 50."}), 400

    service = _get_ai_service()
    try:
        res = run_reviewer_scoring_sample(
            user,
            provider=service.provider,
            config=service.config,
            sample_limit=raw_limit,
        )
    except PermissionError as exc:
        return jsonify({"error": str(exc)}), 403
    except AIError as exc:
        return jsonify({"error": str(exc)}), 502
    return jsonify(res)


@app.route("/api/admin/improvements/suggestions/<int:suggestion_id>/approve", methods=["POST"])
@api_login_required
@api_admin_required
def api_admin_approve_suggestion(user, suggestion_id):
    data, err = parse_json_object()
    if err:
        return err
    try:
        note = _get_str_field(data, "review_note", default="")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    try:
        res = db.approve_improvement_suggestion(suggestion_id, user, review_note=note)
    except PermissionError as exc:
        return jsonify({"error": str(exc)}), 403
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    return jsonify(res)


@app.route("/api/admin/improvements/suggestions/<int:suggestion_id>/reject", methods=["POST"])
@api_login_required
@api_admin_required
def api_admin_reject_suggestion(user, suggestion_id):
    data, err = parse_json_object()
    if err:
        return err
    try:
        note = _get_str_field(data, "review_note", default="")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    try:
        sug = db.reject_improvement_suggestion(suggestion_id, user, review_note=note)
    except PermissionError as exc:
        return jsonify({"error": str(exc)}), 403
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    return jsonify({"suggestion": sug})


@app.route("/api/admin/improvements/rollback", methods=["POST"])
@api_login_required
@api_admin_required
def api_admin_rollback_knowledge(user):
    data, err = parse_json_object()
    if err:
        return err
    raw_ver = data.get("target_version")
    if isinstance(raw_ver, bool) or not isinstance(raw_ver, int) or raw_ver < 0:
        return jsonify({"error": "target_version must be an integer >= 0."}), 400
    try:
        reason = _get_str_field(data, "reason", default="")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    try:
        res = db.rollback_knowledge_version(raw_ver, user, reason=reason)
    except PermissionError as exc:
        return jsonify({"error": str(exc)}), 403
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    return jsonify(res)


@app.route("/api/admin/improvements/eval-gate", methods=["POST"])
@api_login_required
@api_admin_required
def api_admin_eval_gate(user):
    data, err = parse_json_object()
    if err:
        return err
    service = _get_ai_service()
    base_cfg = service.config
    try:
        candidate_tag = _get_str_field(data, "candidate_tag", default="candidate-update")[:120]
        primary_model = _get_str_field(data, "primary_model", default=base_cfg.primary_model)[:100]
        fallback_model = _get_str_field(data, "fallback_model", default=base_cfg.fallback_model)[:100]
        reviewer_model = _get_str_field(data, "reviewer_model", default=base_cfg.reviewer_model)[:100]
        system_prompt_override = _get_str_field(data, "system_prompt_override", default="")[:2000]
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    cand_cfg = AIConfig(
        provider_name=base_cfg.provider_name,
        api_key=base_cfg.api_key,
        base_url=base_cfg.base_url,
        primary_model=primary_model or base_cfg.primary_model,
        fallback_model=fallback_model,
        reviewer_model=reviewer_model,
        timeout_seconds=base_cfg.timeout_seconds,
        max_retries=base_cfg.max_retries,
        max_output_tokens=base_cfg.max_output_tokens,
        system_prompt_override=system_prompt_override,
    )
    res = evaluate_and_gate_model_or_prompt_change(
        user,
        candidate_tag=candidate_tag or "candidate-update",
        candidate_config=cand_cfg,
        candidate_provider=service.provider,
        system_prompt_override=system_prompt_override,
        baseline_config=base_cfg,
        baseline_provider=service.provider,
    )
    return jsonify(res), (409 if res.get("blocked") else 200)


@app.route("/api/admin/improvements/training-terms-check", methods=["POST"])
@api_login_required
@api_admin_required
def api_admin_training_terms_check(user):
    data, err = parse_json_object()
    if err:
        return err
    cfg = _get_ai_service().config
    try:
        provider_name = _get_str_field(data, "provider_name", default=cfg.provider_name).lower()
        written_permission_ref = _get_str_field(data, "written_permission_ref", default="")
        terms_reviewed = _validate_bool_field(data.get("terms_reviewed", False), "terms_reviewed")
        training_purpose = _get_str_field(data, "training_purpose", default="distill_model")
        license_url = _get_str_field(data, "license_url", default="")
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    res = check_provider_terms_for_training(
        provider_name,
        written_permission_ref=written_permission_ref,
        terms_reviewed=terms_reviewed,
        training_purpose=training_purpose,
        license_url=license_url,
    )
    return jsonify(res), (200 if res["allowed"] else 403)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="127.0.0.1", port=port, debug=False)
