from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import json
import math
import os
import re
import sqlite3
import ssl
import tempfile
import threading
from urllib.parse import parse_qs, unquote, urlparse
from werkzeug.security import check_password_hash, generate_password_hash

from ai.privacy import scrub_personal_details

try:
    import pg8000.dbapi as _pg8000
except ImportError:
    _pg8000 = None

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_DB_PATH = os.path.join(BASE_DIR, "silent_voice.db")

ALLOWED_ROLES = ("deaf", "hard_of_hearing", "speech_impaired", "hearing", "learner")
ALLOWED_DIRECTIONS = ("sign_to_speech", "speech_to_sign", "pictogram")
ALLOWED_CATEGORIES = ("alphabet", "number", "word", "custom")
ALLOWED_AVATAR_STYLES = ("cyber", "aurora", "sunny", "classic")

DBError = (sqlite3.Error, _pg8000.Error) if _pg8000 is not None else (sqlite3.Error,)
DBIntegrityError = (
    (sqlite3.IntegrityError, _pg8000.IntegrityError)
    if _pg8000 is not None
    else (sqlite3.IntegrityError,)
)

_token_lock = threading.RLock()
_PG_ADVISORY_LOCK_KEY = 948271

_PG_IDENTITY_COL = {
    "users": "id",
    "translation_history": "id",
    "learning_progress": "id",
    "favorite_signs": "id",
    "custom_signs": "id",
    "contact_messages": "id",
    "token_ledger": "id",
    "token_grants": "id",
    "assistant_messages": "id",
    "video_projects": "id",
    "feedback_reports": "id",
    "improvement_suggestions": "id",
    "retrieval_knowledge_versions": "version",
    "eval_runs": "id",
    "model_change_registry": "id",
}


class TokenError(Exception):
    """Base error for token wallet & cap enforcement."""


class TokenLimitError(TokenError):
    """Raised when a single request violates amount bounds or per-request maximum."""


class InsufficientTokensError(TokenError):
    """Raised when a user's token wallet lacks sufficient balance."""


class TokenCapError(TokenError):
    """Raised when a per-user or global daily token cap is exceeded."""


def _normalize_pg_url(raw_url: str) -> str:
    clean = str(raw_url or "").strip()
    if clean.startswith("postgres://"):
        return "postgresql://" + clean[len("postgres://") :]
    if clean.startswith("postgresql+"):
        rest = clean.split("://", 1)[1]
        return "postgresql://" + rest
    return clean


def get_database_url() -> str:
    """Return configured PostgreSQL/Neon connection URL unless an explicit SQLite path is forced."""
    explicit_db = os.environ.get("SILENT_VOICE_DB", "").strip()
    if explicit_db:
        lowered = explicit_db.lower()
        if lowered.startswith(("postgres://", "postgresql://", "postgresql+")):
            return _normalize_pg_url(explicit_db)
        return ""
    for var in (
        "DATABASE_URL",
        "NEON_DATABASE_URL",
        "POSTGRES_URL",
        "POSTGRES_PRISMA_URL",
        "POSTGRES_URL_NON_POOLING",
    ):
        val = os.environ.get(var, "").strip()
        if val and val.lower().startswith(("postgres://", "postgresql://", "postgresql+")):
            return _normalize_pg_url(val)
    return ""


def is_postgres() -> bool:
    return bool(get_database_url())


def get_database_backend() -> str:
    return "postgres" if is_postgres() else "sqlite"


def get_db_path() -> str:
    explicit = os.environ.get("SILENT_VOICE_DB", "").strip()
    if explicit:
        return explicit
    if os.environ.get("VERCEL") or not os.access(BASE_DIR, os.W_OK):
        return os.path.join(tempfile.gettempdir(), "silent_voice.db")
    return DEFAULT_DB_PATH


def parse_postgres_url(url: str) -> dict:
    """Parse a Neon/PostgreSQL URL into pg8000-compatible keyword arguments."""
    parsed = urlparse(_normalize_pg_url(url))
    if not parsed.hostname:
        raise ValueError("Invalid PostgreSQL connection URL: missing hostname.")
    qs = parse_qs(parsed.query or "")
    sslmode = (qs.get("sslmode") or [""])[0].strip().lower()
    if not sslmode:
        sslmode = "disable" if parsed.hostname in ("localhost", "127.0.0.1") else "require"
    ssl_context = None if sslmode == "disable" else ssl.create_default_context()
    return {
        "user": unquote(parsed.username or "postgres"),
        "password": unquote(parsed.password or ""),
        "host": parsed.hostname,
        "port": int(parsed.port or 5432),
        "database": parsed.path.lstrip("/") or "neondb",
        "ssl_context": ssl_context,
        "timeout": 15,
    }


def _sql_to_postgres(sql: str, *, has_params: bool = False) -> str:
    """Translate SQLite SQL placeholders and CURRENT_TIMESTAMP into PostgreSQL SQL."""
    out = []
    in_quote = False
    i = 0
    n = len(sql)
    ts_expr = "to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')"
    while i < n:
        ch = sql[i]
        if ch == "'":
            out.append(ch)
            if in_quote and i + 1 < n and sql[i + 1] == "'":
                out.append("'")
                i += 2
                continue
            in_quote = not in_quote
            i += 1
        elif not in_quote and ch == "?":
            out.append("%s")
            i += 1
        elif has_params and ch == "%":
            out.append("%%")
            i += 1
        elif not in_quote and sql[i : i + 17] == "CURRENT_TIMESTAMP":
            prev_ch = sql[i - 1] if i > 0 else " "
            next_ch = sql[i + 17] if i + 17 < n else " "
            if not (prev_ch.isalnum() or prev_ch == "_") and not (next_ch.isalnum() or next_ch == "_"):
                out.append(ts_expr)
                i += 17
                continue
            out.append(ch)
            i += 1
        else:
            out.append(ch)
            i += 1
    return "".join(out)


class _PgCompatCursor:
    """Wraps a PostgreSQL DB-API cursor to match sqlite3.Cursor/sqlite3.Row ergonomics."""

    def __init__(self, raw_cursor):
        self._cur = raw_cursor
        self.lastrowid = getattr(raw_cursor, "lastrowid", None)
        self.rowcount = getattr(raw_cursor, "rowcount", -1)

    @property
    def description(self):
        return self._cur.description

    def _to_dict(self, row):
        if row is None or isinstance(row, dict):
            return row
        cols = [col[0] for col in (self._cur.description or [])]
        return dict(zip(cols, row))

    def fetchone(self):
        return self._to_dict(self._cur.fetchone())

    def fetchall(self):
        rows = self._cur.fetchall() or []
        return [self._to_dict(r) for r in rows]


class _PgCompatConnection:
    """Wraps a PostgreSQL DB-API connection for unified SQLite/Postgres CRUD helpers."""

    def __init__(self, raw_conn):
        self._conn = raw_conn

    def execute(self, sql: str, params=()):
        stripped = sql.strip()
        upper = stripped.upper()
        if upper == "BEGIN IMMEDIATE" or upper == "BEGIN":
            cur = self._conn.cursor()
            cur.execute(f"SELECT pg_advisory_xact_lock({_PG_ADVISORY_LOCK_KEY})")
            return _PgCompatCursor(cur)
        if upper in ("COMMIT", "ROLLBACK"):
            getattr(self._conn, upper.lower())()
            return _PgCompatCursor(self._conn.cursor())

        param_seq = tuple(params) if params else ()
        pg_sql = _sql_to_postgres(sql, has_params=bool(param_seq))

        returning_col = None
        if (
            upper.startswith("INSERT INTO")
            and "RETURNING" not in upper
            and "DO NOTHING" not in upper
        ):
            m = re.match(r"^\s*INSERT\s+INTO\s+([a-zA-Z_][a-zA-Z0-9_]*)", sql, re.IGNORECASE)
            if m:
                tbl = m.group(1).lower()
                if tbl in _PG_IDENTITY_COL:
                    returning_col = _PG_IDENTITY_COL[tbl]
                    pg_sql = f"{pg_sql.rstrip().rstrip(';')} RETURNING {returning_col}"

        cur = self._conn.cursor()
        if param_seq:
            cur.execute(pg_sql, param_seq)
        else:
            cur.execute(pg_sql)

        compat = _PgCompatCursor(cur)
        if returning_col:
            id_row = compat.fetchone()
            if id_row is not None:
                compat.lastrowid = int(id_row[returning_col])
        return compat

    def commit(self):
        self._conn.commit()

    def rollback(self):
        self._conn.rollback()

    def close(self):
        self._conn.close()


def _connect_postgres_raw(url: str = None):
    target_url = _normalize_pg_url(url or get_database_url())
    if _pg8000 is None:
        raise RuntimeError(
            "PostgreSQL DATABASE_URL is configured, but pg8000 is not installed. Run `pip install pg8000`."
        )
    kwargs = parse_postgres_url(target_url)
    return _pg8000.connect(**kwargs)


@contextmanager
def get_connection():
    if is_postgres():
        raw_conn = _connect_postgres_raw()
        conn = _PgCompatConnection(raw_conn)
        try:
            yield conn
            conn.commit()
        except Exception:
            try:
                conn.rollback()
            except DBError:
                pass
            raise
        finally:
            conn.close()
        return

    conn = sqlite3.connect(get_db_path(), timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 30000")
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


@contextmanager
def atomic_token_transaction():
    """Acquire an atomic lock and transaction across SQLite (BEGIN IMMEDIATE) or Postgres."""
    with _token_lock:
        if is_postgres():
            raw_conn = _connect_postgres_raw()
            conn = _PgCompatConnection(raw_conn)
            try:
                conn.execute("BEGIN IMMEDIATE")
                yield conn
                conn.commit()
            except Exception:
                try:
                    conn.rollback()
                except DBError:
                    pass
                raise
            finally:
                conn.close()
            return

        conn = sqlite3.connect(get_db_path(), timeout=30.0, isolation_level=None)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA busy_timeout = 30000")
        conn.execute("BEGIN IMMEDIATE")
        try:
            yield conn
            conn.execute("COMMIT")
        except Exception:
            try:
                conn.execute("ROLLBACK")
            except sqlite3.Error:
                pass
            raise
        finally:
            conn.close()


def _init_postgres_db(conn: _PgCompatConnection) -> None:
    """Create and migrate all tables, indexes, and triggers for PostgreSQL (Neon)."""
    ts_default = "to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')"
    statements = [
        f"""
        CREATE TABLE IF NOT EXISTS users (
            id SERIAL PRIMARY KEY,
            full_name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL DEFAULT '',
            auth_provider TEXT DEFAULT 'local',
            google_sub TEXT DEFAULT '',
            role TEXT DEFAULT 'learner',
            preferred_voice TEXT DEFAULT '',
            speech_rate DOUBLE PRECISION DEFAULT 1.0,
            speech_pitch DOUBLE PRECISION DEFAULT 1.0,
            auto_speak INTEGER DEFAULT 1,
            high_contrast INTEGER DEFAULT 0,
            avatar_style TEXT DEFAULT 'cyber',
            ai_improvement_consent INTEGER DEFAULT 0,
            ai_improvement_consent_at TEXT DEFAULT '',
            is_admin INTEGER DEFAULT 0,
            created_at TEXT DEFAULT {ts_default}
        )
        """,
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider TEXT DEFAULT 'local'",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT DEFAULT ''",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_style TEXT DEFAULT 'cyber'",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS ai_improvement_consent INTEGER DEFAULT 0",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS ai_improvement_consent_at TEXT DEFAULT ''",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin INTEGER DEFAULT 0",
        f"""
        CREATE TABLE IF NOT EXISTS translation_history (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            direction TEXT NOT NULL,
            source_text TEXT NOT NULL,
            translated_text TEXT NOT NULL,
            confidence DOUBLE PRECISION DEFAULT 1.0,
            created_at TEXT DEFAULT {ts_default}
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS learning_progress (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            sign_key TEXT NOT NULL,
            category TEXT NOT NULL,
            attempts INTEGER DEFAULT 0,
            successes INTEGER DEFAULT 0,
            mastery_score INTEGER DEFAULT 0,
            completed INTEGER DEFAULT 0,
            last_practiced TEXT DEFAULT {ts_default},
            UNIQUE(user_id, sign_key)
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS favorite_signs (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            sign_key TEXT NOT NULL,
            category TEXT NOT NULL,
            created_at TEXT DEFAULT {ts_default},
            UNIQUE(user_id, sign_key)
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS custom_signs (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            sign_key TEXT NOT NULL,
            label TEXT NOT NULL,
            feature_vector_json TEXT NOT NULL,
            created_at TEXT DEFAULT {ts_default},
            updated_at TEXT DEFAULT {ts_default},
            UNIQUE(user_id, sign_key)
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS contact_messages (
            id SERIAL PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT NOT NULL,
            subject TEXT NOT NULL,
            message TEXT NOT NULL,
            created_at TEXT DEFAULT {ts_default}
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS token_wallets (
            user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            balance INTEGER NOT NULL DEFAULT 0,
            daily_free_granted_date TEXT NOT NULL DEFAULT '',
            daily_free_used INTEGER NOT NULL DEFAULT 0,
            daily_spent_date TEXT NOT NULL DEFAULT '',
            daily_spent INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT DEFAULT {ts_default}
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS token_ledger (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            delta INTEGER NOT NULL,
            balance_after INTEGER NOT NULL,
            entry_type TEXT NOT NULL,
            request_id TEXT DEFAULT '',
            note TEXT DEFAULT '',
            created_by INTEGER DEFAULT NULL,
            created_at TEXT DEFAULT {ts_default}
        )
        """,
        """
        CREATE OR REPLACE FUNCTION prevent_token_ledger_mutation() RETURNS trigger AS $$
        BEGIN
            RAISE EXCEPTION 'token_ledger is append-only';
        END;
        $$ LANGUAGE plpgsql
        """,
        "DROP TRIGGER IF EXISTS trg_token_ledger_no_update ON token_ledger",
        "CREATE TRIGGER trg_token_ledger_no_update BEFORE UPDATE ON token_ledger FOR EACH ROW EXECUTE FUNCTION prevent_token_ledger_mutation()",
        "DROP TRIGGER IF EXISTS trg_token_ledger_no_delete ON token_ledger",
        "CREATE TRIGGER trg_token_ledger_no_delete BEFORE DELETE ON token_ledger FOR EACH ROW EXECUTE FUNCTION prevent_token_ledger_mutation()",
        f"""
        CREATE TABLE IF NOT EXISTS token_grants (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            admin_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            action TEXT NOT NULL CHECK (action IN ('grant', 'revoke')),
            amount INTEGER NOT NULL,
            reason TEXT DEFAULT '',
            created_at TEXT DEFAULT {ts_default}
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS assistant_messages (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
            content TEXT NOT NULL,
            page TEXT DEFAULT '',
            actions_json TEXT DEFAULT '[]',
            model_used TEXT DEFAULT '',
            created_at TEXT DEFAULT {ts_default}
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS sign_reviews (
            sign_key TEXT PRIMARY KEY,
            verification_status TEXT NOT NULL CHECK (verification_status IN ('unverified', 'verified')),
            reference_source TEXT NOT NULL DEFAULT '',
            reviewer_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
            reviewer_name TEXT DEFAULT '',
            reviewer_type TEXT NOT NULL DEFAULT 'human',
            notes TEXT DEFAULT '',
            reviewed_at TEXT DEFAULT {ts_default}
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS video_projects (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            request_id TEXT UNIQUE NOT NULL,
            prompt TEXT NOT NULL,
            script_text TEXT DEFAULT '',
            sign_language TEXT NOT NULL DEFAULT 'ASL',
            sign_keys_json TEXT DEFAULT '[]',
            plan_json TEXT DEFAULT '{{}}',
            has_unverified_signs INTEGER NOT NULL DEFAULT 1,
            unverified_keys_json TEXT DEFAULT '[]',
            include_captions INTEGER NOT NULL DEFAULT 1,
            include_audio INTEGER NOT NULL DEFAULT 0,
            preferred_format TEXT NOT NULL DEFAULT 'webm',
            speed DOUBLE PRECISION NOT NULL DEFAULT 1.0,
            reserved_tokens INTEGER NOT NULL DEFAULT 0,
            charged_tokens INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('reserved', 'ready', 'cancelled', 'failed')),
            is_deleted INTEGER NOT NULL DEFAULT 0,
            created_date TEXT NOT NULL,
            created_at TEXT DEFAULT {ts_default},
            updated_at TEXT DEFAULT {ts_default}
        )
        """,
        "ALTER TABLE video_projects ADD COLUMN IF NOT EXISTS is_deleted INTEGER NOT NULL DEFAULT 0",
        f"""
        CREATE TABLE IF NOT EXISTS feedback_reports (
            id SERIAL PRIMARY KEY,
            user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
            target_type TEXT NOT NULL CHECK (target_type IN ('assistant_reply', 'video')),
            target_ref TEXT DEFAULT '',
            rating TEXT NOT NULL CHECK (rating IN ('up', 'down', 'wrong_sign')),
            sign_key TEXT DEFAULT '',
            sign_language TEXT DEFAULT 'ASL',
            source_text TEXT DEFAULT '',
            comment TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'resolved')),
            created_at TEXT DEFAULT {ts_default}
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS improvement_suggestions (
            id SERIAL PRIMARY KEY,
            suggestion_type TEXT NOT NULL CHECK (suggestion_type IN ('help_doc', 'phrase_mapping')),
            status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'rolled_back')),
            source_sample_id TEXT DEFAULT '',
            reviewer_model TEXT DEFAULT '',
            reviewer_score DOUBLE PRECISION DEFAULT 0.0,
            rationale TEXT DEFAULT '',
            target_key TEXT NOT NULL,
            proposed_title TEXT DEFAULT '',
            proposed_text TEXT NOT NULL,
            sign_language TEXT DEFAULT 'ASL',
            keywords_json TEXT DEFAULT '[]',
            pages_json TEXT DEFAULT '[]',
            sample_excerpt TEXT DEFAULT '',
            created_by_user_id INTEGER,
            reviewed_by_user_id INTEGER,
            review_note TEXT DEFAULT '',
            created_at TEXT DEFAULT {ts_default},
            reviewed_at TEXT DEFAULT ''
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS retrieval_knowledge_versions (
            version SERIAL PRIMARY KEY,
            action TEXT NOT NULL CHECK (action IN ('approve', 'rollback', 'baseline')),
            suggestion_id INTEGER,
            snapshot_json TEXT NOT NULL,
            summary TEXT DEFAULT '',
            actor_user_id INTEGER,
            created_at TEXT DEFAULT {ts_default}
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS eval_runs (
            id SERIAL PRIMARY KEY,
            candidate_tag TEXT NOT NULL,
            baseline_score DOUBLE PRECISION DEFAULT 0.0,
            candidate_score DOUBLE PRECISION NOT NULL,
            total_cases INTEGER NOT NULL,
            passed_cases INTEGER NOT NULL,
            blocked INTEGER NOT NULL DEFAULT 0,
            block_reason TEXT DEFAULT '',
            details_json TEXT DEFAULT '{{}}',
            actor_user_id INTEGER,
            created_at TEXT DEFAULT {ts_default}
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS model_change_registry (
            id SERIAL PRIMARY KEY,
            primary_model TEXT NOT NULL,
            fallback_model TEXT DEFAULT '',
            reviewer_model TEXT DEFAULT '',
            system_prompt_override TEXT DEFAULT '',
            eval_run_id INTEGER,
            is_active INTEGER NOT NULL DEFAULT 1,
            actor_user_id INTEGER,
            created_at TEXT DEFAULT {ts_default}
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS sign_speak_cache (
            cache_key TEXT PRIMARY KEY,
            normalized_text TEXT NOT NULL,
            sign_language TEXT NOT NULL DEFAULT 'ASL',
            model TEXT NOT NULL DEFAULT '',
            avatar TEXT NOT NULL DEFAULT '',
            job_id TEXT NOT NULL,
            file_id TEXT DEFAULT '',
            video_url TEXT DEFAULT '',
            expires_at INTEGER DEFAULT 0,
            mime_type TEXT DEFAULT 'video/mp4',
            duration_sec DOUBLE PRECISION DEFAULT 0.0,
            segments_json TEXT DEFAULT '[]',
            hit_count INTEGER NOT NULL DEFAULT 1,
            created_at TEXT DEFAULT {ts_default},
            updated_at TEXT DEFAULT {ts_default}
        )
        """,
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub_unique ON users(google_sub) WHERE google_sub IS NOT NULL AND google_sub <> ''",
        "CREATE INDEX IF NOT EXISTS idx_translation_history_user_created ON translation_history(user_id, created_at DESC)",
        "CREATE INDEX IF NOT EXISTS idx_learning_progress_user_practiced ON learning_progress(user_id, last_practiced DESC)",
        "CREATE INDEX IF NOT EXISTS idx_favorite_signs_user ON favorite_signs(user_id, sign_key)",
        "CREATE INDEX IF NOT EXISTS idx_custom_signs_user ON custom_signs(user_id, sign_key)",
        "CREATE INDEX IF NOT EXISTS idx_assistant_messages_user_created ON assistant_messages(user_id, created_at DESC)",
        "CREATE INDEX IF NOT EXISTS idx_video_projects_user_created ON video_projects(user_id, created_at DESC)",
        "CREATE INDEX IF NOT EXISTS idx_feedback_reports_status_created ON feedback_reports(status, created_at DESC)",
        "CREATE INDEX IF NOT EXISTS idx_sign_speak_cache_job_id ON sign_speak_cache(job_id)",
    ]
    for stmt in statements:
        conn.execute(stmt)


def init_db() -> None:
    if is_postgres():
        with get_connection() as conn:
            _init_postgres_db(conn)
        return

    with get_connection() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                full_name TEXT NOT NULL,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL DEFAULT '',
                auth_provider TEXT DEFAULT 'local',
                google_sub TEXT DEFAULT '',
                role TEXT DEFAULT 'learner',
                preferred_voice TEXT DEFAULT '',
                speech_rate REAL DEFAULT 1.0,
                speech_pitch REAL DEFAULT 1.0,
                auto_speak INTEGER DEFAULT 1,
                high_contrast INTEGER DEFAULT 0,
                avatar_style TEXT DEFAULT 'cyber',
                is_admin INTEGER DEFAULT 0,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS translation_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                direction TEXT NOT NULL,
                source_text TEXT NOT NULL,
                translated_text TEXT NOT NULL,
                confidence REAL DEFAULT 1.0,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS learning_progress (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                sign_key TEXT NOT NULL,
                category TEXT NOT NULL,
                attempts INTEGER DEFAULT 0,
                successes INTEGER DEFAULT 0,
                mastery_score INTEGER DEFAULT 0,
                completed INTEGER DEFAULT 0,
                last_practiced TEXT DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(user_id, sign_key),
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS favorite_signs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                sign_key TEXT NOT NULL,
                category TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(user_id, sign_key),
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS custom_signs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                sign_key TEXT NOT NULL,
                label TEXT NOT NULL,
                feature_vector_json TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(user_id, sign_key),
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS contact_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL,
                subject TEXT NOT NULL,
                message TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS token_wallets (
                user_id INTEGER PRIMARY KEY,
                balance INTEGER NOT NULL DEFAULT 0,
                daily_free_granted_date TEXT NOT NULL DEFAULT '',
                daily_free_used INTEGER NOT NULL DEFAULT 0,
                daily_spent_date TEXT NOT NULL DEFAULT '',
                daily_spent INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS token_ledger (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                delta INTEGER NOT NULL,
                balance_after INTEGER NOT NULL,
                entry_type TEXT NOT NULL,
                request_id TEXT DEFAULT '',
                note TEXT DEFAULT '',
                created_by INTEGER DEFAULT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TRIGGER IF NOT EXISTS trg_token_ledger_no_update
            BEFORE UPDATE ON token_ledger
            BEGIN
                SELECT RAISE(ABORT, 'token_ledger is append-only');
            END;

            CREATE TRIGGER IF NOT EXISTS trg_token_ledger_no_delete
            BEFORE DELETE ON token_ledger
            BEGIN
                SELECT RAISE(ABORT, 'token_ledger is append-only');
            END;

            CREATE TABLE IF NOT EXISTS token_grants (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                admin_user_id INTEGER NOT NULL,
                action TEXT NOT NULL CHECK (action IN ('grant', 'revoke')),
                amount INTEGER NOT NULL,
                reason TEXT DEFAULT '',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (admin_user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS assistant_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
                content TEXT NOT NULL,
                page TEXT DEFAULT '',
                actions_json TEXT DEFAULT '[]',
                model_used TEXT DEFAULT '',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS sign_reviews (
                sign_key TEXT PRIMARY KEY,
                verification_status TEXT NOT NULL CHECK (verification_status IN ('unverified', 'verified')),
                reference_source TEXT NOT NULL DEFAULT '',
                reviewer_user_id INTEGER,
                reviewer_name TEXT DEFAULT '',
                reviewer_type TEXT NOT NULL DEFAULT 'human',
                notes TEXT DEFAULT '',
                reviewed_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (reviewer_user_id) REFERENCES users(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS video_projects (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                request_id TEXT UNIQUE NOT NULL,
                prompt TEXT NOT NULL,
                script_text TEXT DEFAULT '',
                sign_language TEXT NOT NULL DEFAULT 'ASL',
                sign_keys_json TEXT DEFAULT '[]',
                plan_json TEXT DEFAULT '{}',
                has_unverified_signs INTEGER NOT NULL DEFAULT 1,
                unverified_keys_json TEXT DEFAULT '[]',
                include_captions INTEGER NOT NULL DEFAULT 1,
                include_audio INTEGER NOT NULL DEFAULT 0,
                preferred_format TEXT NOT NULL DEFAULT 'webm',
                speed REAL NOT NULL DEFAULT 1.0,
                reserved_tokens INTEGER NOT NULL DEFAULT 0,
                charged_tokens INTEGER NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('reserved', 'ready', 'cancelled', 'failed')),
                is_deleted INTEGER NOT NULL DEFAULT 0,
                created_date TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS feedback_reports (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                target_type TEXT NOT NULL CHECK (target_type IN ('assistant_reply', 'video')),
                target_ref TEXT DEFAULT '',
                rating TEXT NOT NULL CHECK (rating IN ('up', 'down', 'wrong_sign')),
                sign_key TEXT DEFAULT '',
                sign_language TEXT DEFAULT 'ASL',
                source_text TEXT DEFAULT '',
                comment TEXT DEFAULT '',
                status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'resolved')),
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS improvement_suggestions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                suggestion_type TEXT NOT NULL CHECK (suggestion_type IN ('help_doc', 'phrase_mapping')),
                status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'rolled_back')),
                source_sample_id TEXT DEFAULT '',
                reviewer_model TEXT DEFAULT '',
                reviewer_score REAL DEFAULT 0.0,
                rationale TEXT DEFAULT '',
                target_key TEXT NOT NULL,
                proposed_title TEXT DEFAULT '',
                proposed_text TEXT NOT NULL,
                sign_language TEXT DEFAULT 'ASL',
                keywords_json TEXT DEFAULT '[]',
                pages_json TEXT DEFAULT '[]',
                sample_excerpt TEXT DEFAULT '',
                created_by_user_id INTEGER,
                reviewed_by_user_id INTEGER,
                review_note TEXT DEFAULT '',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                reviewed_at TEXT DEFAULT ''
            );

            CREATE TABLE IF NOT EXISTS retrieval_knowledge_versions (
                version INTEGER PRIMARY KEY AUTOINCREMENT,
                action TEXT NOT NULL CHECK (action IN ('approve', 'rollback', 'baseline')),
                suggestion_id INTEGER,
                snapshot_json TEXT NOT NULL,
                summary TEXT DEFAULT '',
                actor_user_id INTEGER,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS eval_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                candidate_tag TEXT NOT NULL,
                baseline_score REAL DEFAULT 0.0,
                candidate_score REAL NOT NULL,
                total_cases INTEGER NOT NULL,
                passed_cases INTEGER NOT NULL,
                blocked INTEGER NOT NULL DEFAULT 0,
                block_reason TEXT DEFAULT '',
                details_json TEXT DEFAULT '{}',
                actor_user_id INTEGER,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS model_change_registry (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                primary_model TEXT NOT NULL,
                fallback_model TEXT DEFAULT '',
                reviewer_model TEXT DEFAULT '',
                system_prompt_override TEXT DEFAULT '',
                eval_run_id INTEGER,
                is_active INTEGER NOT NULL DEFAULT 1,
                actor_user_id INTEGER,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS sign_speak_cache (
                cache_key TEXT PRIMARY KEY,
                normalized_text TEXT NOT NULL,
                sign_language TEXT NOT NULL DEFAULT 'ASL',
                model TEXT NOT NULL DEFAULT '',
                avatar TEXT NOT NULL DEFAULT '',
                job_id TEXT NOT NULL,
                file_id TEXT DEFAULT '',
                video_url TEXT DEFAULT '',
                expires_at INTEGER DEFAULT 0,
                mime_type TEXT DEFAULT 'video/mp4',
                duration_sec REAL DEFAULT 0.0,
                segments_json TEXT DEFAULT '[]',
                hit_count INTEGER NOT NULL DEFAULT 1,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE INDEX IF NOT EXISTS idx_translation_history_user_created
                ON translation_history(user_id, created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_learning_progress_user_practiced
                ON learning_progress(user_id, last_practiced DESC);
            CREATE INDEX IF NOT EXISTS idx_favorite_signs_user
                ON favorite_signs(user_id, sign_key);
            CREATE INDEX IF NOT EXISTS idx_custom_signs_user
                ON custom_signs(user_id, sign_key);
            CREATE INDEX IF NOT EXISTS idx_assistant_messages_user_created
                ON assistant_messages(user_id, created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_video_projects_user_created
                ON video_projects(user_id, created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_feedback_reports_status_created
                ON feedback_reports(status, created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_sign_speak_cache_job_id
                ON sign_speak_cache(job_id);
            """
        )
        # Non-destructive migration for pre-existing users tables without newer columns
        cols = {row["name"] for row in conn.execute("PRAGMA table_info(users)").fetchall()}
        if "is_admin" not in cols:
            conn.execute("ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0")
        if "avatar_style" not in cols:
            conn.execute("ALTER TABLE users ADD COLUMN avatar_style TEXT DEFAULT 'cyber'")
        if "ai_improvement_consent" not in cols:
            conn.execute("ALTER TABLE users ADD COLUMN ai_improvement_consent INTEGER DEFAULT 0")
        if "ai_improvement_consent_at" not in cols:
            conn.execute("ALTER TABLE users ADD COLUMN ai_improvement_consent_at TEXT DEFAULT ''")
        if "auth_provider" not in cols:
            conn.execute("ALTER TABLE users ADD COLUMN auth_provider TEXT DEFAULT 'local'")
        if "google_sub" not in cols:
            conn.execute("ALTER TABLE users ADD COLUMN google_sub TEXT DEFAULT ''")
        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub_unique ON users(google_sub) WHERE google_sub IS NOT NULL AND google_sub <> ''"
        )
        vp_cols = {row["name"] for row in conn.execute("PRAGMA table_info(video_projects)").fetchall()}
        if "is_deleted" not in vp_cols:
            conn.execute("ALTER TABLE video_projects ADD COLUMN is_deleted INTEGER NOT NULL DEFAULT 0")


def serialize_user(row) -> dict:
    keys = set(row.keys())
    return {
        "id": row["id"],
        "full_name": row["full_name"],
        "email": row["email"],
        "role": row["role"],
        "preferred_voice": row["preferred_voice"] or "",
        "speech_rate": row["speech_rate"] if row["speech_rate"] is not None else 1.0,
        "speech_pitch": row["speech_pitch"] if row["speech_pitch"] is not None else 1.0,
        "auto_speak": bool(row["auto_speak"]),
        "high_contrast": bool(row["high_contrast"]),
        "avatar_style": (
            row["avatar_style"]
            if "avatar_style" in keys and row["avatar_style"] in ALLOWED_AVATAR_STYLES
            else "cyber"
        ),
        "auth_provider": (
            row["auth_provider"]
            if "auth_provider" in keys and row["auth_provider"]
            else "local"
        ),
        "google_linked": bool("google_sub" in keys and row["google_sub"]),
        "ai_improvement_consent": bool(row["ai_improvement_consent"]) if "ai_improvement_consent" in keys else False,
        "is_admin": bool(row["is_admin"]) if "is_admin" in keys else False,
        "created_at": row["created_at"],
    }


def _is_configured_admin_email(email: str) -> bool:
    raw = os.environ.get("SILENT_VOICE_ADMIN_EMAILS", "")
    admins = {e.strip().lower() for e in raw.split(",") if e.strip()}
    return email.strip().lower() in admins


def create_user(full_name: str, email: str, password: str, role: str = "learner") -> dict:
    if not isinstance(full_name, str) or not isinstance(email, str) or not isinstance(password, str):
        raise ValueError("Invalid user field type.")
    if role is not None and not isinstance(role, str):
        raise ValueError("Invalid role type.")
    clean_role = (role or "").strip() or "learner"
    if clean_role not in ALLOWED_ROLES:
        raise ValueError("Invalid role.")
    clean_email = email.strip().lower()
    is_admin = 1 if _is_configured_admin_email(clean_email) else 0
    pw_hash = generate_password_hash(password)
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO users (full_name, email, password_hash, auth_provider, google_sub, role, is_admin)
            VALUES (?, ?, ?, 'local', '', ?, ?)
            """,
            (full_name.strip(), clean_email, pw_hash, clean_role, is_admin),
        )
        row = conn.execute("SELECT * FROM users WHERE id = ?", (cursor.lastrowid,)).fetchone()
        return serialize_user(row)


def authenticate_user(email: str, password: str):
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE email = ?", (email.strip().lower(),)
        ).fetchone()
        if not row or not row["password_hash"] or not check_password_hash(row["password_hash"], password):
            return None
        return serialize_user(row)


def get_user_by_google_sub(google_sub: str):
    clean_sub = str(google_sub or "").strip()
    if not clean_sub:
        return None
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE google_sub = ?", (clean_sub,)).fetchone()
        return serialize_user(row) if row else None


def create_google_user(full_name: str, email: str, google_sub: str, role: str = "learner") -> dict:
    clean_sub = str(google_sub or "").strip()
    clean_email = str(email or "").strip().lower()
    clean_name = str(full_name or "").strip()[:100]
    if not clean_sub or len(clean_sub) > 255:
        raise ValueError("Invalid Google subject identifier.")
    if not clean_email:
        raise ValueError("Verified email is required for Google Sign-In.")
    if len(clean_name) < 2:
        clean_name = clean_email.split("@", 1)[0][:100] or "Silent Voice User"
    clean_role = (role or "").strip() or "learner"
    if clean_role not in ALLOWED_ROLES:
        clean_role = "learner"
    is_admin = 1 if _is_configured_admin_email(clean_email) else 0
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO users (full_name, email, password_hash, auth_provider, google_sub, role, is_admin)
            VALUES (?, ?, '', 'google', ?, ?, ?)
            """,
            (clean_name, clean_email, clean_sub, clean_role, is_admin),
        )
        row = conn.execute("SELECT * FROM users WHERE id = ?", (cursor.lastrowid,)).fetchone()
        return serialize_user(row)


def link_google_account(user_id: int, google_sub: str) -> dict:
    clean_sub = str(google_sub or "").strip()
    if not clean_sub or len(clean_sub) > 255:
        raise ValueError("Invalid Google subject identifier.")
    with get_connection() as conn:
        existing_sub = conn.execute(
            "SELECT id FROM users WHERE google_sub = ?", (clean_sub,)
        ).fetchone()
        if existing_sub and int(existing_sub["id"]) != int(user_id):
            raise ValueError("This Google account is already linked to another Silent Voice account.")
        user_row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if not user_row:
            raise LookupError("Account not found.")
        next_provider = "local,google" if user_row["password_hash"] else "google"
        conn.execute(
            "UPDATE users SET google_sub = ?, auth_provider = ? WHERE id = ?",
            (clean_sub, next_provider, user_id),
        )
        updated = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return serialize_user(updated)


def user_has_password(user_id: int) -> bool:
    with get_connection() as conn:
        row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user_id,)).fetchone()
        return bool(row and row["password_hash"])


def get_user_by_id(user_id: int):
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return serialize_user(row) if row else None


def get_user_by_email(email: str):
    if not isinstance(email, str):
        return None
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE email = ?", (email.strip().lower(),)).fetchone()
        return serialize_user(row) if row else None


def set_user_admin(user_id: int, is_admin: bool = True):
    """Server-side only admin flag helper (never exposed via /api/profile)."""
    with get_connection() as conn:
        conn.execute("UPDATE users SET is_admin = ? WHERE id = ?", (1 if is_admin else 0, user_id))
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return serialize_user(row) if row else None


def _coerce_profile_value(key: str, val):
    """Validate and normalize a single user profile update field."""
    if key == "full_name":
        if not isinstance(val, str):
            raise ValueError("full_name must be a string.")
        cleaned = val.strip()
        if not (2 <= len(cleaned) <= 100):
            raise ValueError("full_name must be between 2 and 100 characters.")
        return cleaned
    if key == "role":
        if not isinstance(val, str) or val.strip() not in ALLOWED_ROLES:
            raise ValueError("Invalid role.")
        return val.strip()
    if key == "preferred_voice":
        if not isinstance(val, str):
            raise ValueError("preferred_voice must be a string.")
        cleaned = val.strip()
        if len(cleaned) > 150:
            raise ValueError("preferred_voice is too long.")
        return cleaned
    if key in ("speech_rate", "speech_pitch"):
        if isinstance(val, bool) or not isinstance(val, (int, float)):
            raise ValueError(f"{key} must be a number.")
        num = float(val)
        max_v = 3.0 if key == "speech_rate" else 2.0
        if not math.isfinite(num) or not (0.25 <= num <= max_v):
            raise ValueError(f"{key} must be between 0.25 and {max_v}.")
        return num
    if key in ("auto_speak", "high_contrast", "ai_improvement_consent"):
        if isinstance(val, bool):
            return 1 if val else 0
        if isinstance(val, int) and val in (0, 1):
            return val
        raise ValueError(f"{key} must be a boolean.")
    if key == "avatar_style":
        if not isinstance(val, str) or val.strip().lower() not in ALLOWED_AVATAR_STYLES:
            raise ValueError("avatar_style must be one of cyber, aurora, sunny, classic.")
        return val.strip().lower()
    raise ValueError(f"Unsupported profile field: {key}")


def update_user_profile(user_id: int, updates: dict):
    if not isinstance(updates, dict):
        raise ValueError("updates must be a dictionary.")
    allowed_keys = (
        "full_name",
        "role",
        "preferred_voice",
        "speech_rate",
        "speech_pitch",
        "auto_speak",
        "high_contrast",
        "avatar_style",
        "ai_improvement_consent",
    )
    fields = []
    values = []
    for key in allowed_keys:
        if key in updates:
            val = _coerce_profile_value(key, updates[key])
            fields.append(f"{key} = ?")
            values.append(val)
            if key == "ai_improvement_consent":
                fields.append("ai_improvement_consent_at = ?")
                values.append(datetime.now(timezone.utc).isoformat() if val else "")
    if not fields:
        return get_user_by_id(user_id)
    values.append(user_id)
    with get_connection() as conn:
        conn.execute(f"UPDATE users SET {', '.join(fields)} WHERE id = ?", values)
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return serialize_user(row) if row else None


def add_translation_history(
    user_id: int, direction: str, source_text: str, translated_text: str, confidence: float = 1.0
) -> dict:
    if not isinstance(direction, str) or direction not in ALLOWED_DIRECTIONS:
        raise ValueError("Invalid direction.")
    if not isinstance(source_text, str) or not (1 <= len(source_text.strip()) <= 500):
        raise ValueError("Invalid source_text.")
    if not isinstance(translated_text, str) or not (1 <= len(translated_text.strip()) <= 1000):
        raise ValueError("Invalid translated_text.")
    if isinstance(confidence, bool) or not isinstance(confidence, (int, float)):
        raise ValueError("confidence must be a number.")
    conf = float(confidence)
    if not math.isfinite(conf) or not (0.0 <= conf <= 1.0):
        raise ValueError("confidence must be between 0.0 and 1.0.")
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO translation_history (user_id, direction, source_text, translated_text, confidence)
            VALUES (?, ?, ?, ?, ?)
            """,
            (user_id, direction, source_text.strip(), translated_text.strip(), conf),
        )
        row = conn.execute(
            "SELECT * FROM translation_history WHERE id = ?", (cursor.lastrowid,)
        ).fetchone()
        return dict(row)


def get_translation_history(user_id: int, limit: int = 50) -> list:
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT * FROM translation_history
            WHERE user_id = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (user_id, limit),
        ).fetchall()
        return [dict(r) for r in rows]


def delete_translation_history_item(user_id: int, item_id: int) -> bool:
    with get_connection() as conn:
        cursor = conn.execute(
            "DELETE FROM translation_history WHERE id = ? AND user_id = ?", (item_id, user_id)
        )
        return cursor.rowcount > 0


def clear_translation_history(user_id: int) -> None:
    with get_connection() as conn:
        conn.execute("DELETE FROM translation_history WHERE user_id = ?", (user_id,))


def record_learning_attempt(user_id: int, sign_key: str, category: str, success: bool) -> dict:
    with get_connection() as conn:
        existing = conn.execute(
            "SELECT * FROM learning_progress WHERE user_id = ? AND sign_key = ?",
            (user_id, sign_key),
        ).fetchone()
        if existing:
            attempts = existing["attempts"] + 1
            successes = existing["successes"] + (1 if success else 0)
            mastery = min(100, round((successes / max(attempts, 1)) * 100))
            if success and existing["mastery_score"] >= 70:
                mastery = min(100, max(mastery, existing["mastery_score"] + 10))
            completed = 1 if (success or existing["completed"]) else 0
            conn.execute(
                """
                UPDATE learning_progress
                SET attempts = ?, successes = ?, mastery_score = ?, completed = ?, last_practiced = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                (attempts, successes, mastery, completed, existing["id"]),
            )
        else:
            attempts = 1
            successes = 1 if success else 0
            mastery = 85 if success else 20
            completed = 1 if success else 0
            conn.execute(
                """
                INSERT INTO learning_progress (user_id, sign_key, category, attempts, successes, mastery_score, completed)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (user_id, sign_key, category, attempts, successes, mastery, completed),
            )
        row = conn.execute(
            "SELECT * FROM learning_progress WHERE user_id = ? AND sign_key = ?",
            (user_id, sign_key),
        ).fetchone()
        return dict(row)


def get_learning_progress(user_id: int) -> list:
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT * FROM learning_progress
            WHERE user_id = ?
            ORDER BY last_practiced DESC, id DESC
            """,
            (user_id,),
        ).fetchall()
        return [dict(r) for r in rows]


def toggle_favorite_sign(user_id: int, sign_key: str, category: str) -> dict:
    with get_connection() as conn:
        existing = conn.execute(
            "SELECT id FROM favorite_signs WHERE user_id = ? AND sign_key = ?",
            (user_id, sign_key),
        ).fetchone()
        if existing:
            conn.execute("DELETE FROM favorite_signs WHERE id = ?", (existing["id"],))
            return {"sign_key": sign_key, "favorited": False}
        conn.execute(
            "INSERT INTO favorite_signs (user_id, sign_key, category) VALUES (?, ?, ?)",
            (user_id, sign_key, category),
        )
        return {"sign_key": sign_key, "favorited": True}


def get_favorite_signs(user_id: int) -> list:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM favorite_signs WHERE user_id = ? ORDER BY id DESC", (user_id,)
        ).fetchall()
        return [dict(r) for r in rows]


def save_custom_sign(user_id: int, sign_key: str, label: str, feature_vector: list) -> dict:
    key = str(sign_key or "").strip().upper()
    name = str(label or "").strip()
    vector = feature_vector if isinstance(feature_vector, list) else []
    if not key or len(key) > 80:
        raise ValueError("sign_key must contain 1 to 80 characters.")
    if not name or len(name) > 80:
        raise ValueError("label must contain 1 to 80 characters.")
    if len(vector) not in (12, 20):
        raise ValueError("feature_vector must contain 12 or 20 values.")
    normalized = []
    for value in vector:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError("feature_vector values must be numeric.")
        number = float(value)
        if not math.isfinite(number) or number < 0 or number > 1:
            raise ValueError("feature_vector values must be finite numbers between 0 and 1.")
        normalized.append(number)
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO custom_signs (user_id, sign_key, label, feature_vector_json)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id, sign_key) DO UPDATE SET
                label = excluded.label,
                feature_vector_json = excluded.feature_vector_json,
                updated_at = CURRENT_TIMESTAMP
            """,
            (user_id, key, name, json.dumps(normalized)),
        )
        row = conn.execute(
            "SELECT * FROM custom_signs WHERE user_id = ? AND sign_key = ?", (user_id, key)
        ).fetchone()
    item = dict(row)
    item["feature_vector"] = json.loads(item.pop("feature_vector_json"))
    return item


def get_custom_signs(user_id: int) -> list:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM custom_signs WHERE user_id = ? ORDER BY id ASC", (user_id,)
        ).fetchall()
    items = []
    for row in rows:
        item = dict(row)
        try:
            item["feature_vector"] = json.loads(item.pop("feature_vector_json"))
        except (json.JSONDecodeError, TypeError):
            item["feature_vector"] = []
        items.append(item)
    return items


def delete_custom_sign(user_id: int, sign_key: str) -> bool:
    with get_connection() as conn:
        cursor = conn.execute(
            "DELETE FROM custom_signs WHERE user_id = ? AND sign_key = ?",
            (user_id, str(sign_key or "").strip().upper()),
        )
        return cursor.rowcount > 0


def save_contact_message(name: str, email: str, subject: str, message: str) -> dict:
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO contact_messages (name, email, subject, message)
            VALUES (?, ?, ?, ?)
            """,
            (name.strip(), email.strip(), subject.strip(), message.strip()),
        )
        row = conn.execute(
            "SELECT * FROM contact_messages WHERE id = ?", (cursor.lastrowid,)
        ).fetchone()
        return dict(row)


# ---------------------------------------------------------------------------
# Token System: Wallets, Append-Only Ledger, Grants, Caps & Atomic Accounting
# ---------------------------------------------------------------------------

def _int_env(name: str, default: int, min_val: int = 0) -> int:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        val = int(raw)
    except ValueError:
        return default
    return max(min_val, val)


def get_token_config() -> dict:
    """Read configurable token allowance and cap settings from environment variables."""
    return {
        "daily_free_allowance": _int_env("SV_TOKENS_DAILY_FREE", 50, 0),
        "per_request_max": _int_env("SV_TOKENS_PER_REQUEST_MAX", 25, 1),
        "user_daily_cap": _int_env("SV_TOKENS_USER_DAILY_CAP", 100, 1),
        "global_daily_cap": _int_env("SV_TOKENS_GLOBAL_DAILY_CAP", 5000, 1),
    }


def _utc_today(today: str = None) -> str:
    if today:
        return today
    return os.environ.get("SV_TOKENS_TODAY_OVERRIDE", "").strip() or datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _ensure_wallet_for_today(conn: sqlite3.Connection, user_id: int, today: str, cfg: dict) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM token_wallets WHERE user_id = ?", (user_id,)).fetchone()
    if not row:
        conn.execute(
            """
            INSERT INTO token_wallets (user_id, balance, daily_free_granted_date, daily_free_used, daily_spent_date, daily_spent)
            VALUES (?, 0, '', 0, ?, 0)
            """,
            (user_id, today),
        )
        row = conn.execute("SELECT * FROM token_wallets WHERE user_id = ?", (user_id,)).fetchone()

    balance = int(row["balance"])
    if row["daily_spent_date"] != today:
        conn.execute(
            "UPDATE token_wallets SET daily_spent_date = ?, daily_spent = 0, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?",
            (today, user_id),
        )

    if row["daily_free_granted_date"] != today:
        daily_free = cfg["daily_free_allowance"]
        if daily_free > 0 and balance < daily_free:
            topup = daily_free - balance
            new_balance = balance + topup
            conn.execute(
                """
                UPDATE token_wallets
                SET balance = ?, daily_free_granted_date = ?, daily_free_used = 0, updated_at = CURRENT_TIMESTAMP
                WHERE user_id = ?
                """,
                (new_balance, today, user_id),
            )
            conn.execute(
                """
                INSERT INTO token_ledger (user_id, delta, balance_after, entry_type, request_id, note)
                VALUES (?, ?, ?, 'daily_allowance', '', ?)
                """,
                (user_id, topup, new_balance, f"Daily free allowance ({today})"),
            )
        else:
            conn.execute(
                """
                UPDATE token_wallets
                SET daily_free_granted_date = ?, daily_free_used = 0, updated_at = CURRENT_TIMESTAMP
                WHERE user_id = ?
                """,
                (today, user_id),
            )

    return conn.execute("SELECT * FROM token_wallets WHERE user_id = ?", (user_id,)).fetchone()


def _global_daily_spent(conn: sqlite3.Connection, today: str) -> int:
    row = conn.execute(
        "SELECT COALESCE(SUM(daily_spent), 0) AS total FROM token_wallets WHERE daily_spent_date = ?",
        (today,),
    ).fetchone()
    return int(row["total"]) if row else 0


def _wallet_summary(conn: sqlite3.Connection, row: sqlite3.Row, today: str, cfg: dict) -> dict:
    user_spent = int(row["daily_spent"]) if row["daily_spent_date"] == today else 0
    global_spent = _global_daily_spent(conn, today)
    return {
        "balance": int(row["balance"]),
        "daily_free_allowance": cfg["daily_free_allowance"],
        "per_request_max": cfg["per_request_max"],
        "user_daily_cap": cfg["user_daily_cap"],
        "user_daily_spent": user_spent,
        "user_daily_remaining": max(0, cfg["user_daily_cap"] - user_spent),
        "global_daily_cap": cfg["global_daily_cap"],
        "global_daily_spent": global_spent,
        "global_daily_remaining": max(0, cfg["global_daily_cap"] - global_spent),
        "today": today,
    }


def get_token_balance(user_id: int, *, today: str = None) -> dict:
    cfg = get_token_config()
    day = _utc_today(today)
    with atomic_token_transaction() as conn:
        wallet = _ensure_wallet_for_today(conn, user_id, day, cfg)
        return _wallet_summary(conn, wallet, day, cfg)


def get_token_history(user_id: int, limit: int = 50) -> dict:
    capped = max(1, min(100, int(limit)))
    with get_connection() as conn:
        ledger_rows = conn.execute(
            """
            SELECT * FROM token_ledger
            WHERE user_id = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (user_id, capped),
        ).fetchall()
        grant_rows = conn.execute(
            """
            SELECT * FROM token_grants
            WHERE user_id = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (user_id, capped),
        ).fetchall()
        return {
            "ledger": [dict(r) for r in ledger_rows],
            "grants": [dict(r) for r in grant_rows],
        }


def reserve_tokens(user_id: int, amount: int, request_id: str, *, note: str = "ai_reserve", today: str = None) -> dict:
    cfg = get_token_config()
    day = _utc_today(today)
    if isinstance(amount, bool) or not isinstance(amount, int) or amount <= 0:
        raise TokenLimitError("Reservation amount must be a positive integer.")
    if amount > cfg["per_request_max"]:
        raise TokenLimitError(f"Requested {amount} tokens exceeds per-request maximum of {cfg['per_request_max']}.")

    with atomic_token_transaction() as conn:
        wallet = _ensure_wallet_for_today(conn, user_id, day, cfg)
        balance = int(wallet["balance"])
        user_spent = int(wallet["daily_spent"])
        global_spent = _global_daily_spent(conn, day)

        if user_spent + amount > cfg["user_daily_cap"]:
            raise TokenCapError("Daily per-user token cap reached. Try again tomorrow.")
        if global_spent + amount > cfg["global_daily_cap"]:
            raise TokenCapError("Global daily AI token cap reached. Sign lessons and pictograms remain free.")
        if balance < amount:
            raise InsufficientTokensError("Out of AI tokens. Sign lessons, pictograms, and emergency phrases remain free.")

        new_balance = balance - amount
        new_user_spent = user_spent + amount
        conn.execute(
            """
            UPDATE token_wallets
            SET balance = ?, daily_spent = ?, daily_spent_date = ?, updated_at = CURRENT_TIMESTAMP
            WHERE user_id = ?
            """,
            (new_balance, new_user_spent, day, user_id),
        )
        conn.execute(
            """
            INSERT INTO token_ledger (user_id, delta, balance_after, entry_type, request_id, note)
            VALUES (?, ?, ?, 'reserve', ?, ?)
            """,
            (user_id, -amount, new_balance, request_id, note),
        )
        updated = conn.execute("SELECT * FROM token_wallets WHERE user_id = ?", (user_id,)).fetchone()
        return _wallet_summary(conn, updated, day, cfg)


def settle_tokens(
    user_id: int,
    request_id: str,
    reserved_amount: int,
    actual_usage: int,
    *,
    note: str = "ai_settle",
    today: str = None,
) -> dict:
    cfg = get_token_config()
    day = _utc_today(today)
    actual = max(0, int(actual_usage))

    with atomic_token_transaction() as conn:
        existing_settle = conn.execute(
            """
            SELECT id FROM token_ledger
            WHERE user_id = ? AND request_id = ? AND entry_type IN ('settle_refund', 'settle_extra', 'settle_exact', 'refund')
            """,
            (user_id, request_id),
        ).fetchone()
        wallet = _ensure_wallet_for_today(conn, user_id, day, cfg)
        if existing_settle:
            summary = _wallet_summary(conn, wallet, day, cfg)
            summary["charged_tokens"] = min(reserved_amount, actual)
            return summary

        balance = int(wallet["balance"])
        user_spent = int(wallet["daily_spent"])
        global_spent = _global_daily_spent(conn, day)

        if actual <= reserved_amount:
            refund = reserved_amount - actual
            new_balance = balance + refund
            new_spent = max(0, user_spent - refund)
            if refund > 0:
                conn.execute(
                    """
                    UPDATE token_wallets
                    SET balance = ?, daily_spent = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE user_id = ?
                    """,
                    (new_balance, new_spent, user_id),
                )
            entry_type = "settle_refund" if refund > 0 else "settle_exact"
            conn.execute(
                """
                INSERT INTO token_ledger (user_id, delta, balance_after, entry_type, request_id, note)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (user_id, refund, new_balance, entry_type, request_id, note),
            )
            charged = actual
        else:
            wanted_extra = actual - reserved_amount
            user_cap_room = max(0, cfg["user_daily_cap"] - user_spent)
            global_cap_room = max(0, cfg["global_daily_cap"] - global_spent)
            extra = min(wanted_extra, balance, user_cap_room, global_cap_room)
            new_balance = balance - extra
            new_spent = user_spent + extra
            if extra > 0:
                conn.execute(
                    """
                    UPDATE token_wallets
                    SET balance = ?, daily_spent = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE user_id = ?
                    """,
                    (new_balance, new_spent, user_id),
                )
            conn.execute(
                """
                INSERT INTO token_ledger (user_id, delta, balance_after, entry_type, request_id, note)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (user_id, -extra, new_balance, "settle_extra" if extra > 0 else "settle_exact", request_id, note),
            )
            charged = reserved_amount + extra

        updated = conn.execute("SELECT * FROM token_wallets WHERE user_id = ?", (user_id,)).fetchone()
        summary = _wallet_summary(conn, updated, day, cfg)
        summary["charged_tokens"] = charged
        return summary


def refund_tokens(
    user_id: int,
    request_id: str,
    reserved_amount: int,
    *,
    reason: str = "ai_failed",
    today: str = None,
) -> dict:
    cfg = get_token_config()
    day = _utc_today(today)
    amt = max(0, int(reserved_amount))

    with atomic_token_transaction() as conn:
        wallet = _ensure_wallet_for_today(conn, user_id, day, cfg)
        has_reserve = conn.execute(
            "SELECT id FROM token_ledger WHERE user_id = ? AND request_id = ? AND entry_type = 'reserve'",
            (user_id, request_id),
        ).fetchone()
        already_done = conn.execute(
            """
            SELECT id FROM token_ledger
            WHERE user_id = ? AND request_id = ? AND entry_type IN ('refund', 'settle_refund', 'settle_extra', 'settle_exact')
            """,
            (user_id, request_id),
        ).fetchone()
        if not has_reserve or already_done or amt == 0:
            return _wallet_summary(conn, wallet, day, cfg)

        new_balance = int(wallet["balance"]) + amt
        new_spent = max(0, int(wallet["daily_spent"]) - amt) if wallet["daily_spent_date"] == day else int(wallet["daily_spent"])
        conn.execute(
            """
            UPDATE token_wallets
            SET balance = ?, daily_spent = ?, updated_at = CURRENT_TIMESTAMP
            WHERE user_id = ?
            """,
            (new_balance, new_spent, user_id),
        )
        conn.execute(
            """
            INSERT INTO token_ledger (user_id, delta, balance_after, entry_type, request_id, note)
            VALUES (?, ?, ?, 'refund', ?, ?)
            """,
            (user_id, amt, new_balance, request_id, reason),
        )
        updated = conn.execute("SELECT * FROM token_wallets WHERE user_id = ?", (user_id,)).fetchone()
        return _wallet_summary(conn, updated, day, cfg)


def grant_tokens(target_user_id: int, admin_user_id: int, amount: int, reason: str = "", *, today: str = None) -> dict:
    if isinstance(amount, bool) or not isinstance(amount, int) or not (1 <= amount <= 100000):
        raise ValueError("Grant amount must be an integer between 1 and 100000.")
    cfg = get_token_config()
    day = _utc_today(today)
    clean_reason = (reason or "").strip()[:200]

    with atomic_token_transaction() as conn:
        target = conn.execute("SELECT id FROM users WHERE id = ?", (target_user_id,)).fetchone()
        if not target:
            raise LookupError("Target user not found.")
        wallet = _ensure_wallet_for_today(conn, target_user_id, day, cfg)
        new_balance = int(wallet["balance"]) + amount
        conn.execute(
            "UPDATE token_wallets SET balance = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?",
            (new_balance, target_user_id),
        )
        g_cur = conn.execute(
            """
            INSERT INTO token_grants (user_id, admin_user_id, action, amount, reason)
            VALUES (?, ?, 'grant', ?, ?)
            """,
            (target_user_id, admin_user_id, amount, clean_reason),
        )
        conn.execute(
            """
            INSERT INTO token_ledger (user_id, delta, balance_after, entry_type, request_id, note, created_by)
            VALUES (?, ?, ?, 'admin_grant', ?, ?, ?)
            """,
            (target_user_id, amount, new_balance, f"grant-{g_cur.lastrowid}", clean_reason or "Admin grant", admin_user_id),
        )
        grant_row = conn.execute("SELECT * FROM token_grants WHERE id = ?", (g_cur.lastrowid,)).fetchone()
        updated = conn.execute("SELECT * FROM token_wallets WHERE user_id = ?", (target_user_id,)).fetchone()
        summary = _wallet_summary(conn, updated, day, cfg)
        summary["grant"] = dict(grant_row)
        return summary


def revoke_tokens(target_user_id: int, admin_user_id: int, amount: int, reason: str = "", *, today: str = None) -> dict:
    if isinstance(amount, bool) or not isinstance(amount, int) or not (1 <= amount <= 100000):
        raise ValueError("Revoke amount must be an integer between 1 and 100000.")
    cfg = get_token_config()
    day = _utc_today(today)
    clean_reason = (reason or "").strip()[:200]

    with atomic_token_transaction() as conn:
        target = conn.execute("SELECT id FROM users WHERE id = ?", (target_user_id,)).fetchone()
        if not target:
            raise LookupError("Target user not found.")
        wallet = _ensure_wallet_for_today(conn, target_user_id, day, cfg)
        current = int(wallet["balance"])
        actual_revoked = min(amount, current)
        new_balance = current - actual_revoked
        conn.execute(
            "UPDATE token_wallets SET balance = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?",
            (new_balance, target_user_id),
        )
        g_cur = conn.execute(
            """
            INSERT INTO token_grants (user_id, admin_user_id, action, amount, reason)
            VALUES (?, ?, 'revoke', ?, ?)
            """,
            (target_user_id, admin_user_id, actual_revoked, clean_reason),
        )
        conn.execute(
            """
            INSERT INTO token_ledger (user_id, delta, balance_after, entry_type, request_id, note, created_by)
            VALUES (?, ?, ?, 'admin_revoke', ?, ?, ?)
            """,
            (target_user_id, -actual_revoked, new_balance, f"revoke-{g_cur.lastrowid}", clean_reason or "Admin revoke", admin_user_id),
        )
        grant_row = conn.execute("SELECT * FROM token_grants WHERE id = ?", (g_cur.lastrowid,)).fetchone()
        updated = conn.execute("SELECT * FROM token_wallets WHERE user_id = ?", (target_user_id,)).fetchone()
        summary = _wallet_summary(conn, updated, day, cfg)
        summary["revoked"] = actual_revoked
        summary["grant"] = dict(grant_row)
        return summary


# ---------------------------------------------------------------------------
# Per-User Persistent Floating Assistant Chat History
# ---------------------------------------------------------------------------

def add_assistant_message(
    user_id: int,
    role: str,
    content: str,
    page: str = "",
    actions: list = None,
    model_used: str = "",
) -> dict:
    if role not in ("user", "assistant"):
        raise ValueError("Invalid assistant message role.")
    if not isinstance(content, str) or not (1 <= len(content.strip()) <= 4000):
        raise ValueError("Assistant message content must be 1 to 4000 characters.")
    clean_page = (page or "").strip()[:64]
    clean_model = (model_used or "").strip()[:100]
    actions_str = json.dumps(actions or [])
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO assistant_messages (user_id, role, content, page, actions_json, model_used)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (user_id, role, content.strip(), clean_page, actions_str, clean_model),
        )
        row = conn.execute(
            "SELECT * FROM assistant_messages WHERE id = ?", (cursor.lastrowid,)
        ).fetchone()
        item = dict(row)
        try:
            item["actions"] = json.loads(item.get("actions_json") or "[]")
        except ValueError:
            item["actions"] = []
        return item


def get_assistant_messages(user_id: int, limit: int = 50) -> list:
    capped = max(1, min(100, int(limit)))
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT * FROM (
                SELECT * FROM assistant_messages
                WHERE user_id = ?
                ORDER BY id DESC
                LIMIT ?
            ) sub
            ORDER BY id ASC
            """,
            (user_id, capped),
        ).fetchall()
        out = []
        for r in rows:
            item = dict(r)
            try:
                item["actions"] = json.loads(item.get("actions_json") or "[]")
            except ValueError:
                item["actions"] = []
            out.append(item)
        return out


def clear_assistant_messages(user_id: int) -> None:
    with get_connection() as conn:
        conn.execute("DELETE FROM assistant_messages WHERE user_id = ?", (user_id,))


# ---------------------------------------------------------------------------
# Human Sign Verification Registry (Admin Only)
# ---------------------------------------------------------------------------

def get_sign_reviews() -> dict:
    with get_connection() as conn:
        rows = conn.execute("SELECT * FROM sign_reviews").fetchall()
        return {str(r["sign_key"]).upper(): dict(r) for r in rows}


def get_sign_review(sign_key: str):
    clean = str(sign_key or "").strip().upper()
    if not clean:
        return None
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM sign_reviews WHERE sign_key = ?", (clean,)).fetchone()
        return dict(row) if row else None


def set_sign_review(
    sign_key: str,
    reviewer_user: dict,
    status: str,
    reference_source: str,
    notes: str = "",
    *,
    is_human_reviewer: bool = False,
) -> dict:
    """Persist human-reviewed sign verification decision (strictly restricted to admin human reviewers)."""
    if not reviewer_user or not bool(reviewer_user.get("is_admin")):
        raise PermissionError("Admin privileges required to review signs.")
    if is_human_reviewer is not True:
        raise ValueError("Explicit human reviewer confirmation is required to verify or unverify a sign.")

    clean_key = str(sign_key or "").strip().upper()
    if not clean_key or len(clean_key) > 64:
        raise ValueError("Invalid sign_key.")

    clean_status = str(status or "").strip().lower()
    if clean_status not in ("verified", "unverified"):
        raise ValueError("verification_status must be 'verified' or 'unverified'.")

    clean_ref = str(reference_source or "").strip()[:300]
    if clean_status == "verified" and len(clean_ref) < 4:
        raise ValueError("A reference_source is required to mark a sign verified.")

    clean_notes = str(notes or "").strip()[:500]
    reviewer_name = str(reviewer_user.get("full_name") or reviewer_user.get("email") or "Admin").strip()[:100]

    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO sign_reviews (
                sign_key, verification_status, reference_source,
                reviewer_user_id, reviewer_name, reviewer_type, notes, reviewed_at
            )
            VALUES (?, ?, ?, ?, ?, 'human', ?, CURRENT_TIMESTAMP)
            ON CONFLICT(sign_key) DO UPDATE SET
                verification_status = excluded.verification_status,
                reference_source = excluded.reference_source,
                reviewer_user_id = excluded.reviewer_user_id,
                reviewer_name = excluded.reviewer_name,
                reviewer_type = 'human',
                notes = excluded.notes,
                reviewed_at = CURRENT_TIMESTAMP
            """,
            (clean_key, clean_status, clean_ref, reviewer_user["id"], reviewer_name, clean_notes),
        )
        row = conn.execute("SELECT * FROM sign_reviews WHERE sign_key = ?", (clean_key,)).fetchone()
        return dict(row)


# ---------------------------------------------------------------------------
# Video Studio Projects & History (Daily Limits, Reservations & Re-render)
# ---------------------------------------------------------------------------

def get_video_studio_config() -> dict:
    """Read configurable Video Studio quotas and script/duration limits from environment."""
    return {
        "daily_video_limit": _int_env("SV_VIDEO_DAILY_LIMIT", 5, 1),
        "max_script_words": _int_env("SV_VIDEO_MAX_WORDS", 25, 3),
        "max_duration_seconds": _int_env("SV_VIDEO_MAX_SECONDS", 45, 5),
        "max_prompt_chars": _int_env("SV_VIDEO_MAX_PROMPT_CHARS", 300, 20),
    }


def _serialize_video_project(row: sqlite3.Row) -> dict:
    item = dict(row)
    item["has_unverified_signs"] = bool(item.get("has_unverified_signs"))
    item["include_captions"] = bool(item.get("include_captions"))
    item["include_audio"] = bool(item.get("include_audio"))
    for field_name, json_col, default_val in (
        ("sign_keys", "sign_keys_json", []),
        ("unverified_keys", "unverified_keys_json", []),
        ("sign_plan", "plan_json", {}),
    ):
        try:
            item[field_name] = json.loads(item.get(json_col) or json.dumps(default_val))
        except ValueError:
            item[field_name] = default_val
    return item


def count_user_videos_today(user_id: int, *, today: str = None) -> int:
    day = _utc_today(today)
    with get_connection() as conn:
        row = conn.execute(
            "SELECT COUNT(*) AS cnt FROM video_projects WHERE user_id = ? AND created_date = ? AND status = 'ready'",
            (user_id, day),
        ).fetchone()
        return int(row["cnt"]) if row else 0


def create_video_project(
    user_id: int,
    request_id: str,
    prompt: str,
    *,
    script_text: str = "",
    sign_language: str = "ASL",
    sign_keys: list = None,
    sign_plan: dict = None,
    has_unverified_signs: bool = True,
    unverified_keys: list = None,
    include_captions: bool = True,
    include_audio: bool = False,
    preferred_format: str = "webm",
    speed: float = 1.0,
    reserved_tokens: int = 0,
    charged_tokens: int = 0,
    status: str = "ready",
    today: str = None,
) -> dict:
    day = _utc_today(today)
    with get_connection() as conn:
        cur = conn.execute(
            """
            INSERT INTO video_projects (
                user_id, request_id, prompt, script_text, sign_language,
                sign_keys_json, plan_json, has_unverified_signs, unverified_keys_json,
                include_captions, include_audio, preferred_format, speed,
                reserved_tokens, charged_tokens, status, created_date
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                request_id,
                prompt.strip(),
                script_text.strip(),
                sign_language,
                json.dumps(sign_keys or []),
                json.dumps(sign_plan or {}),
                1 if has_unverified_signs else 0,
                json.dumps(unverified_keys or []),
                1 if include_captions else 0,
                1 if include_audio else 0,
                preferred_format,
                float(speed),
                int(reserved_tokens),
                int(charged_tokens),
                status,
                day,
            ),
        )
        row = conn.execute("SELECT * FROM video_projects WHERE id = ?", (cur.lastrowid,)).fetchone()
        return _serialize_video_project(row)


def get_video_project(user_id: int, project_id: int):
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM video_projects WHERE id = ? AND user_id = ? AND is_deleted = 0",
            (project_id, user_id),
        ).fetchone()
        return _serialize_video_project(row) if row else None


def get_video_project_by_request(user_id: int, request_id: str):
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM video_projects WHERE request_id = ? AND user_id = ?",
            (request_id, user_id),
        ).fetchone()
        return _serialize_video_project(row) if row else None


def update_video_project(user_id: int, project_id: int, updates: dict):
    allowed = {}
    if "script_text" in updates:
        allowed["script_text"] = str(updates["script_text"] or "").strip()
    if "sign_language" in updates:
        allowed["sign_language"] = str(updates["sign_language"] or "ASL").strip().upper()
    if "sign_keys" in updates:
        allowed["sign_keys_json"] = json.dumps(updates["sign_keys"] or [])
    if "sign_plan" in updates:
        allowed["plan_json"] = json.dumps(updates["sign_plan"] or {})
    if "has_unverified_signs" in updates:
        allowed["has_unverified_signs"] = 1 if updates["has_unverified_signs"] else 0
    if "unverified_keys" in updates:
        allowed["unverified_keys_json"] = json.dumps(updates["unverified_keys"] or [])
    if "include_captions" in updates:
        allowed["include_captions"] = 1 if updates["include_captions"] else 0
    if "include_audio" in updates:
        allowed["include_audio"] = 1 if updates["include_audio"] else 0
    if "preferred_format" in updates:
        allowed["preferred_format"] = str(updates["preferred_format"] or "webm")
    if "speed" in updates:
        allowed["speed"] = float(updates["speed"])
    if "charged_tokens" in updates:
        allowed["charged_tokens"] = int(updates["charged_tokens"])
    if "status" in updates:
        allowed["status"] = str(updates["status"])

    if not allowed:
        return get_video_project(user_id, project_id)

    clauses = ", ".join(f"{col} = ?" for col in allowed)
    params = list(allowed.values()) + [project_id, user_id]
    with get_connection() as conn:
        conn.execute(
            f"UPDATE video_projects SET {clauses}, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?",
            params,
        )
        row = conn.execute(
            "SELECT * FROM video_projects WHERE id = ? AND user_id = ?",
            (project_id, user_id),
        ).fetchone()
        return _serialize_video_project(row) if row else None


def list_video_projects(user_id: int, limit: int = 30) -> list:
    capped = max(1, min(100, int(limit)))
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT * FROM video_projects
            WHERE user_id = ? AND status = 'ready' AND is_deleted = 0
            ORDER BY id DESC
            LIMIT ?
            """,
            (user_id, capped),
        ).fetchall()
        return [_serialize_video_project(r) for r in rows]


def delete_video_project(user_id: int, project_id: int) -> bool:
    with get_connection() as conn:
        cur = conn.execute(
            """
            UPDATE video_projects
            SET is_deleted = 1, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND user_id = ? AND is_deleted = 0
            """,
            (project_id, user_id),
        )
        return cur.rowcount > 0


def cancel_video_project_and_refund(user_id: int, request_id: str, *, reason: str = "video_cancelled", today: str = None) -> dict:
    """Cancel an active reserved video job and atomically refund reserved tokens."""
    project = get_video_project_by_request(user_id, request_id)
    if not project:
        raise LookupError("Video job not found.")

    if project["status"] == "reserved" and project["reserved_tokens"] > 0:
        wallet = refund_tokens(user_id, request_id, project["reserved_tokens"], reason=reason, today=today)
        updated = update_video_project(user_id, project["id"], {"status": "cancelled", "charged_tokens": 0})
        return {"project": updated, "wallet": wallet, "refunded": True}

    if project["status"] in ("cancelled", "failed"):
        wallet = get_token_balance(user_id, today=today)
        return {"project": project, "wallet": wallet, "refunded": False}

    raise ValueError("Completed video project cannot be cancelled via token refund.")


# ---------------------------------------------------------------------------
# Improvement Loop: Consent, Feedback, Admin Approval Queue, Versioning & Eval Gate
# ---------------------------------------------------------------------------

def set_user_improvement_consent(user_id: int, consent: bool):
    """Explicit opt-in / opt-out for anonymized chat sampling and improvement review."""
    return update_user_profile(user_id, {"ai_improvement_consent": bool(consent)})


def count_consenting_users() -> int:
    with get_connection() as conn:
        row = conn.execute("SELECT COUNT(*) AS cnt FROM users WHERE ai_improvement_consent = 1").fetchone()
        return int(row["cnt"]) if row else 0


def add_feedback_report(
    *,
    user_id: int = None,
    target_type: str,
    rating: str,
    target_ref: str = "",
    sign_key: str = "",
    sign_language: str = "ASL",
    source_text: str = "",
    comment: str = "",
) -> dict:
    """Persist thumbs-up/down or wrong-sign feedback with PII scrubbed from user-supplied text."""
    clean_target = str(target_type or "").strip().lower()
    if clean_target not in ("assistant_reply", "video"):
        raise ValueError("target_type must be 'assistant_reply' or 'video'.")
    clean_rating = str(rating or "").strip().lower()
    if clean_rating not in ("up", "down", "wrong_sign"):
        raise ValueError("rating must be 'up', 'down', or 'wrong_sign'.")
    clean_lang = str(sign_language or "ASL").strip().upper()
    if clean_lang not in ("ASL", "ISL"):
        clean_lang = "ASL"

    safe_source = scrub_personal_details(source_text, max_len=500)
    safe_comment = scrub_personal_details(comment, max_len=500)
    safe_ref = str(target_ref or "").strip()[:120]
    safe_key = str(sign_key or "").strip().upper()[:64]

    with get_connection() as conn:
        cur = conn.execute(
            """
            INSERT INTO feedback_reports (
                user_id, target_type, target_ref, rating, sign_key, sign_language, source_text, comment
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (user_id, clean_target, safe_ref, clean_rating, safe_key, clean_lang, safe_source, safe_comment),
        )
        row = conn.execute("SELECT * FROM feedback_reports WHERE id = ?", (cur.lastrowid,)).fetchone()
        return dict(row)


def list_feedback_reports(limit: int = 50, rating: str = None) -> list:
    capped = max(1, min(100, int(limit)))
    with get_connection() as conn:
        if rating and rating in ("up", "down", "wrong_sign"):
            rows = conn.execute(
                """
                SELECT id, target_type, target_ref, rating, sign_key, sign_language,
                       source_text, comment, status, created_at
                FROM feedback_reports
                WHERE rating = ?
                ORDER BY id DESC
                LIMIT ?
                """,
                (rating, capped),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT id, target_type, target_ref, rating, sign_key, sign_language,
                       source_text, comment, status, created_at
                FROM feedback_reports
                ORDER BY id DESC
                LIMIT ?
                """,
                (capped,),
            ).fetchall()
        return [dict(r) for r in rows]


def get_feedback_summary() -> dict:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT rating, COUNT(*) AS cnt FROM feedback_reports GROUP BY rating"
        ).fetchall()
        counts = {"up": 0, "down": 0, "wrong_sign": 0}
        for r in rows:
            counts[r["rating"]] = int(r["cnt"])
        counts["total"] = sum(counts.values())
        return counts


def get_consenting_chat_samples(limit: int = 12) -> list:
    """Fetch anonymized, PII-scrubbed chat turns strictly from users with ai_improvement_consent=1."""
    capped = max(1, min(50, int(limit)))
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT m.id, m.role, m.content, m.page, m.model_used, m.created_at
            FROM assistant_messages m
            INNER JOIN users u ON u.id = m.user_id
            WHERE u.ai_improvement_consent = 1
            ORDER BY m.id DESC
            LIMIT ?
            """,
            (capped,),
        ).fetchall()
    samples = []
    for r in rows:
        anon_hash = hashlib.sha256(f"sv-sample-{r['id']}".encode("utf-8")).hexdigest()[:12]
        samples.append(
            {
                "sample_id": f"chat-{anon_hash}",
                "role": r["role"],
                "content": scrub_personal_details(r["content"], max_len=500),
                "page": r["page"] or "",
                "model_used": r["model_used"] or "",
                "created_at": r["created_at"],
            }
        )
    return samples


def _serialize_suggestion(row: sqlite3.Row) -> dict:
    item = dict(row)
    for field, col in (("keywords", "keywords_json"), ("pages", "pages_json")):
        try:
            item[field] = json.loads(item.get(col) or "[]")
        except ValueError:
            item[field] = []
    return item


def create_improvement_suggestion(
    *,
    suggestion_type: str,
    target_key: str,
    proposed_text: str,
    proposed_title: str = "",
    sign_language: str = "ASL",
    keywords: list = None,
    pages: list = None,
    reviewer_model: str = "",
    reviewer_score: float = 0.0,
    rationale: str = "",
    source_sample_id: str = "",
    sample_excerpt: str = "",
    created_by_user_id: int = None,
) -> dict:
    """Create a pending improvement suggestion (never active until explicit admin approval)."""
    stype = str(suggestion_type or "").strip().lower()
    if stype not in ("help_doc", "phrase_mapping"):
        raise ValueError("suggestion_type must be 'help_doc' or 'phrase_mapping'.")
    clean_target = scrub_personal_details(target_key, max_len=120)
    clean_text = scrub_personal_details(proposed_text, max_len=800)
    if not clean_target or not clean_text:
        raise ValueError("target_key and proposed_text are required.")
    clean_title = scrub_personal_details(proposed_title, max_len=150)
    clean_rationale = scrub_personal_details(rationale, max_len=400)
    clean_excerpt = scrub_personal_details(sample_excerpt, max_len=300)
    clean_lang = str(sign_language or "ASL").strip().upper()
    if clean_lang not in ("ASL", "ISL"):
        clean_lang = "ASL"
    score_val = max(0.0, min(1.0, float(reviewer_score or 0.0)))
    kw_clean = [scrub_personal_details(str(k), max_len=40).lower() for k in (keywords or []) if str(k).strip()][:12]
    pg_clean = [scrub_personal_details(str(p), max_len=40).lower() for p in (pages or []) if str(p).strip()][:10]

    with get_connection() as conn:
        cur = conn.execute(
            """
            INSERT INTO improvement_suggestions (
                suggestion_type, status, source_sample_id, reviewer_model, reviewer_score,
                rationale, target_key, proposed_title, proposed_text, sign_language,
                keywords_json, pages_json, sample_excerpt, created_by_user_id
            )
            VALUES (?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                stype,
                str(source_sample_id or "")[:64],
                str(reviewer_model or "")[:80],
                score_val,
                clean_rationale,
                clean_target,
                clean_title,
                clean_text,
                clean_lang,
                json.dumps(kw_clean),
                json.dumps(pg_clean),
                clean_excerpt,
                created_by_user_id,
            ),
        )
        row = conn.execute("SELECT * FROM improvement_suggestions WHERE id = ?", (cur.lastrowid,)).fetchone()
        return _serialize_suggestion(row)


def get_improvement_suggestion(suggestion_id: int):
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM improvement_suggestions WHERE id = ?", (int(suggestion_id),)).fetchone()
        return _serialize_suggestion(row) if row else None


def list_improvement_suggestions(status: str = None, limit: int = 50) -> list:
    capped = max(1, min(100, int(limit)))
    with get_connection() as conn:
        if status and status in ("pending", "approved", "rejected", "rolled_back"):
            rows = conn.execute(
                "SELECT * FROM improvement_suggestions WHERE status = ? ORDER BY id DESC LIMIT ?",
                (status, capped),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM improvement_suggestions ORDER BY id DESC LIMIT ?",
                (capped,),
            ).fetchall()
        return [_serialize_suggestion(r) for r in rows]


def _empty_knowledge_snapshot() -> dict:
    return {"help_docs": [], "phrase_mappings": []}


def get_active_knowledge_snapshot() -> dict:
    """Return ONLY admin-approved custom help docs and phrase mappings from the latest snapshot version."""
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM retrieval_knowledge_versions ORDER BY version DESC LIMIT 1"
        ).fetchone()
    if not row:
        return {"version": 0, **_empty_knowledge_snapshot()}
    try:
        snap = json.loads(row["snapshot_json"] or "{}")
    except ValueError:
        snap = _empty_knowledge_snapshot()
    return {
        "version": int(row["version"]),
        "help_docs": list(snap.get("help_docs") or []),
        "phrase_mappings": list(snap.get("phrase_mappings") or []),
    }


def list_knowledge_versions(limit: int = 50) -> list:
    capped = max(1, min(100, int(limit)))
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM retrieval_knowledge_versions ORDER BY version DESC LIMIT ?",
            (capped,),
        ).fetchall()
    out = []
    for r in rows:
        item = dict(r)
        try:
            item["snapshot"] = json.loads(item.get("snapshot_json") or "{}")
        except ValueError:
            item["snapshot"] = _empty_knowledge_snapshot()
        out.append(item)
    return out


def approve_improvement_suggestion(suggestion_id: int, admin_user: dict, review_note: str = "") -> dict:
    """Admin-only: approve one suggestion and write a new versioned knowledge snapshot."""
    if not admin_user or not bool(admin_user.get("is_admin")):
        raise PermissionError("Admin privileges required to approve suggestions.")
    note_clean = scrub_personal_details(review_note, max_len=300)
    now_iso = datetime.now(timezone.utc).isoformat()

    with _token_lock, get_connection() as conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM improvement_suggestions WHERE id = ?", (int(suggestion_id),)).fetchone()
        if not row:
            raise LookupError("Suggestion not found.")
        sug = _serialize_suggestion(row)
        if sug["status"] == "approved":
            raise ValueError("Suggestion is already approved.")

        latest = conn.execute(
            "SELECT * FROM retrieval_knowledge_versions ORDER BY version DESC LIMIT 1"
        ).fetchone()
        snap = _empty_knowledge_snapshot()
        if latest:
            try:
                loaded = json.loads(latest["snapshot_json"] or "{}")
                snap["help_docs"] = list(loaded.get("help_docs") or [])
                snap["phrase_mappings"] = list(loaded.get("phrase_mappings") or [])
            except ValueError:
                pass

        if sug["suggestion_type"] == "help_doc":
            doc_id = sug["target_key"]
            snap["help_docs"] = [d for d in snap["help_docs"] if d.get("id") != doc_id]
            snap["help_docs"].append(
                {
                    "id": doc_id,
                    "suggestion_id": sug["id"],
                    "title": sug["proposed_title"] or doc_id,
                    "text": sug["proposed_text"],
                    "keywords": sug["keywords"] or [tok.lower() for tok in doc_id.split("-") if tok],
                    "pages": sug["pages"] or [""],
                }
            )
        else:
            phrase_up = sug["target_key"].strip().upper()
            sign_lang = sug["sign_language"]
            snap["phrase_mappings"] = [
                m
                for m in snap["phrase_mappings"]
                if not (m.get("phrase", "").upper() == phrase_up and m.get("sign_language") == sign_lang)
            ]
            snap["phrase_mappings"].append(
                {
                    "suggestion_id": sug["id"],
                    "phrase": phrase_up,
                    "sign_key": sug["proposed_text"].strip().upper(),
                    "sign_language": sign_lang,
                }
            )

        conn.execute(
            """
            UPDATE improvement_suggestions
            SET status = 'approved', reviewed_by_user_id = ?, review_note = ?, reviewed_at = ?
            WHERE id = ?
            """,
            (admin_user["id"], note_clean, now_iso, sug["id"]),
        )
        v_cur = conn.execute(
            """
            INSERT INTO retrieval_knowledge_versions (action, suggestion_id, snapshot_json, summary, actor_user_id)
            VALUES ('approve', ?, ?, ?, ?)
            """,
            (
                sug["id"],
                json.dumps(snap),
                f"Approved #{sug['id']} ({sug['suggestion_type']}: {sug['target_key']})",
                admin_user["id"],
            ),
        )
        ver_row = conn.execute(
            "SELECT * FROM retrieval_knowledge_versions WHERE version = ?", (v_cur.lastrowid,)
        ).fetchone()
        upd_row = conn.execute("SELECT * FROM improvement_suggestions WHERE id = ?", (sug["id"],)).fetchone()
        return {"suggestion": _serialize_suggestion(upd_row), "version": dict(ver_row), "snapshot": snap}


def reject_improvement_suggestion(suggestion_id: int, admin_user: dict, review_note: str = "") -> dict:
    """Admin-only: reject a pending suggestion without modifying retrieval knowledge."""
    if not admin_user or not bool(admin_user.get("is_admin")):
        raise PermissionError("Admin privileges required to reject suggestions.")
    note_clean = scrub_personal_details(review_note, max_len=300)
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM improvement_suggestions WHERE id = ?", (int(suggestion_id),)).fetchone()
        if not row:
            raise LookupError("Suggestion not found.")
        conn.execute(
            """
            UPDATE improvement_suggestions
            SET status = 'rejected', reviewed_by_user_id = ?, review_note = ?, reviewed_at = ?
            WHERE id = ?
            """,
            (admin_user["id"], note_clean, now_iso, int(suggestion_id)),
        )
        upd = conn.execute("SELECT * FROM improvement_suggestions WHERE id = ?", (int(suggestion_id),)).fetchone()
        return _serialize_suggestion(upd)


def rollback_knowledge_version(target_version: int, admin_user: dict, reason: str = "") -> dict:
    """Admin-only: roll back active retrieval docs and phrase mappings to target_version (0 = baseline empty)."""
    if not admin_user or not bool(admin_user.get("is_admin")):
        raise PermissionError("Admin privileges required to rollback knowledge versions.")
    ver_num = int(target_version)
    if ver_num < 0:
        raise ValueError("target_version must be >= 0.")

    with _token_lock, get_connection() as conn:
        conn.execute("BEGIN IMMEDIATE")
        if ver_num == 0:
            snap = _empty_knowledge_snapshot()
        else:
            row = conn.execute(
                "SELECT * FROM retrieval_knowledge_versions WHERE version = ?", (ver_num,)
            ).fetchone()
            if not row:
                raise LookupError(f"Knowledge version {ver_num} not found.")
            try:
                loaded = json.loads(row["snapshot_json"] or "{}")
                snap = {
                    "help_docs": list(loaded.get("help_docs") or []),
                    "phrase_mappings": list(loaded.get("phrase_mappings") or []),
                }
            except ValueError:
                snap = _empty_knowledge_snapshot()

        active_ids = {
            d.get("suggestion_id") for d in snap["help_docs"] if d.get("suggestion_id")
        } | {
            m.get("suggestion_id") for m in snap["phrase_mappings"] if m.get("suggestion_id")
        }
        approved_rows = conn.execute(
            "SELECT id FROM improvement_suggestions WHERE status = 'approved'"
        ).fetchall()
        for ar in approved_rows:
            if ar["id"] not in active_ids:
                conn.execute(
                    "UPDATE improvement_suggestions SET status = 'rolled_back' WHERE id = ?",
                    (ar["id"],),
                )

        summary = scrub_personal_details(
            reason or f"Rollback to knowledge v{ver_num}", max_len=200
        )
        v_cur = conn.execute(
            """
            INSERT INTO retrieval_knowledge_versions (action, suggestion_id, snapshot_json, summary, actor_user_id)
            VALUES ('rollback', NULL, ?, ?, ?)
            """,
            (json.dumps(snap), summary, admin_user["id"]),
        )
        ver_row = conn.execute(
            "SELECT * FROM retrieval_knowledge_versions WHERE version = ?", (v_cur.lastrowid,)
        ).fetchone()
        return {"version": dict(ver_row), "snapshot": snap}


def record_eval_run(
    *,
    candidate_tag: str,
    baseline_score: float,
    candidate_score: float,
    total_cases: int,
    passed_cases: int,
    blocked: bool,
    block_reason: str = "",
    details: dict = None,
    actor_user_id: int = None,
) -> dict:
    with get_connection() as conn:
        cur = conn.execute(
            """
            INSERT INTO eval_runs (
                candidate_tag, baseline_score, candidate_score, total_cases, passed_cases,
                blocked, block_reason, details_json, actor_user_id
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(candidate_tag or "candidate")[:120],
                float(baseline_score),
                float(candidate_score),
                int(total_cases),
                int(passed_cases),
                1 if blocked else 0,
                str(block_reason or "")[:400],
                json.dumps(details or {}),
                actor_user_id,
            ),
        )
        row = conn.execute("SELECT * FROM eval_runs WHERE id = ?", (cur.lastrowid,)).fetchone()
        item = dict(row)
        item["blocked"] = bool(item["blocked"])
        item["details"] = json.loads(item.get("details_json") or "{}")
        return item


def list_eval_runs(limit: int = 20) -> list:
    capped = max(1, min(100, int(limit)))
    with get_connection() as conn:
        rows = conn.execute("SELECT * FROM eval_runs ORDER BY id DESC LIMIT ?", (capped,)).fetchall()
    out = []
    for r in rows:
        item = dict(r)
        item["blocked"] = bool(item["blocked"])
        try:
            item["details"] = json.loads(item.get("details_json") or "{}")
        except ValueError:
            item["details"] = {}
        out.append(item)
    return out


def get_active_model_config_override():
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM model_change_registry WHERE is_active = 1 ORDER BY id DESC LIMIT 1"
        ).fetchone()
        return dict(row) if row else None


def save_model_config_override(
    *,
    primary_model: str,
    fallback_model: str,
    reviewer_model: str,
    system_prompt_override: str,
    eval_run_id: int,
    actor_user_id: int,
) -> dict:
    with _token_lock, get_connection() as conn:
        conn.execute("BEGIN IMMEDIATE")
        conn.execute("UPDATE model_change_registry SET is_active = 0 WHERE is_active = 1")
        cur = conn.execute(
            """
            INSERT INTO model_change_registry (
                primary_model, fallback_model, reviewer_model, system_prompt_override,
                eval_run_id, is_active, actor_user_id
            )
            VALUES (?, ?, ?, ?, ?, 1, ?)
            """,
            (
                primary_model,
                fallback_model,
                reviewer_model,
                system_prompt_override,
                eval_run_id,
                actor_user_id,
            ),
        )
        row = conn.execute("SELECT * FROM model_change_registry WHERE id = ?", (cur.lastrowid,)).fetchone()
        return dict(row)


def _serialize_sign_speak_cache(row: sqlite3.Row) -> dict:
    item = dict(row)
    try:
        item["segments"] = json.loads(item.get("segments_json") or "[]")
    except ValueError:
        item["segments"] = []
    return item


def get_sign_speak_cache_by_key(cache_key: str):
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM sign_speak_cache WHERE cache_key = ?",
            (str(cache_key or "").strip(),),
        ).fetchone()
        return _serialize_sign_speak_cache(row) if row else None


def get_sign_speak_cache_by_job(job_id: str):
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM sign_speak_cache WHERE job_id = ? ORDER BY updated_at DESC LIMIT 1",
            (str(job_id or "").strip(),),
        ).fetchone()
        return _serialize_sign_speak_cache(row) if row else None


def upsert_sign_speak_cache(
    *,
    cache_key: str,
    normalized_text: str,
    sign_language: str,
    model: str,
    avatar: str,
    job_id: str,
    file_id: str = "",
    video_url: str = "",
    expires_at: int = 0,
    mime_type: str = "video/mp4",
    duration_sec: float = 0.0,
    segments: list = None,
) -> dict:
    seg_json = json.dumps(segments or [])
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO sign_speak_cache (
                cache_key, normalized_text, sign_language, model, avatar,
                job_id, file_id, video_url, expires_at, mime_type,
                duration_sec, segments_json, hit_count, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP)
            ON CONFLICT(cache_key) DO UPDATE SET
                model = excluded.model,
                avatar = excluded.avatar,
                job_id = excluded.job_id,
                file_id = excluded.file_id,
                video_url = excluded.video_url,
                expires_at = excluded.expires_at,
                mime_type = excluded.mime_type,
                duration_sec = excluded.duration_sec,
                segments_json = excluded.segments_json,
                updated_at = CURRENT_TIMESTAMP
            """,
            (
                cache_key,
                normalized_text,
                sign_language,
                model,
                avatar,
                job_id,
                file_id or "",
                video_url or "",
                int(expires_at or 0),
                mime_type or "video/mp4",
                float(duration_sec or 0.0),
                seg_json,
            ),
        )
        row = conn.execute("SELECT * FROM sign_speak_cache WHERE cache_key = ?", (cache_key,)).fetchone()
        return _serialize_sign_speak_cache(row)


def increment_sign_speak_cache_hit(cache_key: str) -> None:
    with get_connection() as conn:
        conn.execute(
            "UPDATE sign_speak_cache SET hit_count = hit_count + 1, updated_at = CURRENT_TIMESTAMP WHERE cache_key = ?",
            (str(cache_key or "").strip(),),
        )
