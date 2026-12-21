"""Cross-platform production entry point for SILENT VOICE."""
import os

from waitress import serve

from app import app


if __name__ == "__main__":
    host = os.environ.get("SILENT_VOICE_HOST", "0.0.0.0").strip() or "0.0.0.0"
    port = int(os.environ.get("PORT", os.environ.get("SILENT_VOICE_PORT", "5000")))
    threads = int(os.environ.get("SILENT_VOICE_THREADS", "8"))
    url_scheme = os.environ.get("SILENT_VOICE_URL_SCHEME", "http").strip().lower()
    if url_scheme not in ("http", "https"):
        url_scheme = "http"
    serve(app, host=host, port=port, threads=threads, url_scheme=url_scheme)
