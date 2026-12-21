"""Idempotent, zero-data-loss migration utility from local SQLite to Neon Serverless PostgreSQL.

Usage:
    python scripts/migrate_sqlite_to_neon.py --source silent_voice.db --target "$env:DATABASE_URL"
"""
import argparse
import os
from pathlib import Path
import sqlite3
import sys

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import database as db  # noqa: E402


SERIAL_TABLES = (
    ("users", "id"),
    ("translation_history", "id"),
    ("learning_progress", "id"),
    ("favorite_signs", "id"),
    ("custom_signs", "id"),
    ("contact_messages", "id"),
    ("token_ledger", "id"),
    ("token_grants", "id"),
    ("assistant_messages", "id"),
    ("video_projects", "id"),
    ("feedback_reports", "id"),
    ("improvement_suggestions", "id"),
    ("retrieval_knowledge_versions", "version"),
    ("eval_runs", "id"),
    ("model_change_registry", "id"),
)


def _sqlite_table_columns(src_conn: sqlite3.Connection, table_name: str) -> set:
    rows = src_conn.execute(f"PRAGMA table_info({table_name})").fetchall()
    return {r[1] for r in rows}


def _sqlite_fetch_all(src_conn: sqlite3.Connection, table_name: str, order_by: str = "") -> list:
    exists = src_conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table_name,)
    ).fetchone()
    if not exists:
        return []
    clause = f" ORDER BY {order_by}" if order_by else ""
    return [dict(r) for r in src_conn.execute(f"SELECT * FROM {table_name}{clause}").fetchall()]


def _row_val(row: dict, col: str, default=None):
    return row[col] if col in row and row[col] is not None else default


def migrate_sqlite_connection(src_conn: sqlite3.Connection, dest_conn, *, dry_run: bool = False) -> dict:
    """Copy all SILENT VOICE records from an open SQLite connection into target DB without data loss."""
    src_conn.row_factory = sqlite3.Row
    stats = {"users_migrated": 0, "users_matched": 0, "tables": {}}

    def _bump(name: str, count: int = 1):
        stats["tables"][name] = stats["tables"].get(name, 0) + count

    user_id_map = {}

    # 1. Users (match by email or google_sub so existing hosted accounts merge safely)
    for row in _sqlite_fetch_all(src_conn, "users", "id ASC"):
        email = str(row["email"]).strip().lower()
        existing = dest_conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if existing:
            user_id_map[int(row["id"])] = int(existing["id"])
            stats["users_matched"] += 1
            src_sub = str(_row_val(row, "google_sub", "") or "").strip()
            if src_sub and not existing.get("google_sub"):
                next_provider = "local,google" if existing.get("password_hash") else "google"
                if not dry_run:
                    dest_conn.execute(
                        "UPDATE users SET google_sub = ?, auth_provider = ? WHERE id = ?",
                        (src_sub, next_provider, existing["id"]),
                    )
            continue

        if dry_run:
            user_id_map[int(row["id"])] = int(row["id"])
            stats["users_migrated"] += 1
            continue

        cur = dest_conn.execute(
            """
            INSERT INTO users (
                full_name, email, password_hash, auth_provider, google_sub, role,
                preferred_voice, speech_rate, speech_pitch, auto_speak, high_contrast,
                avatar_style, ai_improvement_consent, ai_improvement_consent_at, is_admin, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                row["full_name"],
                email,
                _row_val(row, "password_hash", ""),
                _row_val(row, "auth_provider", "local"),
                _row_val(row, "google_sub", ""),
                _row_val(row, "role", "learner"),
                _row_val(row, "preferred_voice", ""),
                float(_row_val(row, "speech_rate", 1.0)),
                float(_row_val(row, "speech_pitch", 1.0)),
                int(_row_val(row, "auto_speak", 1)),
                int(_row_val(row, "high_contrast", 0)),
                _row_val(row, "avatar_style", "cyber"),
                int(_row_val(row, "ai_improvement_consent", 0)),
                _row_val(row, "ai_improvement_consent_at", ""),
                int(_row_val(row, "is_admin", 0)),
                _row_val(row, "created_at", "2026-01-01 00:00:00"),
            ),
        )
        new_id = cur.lastrowid
        if not new_id:
            fetched = dest_conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
            new_id = fetched["id"]
        user_id_map[int(row["id"])] = int(new_id)
        stats["users_migrated"] += 1

    def _map_uid(old_uid):
        if old_uid is None:
            return None
        return user_id_map.get(int(old_uid))

    # 2. User-owned tables
    for row in _sqlite_fetch_all(src_conn, "translation_history", "id ASC"):
        uid = _map_uid(row["user_id"])
        if not uid:
            continue
        created_at = _row_val(row, "created_at", "")
        dup = dest_conn.execute(
            """
            SELECT id FROM translation_history
            WHERE user_id = ? AND direction = ? AND source_text = ? AND translated_text = ? AND created_at = ?
            """,
            (uid, row["direction"], row["source_text"], row["translated_text"], created_at),
        ).fetchone()
        if dup:
            continue
        if not dry_run:
            dest_conn.execute(
                """
                INSERT INTO translation_history (user_id, direction, source_text, translated_text, confidence, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    uid,
                    row["direction"],
                    row["source_text"],
                    row["translated_text"],
                    float(_row_val(row, "confidence", 1.0)),
                    created_at,
                ),
            )
        _bump("translation_history")

    for row in _sqlite_fetch_all(src_conn, "learning_progress", "id ASC"):
        uid = _map_uid(row["user_id"])
        if not uid:
            continue
        if not dry_run:
            dest_conn.execute(
                """
                INSERT INTO learning_progress (
                    user_id, sign_key, category, attempts, successes, mastery_score, completed, last_practiced
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id, sign_key) DO NOTHING
                """,
                (
                    uid,
                    row["sign_key"],
                    row["category"],
                    int(_row_val(row, "attempts", 0)),
                    int(_row_val(row, "successes", 0)),
                    int(_row_val(row, "mastery_score", 0)),
                    int(_row_val(row, "completed", 0)),
                    _row_val(row, "last_practiced", ""),
                ),
            )
        _bump("learning_progress")

    for row in _sqlite_fetch_all(src_conn, "favorite_signs", "id ASC"):
        uid = _map_uid(row["user_id"])
        if not uid:
            continue
        if not dry_run:
            dest_conn.execute(
                """
                INSERT INTO favorite_signs (user_id, sign_key, category, created_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(user_id, sign_key) DO NOTHING
                """,
                (uid, row["sign_key"], row["category"], _row_val(row, "created_at", "")),
            )
        _bump("favorite_signs")

    for row in _sqlite_fetch_all(src_conn, "custom_signs", "id ASC"):
        uid = _map_uid(row["user_id"])
        if not uid:
            continue
        if not dry_run:
            dest_conn.execute(
                """
                INSERT INTO custom_signs (user_id, sign_key, label, feature_vector_json, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id, sign_key) DO NOTHING
                """,
                (
                    uid,
                    row["sign_key"],
                    row["label"],
                    row["feature_vector_json"],
                    _row_val(row, "created_at", ""),
                    _row_val(row, "updated_at", ""),
                ),
            )
        _bump("custom_signs")

    for row in _sqlite_fetch_all(src_conn, "token_wallets", "user_id ASC"):
        uid = _map_uid(row["user_id"])
        if not uid:
            continue
        if not dry_run:
            dest_conn.execute(
                """
                INSERT INTO token_wallets (
                    user_id, balance, daily_free_granted_date, daily_free_used,
                    daily_spent_date, daily_spent, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id) DO NOTHING
                """,
                (
                    uid,
                    int(row["balance"]),
                    row["daily_free_granted_date"],
                    int(row["daily_free_used"]),
                    row["daily_spent_date"],
                    int(row["daily_spent"]),
                    _row_val(row, "updated_at", ""),
                ),
            )
        _bump("token_wallets")

    for row in _sqlite_fetch_all(src_conn, "token_ledger", "id ASC"):
        uid = _map_uid(row["user_id"])
        if not uid:
            continue
        dup = dest_conn.execute(
            """
            SELECT id FROM token_ledger
            WHERE user_id = ? AND delta = ? AND balance_after = ? AND entry_type = ? AND request_id = ? AND created_at = ?
            """,
            (uid, row["delta"], row["balance_after"], row["entry_type"], row["request_id"], _row_val(row, "created_at", "")),
        ).fetchone()
        if dup:
            continue
        if not dry_run:
            dest_conn.execute(
                """
                INSERT INTO token_ledger (
                    user_id, delta, balance_after, entry_type, request_id, note, created_by, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    uid,
                    int(row["delta"]),
                    int(row["balance_after"]),
                    row["entry_type"],
                    _row_val(row, "request_id", ""),
                    _row_val(row, "note", ""),
                    _map_uid(row.get("created_by")),
                    _row_val(row, "created_at", ""),
                ),
            )
        _bump("token_ledger")

    for row in _sqlite_fetch_all(src_conn, "token_grants", "id ASC"):
        uid = _map_uid(row["user_id"])
        aid = _map_uid(row["admin_user_id"])
        if not uid or not aid:
            continue
        dup = dest_conn.execute(
            """
            SELECT id FROM token_grants
            WHERE user_id = ? AND admin_user_id = ? AND action = ? AND amount = ? AND created_at = ?
            """,
            (uid, aid, row["action"], row["amount"], _row_val(row, "created_at", "")),
        ).fetchone()
        if dup:
            continue
        if not dry_run:
            dest_conn.execute(
                """
                INSERT INTO token_grants (user_id, admin_user_id, action, amount, reason, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (uid, aid, row["action"], int(row["amount"]), _row_val(row, "reason", ""), _row_val(row, "created_at", "")),
            )
        _bump("token_grants")

    for row in _sqlite_fetch_all(src_conn, "assistant_messages", "id ASC"):
        uid = _map_uid(row["user_id"])
        if not uid:
            continue
        dup = dest_conn.execute(
            """
            SELECT id FROM assistant_messages
            WHERE user_id = ? AND role = ? AND content = ? AND created_at = ?
            """,
            (uid, row["role"], row["content"], _row_val(row, "created_at", "")),
        ).fetchone()
        if dup:
            continue
        if not dry_run:
            dest_conn.execute(
                """
                INSERT INTO assistant_messages (user_id, role, content, page, actions_json, model_used, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    uid,
                    row["role"],
                    row["content"],
                    _row_val(row, "page", ""),
                    _row_val(row, "actions_json", "[]"),
                    _row_val(row, "model_used", ""),
                    _row_val(row, "created_at", ""),
                ),
            )
        _bump("assistant_messages")

    for row in _sqlite_fetch_all(src_conn, "video_projects", "id ASC"):
        uid = _map_uid(row["user_id"])
        if not uid:
            continue
        if not dry_run:
            dest_conn.execute(
                """
                INSERT INTO video_projects (
                    user_id, request_id, prompt, script_text, sign_language, sign_keys_json, plan_json,
                    has_unverified_signs, unverified_keys_json, include_captions, include_audio,
                    preferred_format, speed, reserved_tokens, charged_tokens, status, is_deleted,
                    created_date, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(request_id) DO NOTHING
                """,
                (
                    uid,
                    row["request_id"],
                    row["prompt"],
                    _row_val(row, "script_text", ""),
                    _row_val(row, "sign_language", "ASL"),
                    _row_val(row, "sign_keys_json", "[]"),
                    _row_val(row, "plan_json", "{}"),
                    int(_row_val(row, "has_unverified_signs", 1)),
                    _row_val(row, "unverified_keys_json", "[]"),
                    int(_row_val(row, "include_captions", 1)),
                    int(_row_val(row, "include_audio", 0)),
                    _row_val(row, "preferred_format", "webm"),
                    float(_row_val(row, "speed", 1.0)),
                    int(_row_val(row, "reserved_tokens", 0)),
                    int(_row_val(row, "charged_tokens", 0)),
                    _row_val(row, "status", "ready"),
                    int(_row_val(row, "is_deleted", 0)),
                    row["created_date"],
                    _row_val(row, "created_at", ""),
                    _row_val(row, "updated_at", ""),
                ),
            )
        _bump("video_projects")

    # 3. Shared / admin / cache tables
    for row in _sqlite_fetch_all(src_conn, "contact_messages", "id ASC"):
        dup = dest_conn.execute(
            "SELECT id FROM contact_messages WHERE email = ? AND subject = ? AND message = ? AND created_at = ?",
            (row["email"], row["subject"], row["message"], _row_val(row, "created_at", "")),
        ).fetchone()
        if dup:
            continue
        if not dry_run:
            dest_conn.execute(
                "INSERT INTO contact_messages (name, email, subject, message, created_at) VALUES (?, ?, ?, ?, ?)",
                (row["name"], row["email"], row["subject"], row["message"], _row_val(row, "created_at", "")),
            )
        _bump("contact_messages")

    for row in _sqlite_fetch_all(src_conn, "sign_reviews"):
        if not dry_run:
            dest_conn.execute(
                """
                INSERT INTO sign_reviews (
                    sign_key, verification_status, reference_source, reviewer_user_id,
                    reviewer_name, reviewer_type, notes, reviewed_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(sign_key) DO NOTHING
                """,
                (
                    row["sign_key"],
                    row["verification_status"],
                    _row_val(row, "reference_source", ""),
                    _map_uid(row.get("reviewer_user_id")),
                    _row_val(row, "reviewer_name", ""),
                    _row_val(row, "reviewer_type", "human"),
                    _row_val(row, "notes", ""),
                    _row_val(row, "reviewed_at", ""),
                ),
            )
        _bump("sign_reviews")

    for row in _sqlite_fetch_all(src_conn, "feedback_reports", "id ASC"):
        uid = _map_uid(row.get("user_id"))
        dup = dest_conn.execute(
            "SELECT id FROM feedback_reports WHERE target_type = ? AND rating = ? AND target_ref = ? AND created_at = ?",
            (row["target_type"], row["rating"], _row_val(row, "target_ref", ""), _row_val(row, "created_at", "")),
        ).fetchone()
        if dup:
            continue
        if not dry_run:
            dest_conn.execute(
                """
                INSERT INTO feedback_reports (
                    user_id, target_type, target_ref, rating, sign_key, sign_language,
                    source_text, comment, status, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    uid,
                    row["target_type"],
                    _row_val(row, "target_ref", ""),
                    row["rating"],
                    _row_val(row, "sign_key", ""),
                    _row_val(row, "sign_language", "ASL"),
                    _row_val(row, "source_text", ""),
                    _row_val(row, "comment", ""),
                    _row_val(row, "status", "open"),
                    _row_val(row, "created_at", ""),
                ),
            )
        _bump("feedback_reports")

    for row in _sqlite_fetch_all(src_conn, "sign_speak_cache"):
        if not dry_run:
            dest_conn.execute(
                """
                INSERT INTO sign_speak_cache (
                    cache_key, normalized_text, sign_language, model, avatar,
                    job_id, file_id, video_url, expires_at, mime_type,
                    duration_sec, segments_json, hit_count, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(cache_key) DO NOTHING
                """,
                (
                    row["cache_key"],
                    row["normalized_text"],
                    _row_val(row, "sign_language", "ASL"),
                    _row_val(row, "model", ""),
                    _row_val(row, "avatar", ""),
                    row["job_id"],
                    _row_val(row, "file_id", ""),
                    _row_val(row, "video_url", ""),
                    int(_row_val(row, "expires_at", 0)),
                    _row_val(row, "mime_type", "video/mp4"),
                    float(_row_val(row, "duration_sec", 0.0)),
                    _row_val(row, "segments_json", "[]"),
                    int(_row_val(row, "hit_count", 1)),
                    _row_val(row, "created_at", ""),
                    _row_val(row, "updated_at", ""),
                ),
            )
        _bump("sign_speak_cache")

    sug_id_map = {}
    for row in _sqlite_fetch_all(src_conn, "improvement_suggestions", "id ASC"):
        dup = dest_conn.execute(
            "SELECT id FROM improvement_suggestions WHERE suggestion_type = ? AND target_key = ? AND proposed_text = ? AND created_at = ?",
            (row["suggestion_type"], row["target_key"], row["proposed_text"], _row_val(row, "created_at", "")),
        ).fetchone()
        if dup:
            sug_id_map[int(row["id"])] = int(dup["id"])
            continue
        if not dry_run:
            cur = dest_conn.execute(
                """
                INSERT INTO improvement_suggestions (
                    suggestion_type, status, source_sample_id, reviewer_model, reviewer_score,
                    rationale, target_key, proposed_title, proposed_text, sign_language,
                    keywords_json, pages_json, sample_excerpt, created_by_user_id,
                    reviewed_by_user_id, review_note, created_at, reviewed_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    row["suggestion_type"],
                    _row_val(row, "status", "pending"),
                    _row_val(row, "source_sample_id", ""),
                    _row_val(row, "reviewer_model", ""),
                    float(_row_val(row, "reviewer_score", 0.0)),
                    _row_val(row, "rationale", ""),
                    row["target_key"],
                    _row_val(row, "proposed_title", ""),
                    row["proposed_text"],
                    _row_val(row, "sign_language", "ASL"),
                    _row_val(row, "keywords_json", "[]"),
                    _row_val(row, "pages_json", "[]"),
                    _row_val(row, "sample_excerpt", ""),
                    _map_uid(row.get("created_by_user_id")),
                    _map_uid(row.get("reviewed_by_user_id")),
                    _row_val(row, "review_note", ""),
                    _row_val(row, "created_at", ""),
                    _row_val(row, "reviewed_at", ""),
                ),
            )
            sug_id_map[int(row["id"])] = int(cur.lastrowid or 0)
        _bump("improvement_suggestions")

    for row in _sqlite_fetch_all(src_conn, "retrieval_knowledge_versions", "version ASC"):
        dup = dest_conn.execute(
            "SELECT version FROM retrieval_knowledge_versions WHERE action = ? AND snapshot_json = ? AND created_at = ?",
            (row["action"], row["snapshot_json"], _row_val(row, "created_at", "")),
        ).fetchone()
        if dup:
            continue
        if not dry_run:
            old_sid = row.get("suggestion_id")
            mapped_sid = sug_id_map.get(int(old_sid), old_sid) if old_sid is not None else None
            dest_conn.execute(
                """
                INSERT INTO retrieval_knowledge_versions (action, suggestion_id, snapshot_json, summary, actor_user_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    row["action"],
                    mapped_sid,
                    row["snapshot_json"],
                    _row_val(row, "summary", ""),
                    _map_uid(row.get("actor_user_id")),
                    _row_val(row, "created_at", ""),
                ),
            )
        _bump("retrieval_knowledge_versions")

    eval_id_map = {}
    for row in _sqlite_fetch_all(src_conn, "eval_runs", "id ASC"):
        dup = dest_conn.execute(
            "SELECT id FROM eval_runs WHERE candidate_tag = ? AND candidate_score = ? AND created_at = ?",
            (row["candidate_tag"], float(row["candidate_score"]), _row_val(row, "created_at", "")),
        ).fetchone()
        if dup:
            eval_id_map[int(row["id"])] = int(dup["id"])
            continue
        if not dry_run:
            cur = dest_conn.execute(
                """
                INSERT INTO eval_runs (
                    candidate_tag, baseline_score, candidate_score, total_cases, passed_cases,
                    blocked, block_reason, details_json, actor_user_id, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    row["candidate_tag"],
                    float(_row_val(row, "baseline_score", 0.0)),
                    float(row["candidate_score"]),
                    int(row["total_cases"]),
                    int(row["passed_cases"]),
                    int(_row_val(row, "blocked", 0)),
                    _row_val(row, "block_reason", ""),
                    _row_val(row, "details_json", "{}"),
                    _map_uid(row.get("actor_user_id")),
                    _row_val(row, "created_at", ""),
                ),
            )
            eval_id_map[int(row["id"])] = int(cur.lastrowid or 0)
        _bump("eval_runs")

    for row in _sqlite_fetch_all(src_conn, "model_change_registry", "id ASC"):
        dup = dest_conn.execute(
            "SELECT id FROM model_change_registry WHERE primary_model = ? AND created_at = ?",
            (row["primary_model"], _row_val(row, "created_at", "")),
        ).fetchone()
        if dup:
            continue
        if not dry_run:
            old_eid = row.get("eval_run_id")
            mapped_eid = eval_id_map.get(int(old_eid), old_eid) if old_eid is not None else None
            dest_conn.execute(
                """
                INSERT INTO model_change_registry (
                    primary_model, fallback_model, reviewer_model, system_prompt_override,
                    eval_run_id, is_active, actor_user_id, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    row["primary_model"],
                    _row_val(row, "fallback_model", ""),
                    _row_val(row, "reviewer_model", ""),
                    _row_val(row, "system_prompt_override", ""),
                    mapped_eid,
                    int(_row_val(row, "is_active", 1)),
                    _map_uid(row.get("actor_user_id")),
                    _row_val(row, "created_at", ""),
                ),
            )
        _bump("model_change_registry")

    # 4. Reset Postgres sequences so future inserts never collide with migrated rows
    if not dry_run and hasattr(dest_conn, "_conn"):
        for tbl, pk_col in SERIAL_TABLES:
            dest_conn.execute(
                f"SELECT setval(pg_get_serial_sequence('{tbl}', '{pk_col}'), COALESCE((SELECT MAX({pk_col}) FROM {tbl}), 1), (SELECT COUNT(*) > 0 FROM {tbl}))"
            )

    return stats


def run_migration(sqlite_path: str, target_url: str, *, dry_run: bool = False) -> dict:
    if not os.path.isfile(sqlite_path):
        raise FileNotFoundError(f"Source SQLite file not found: {sqlite_path}")
    if not target_url or not target_url.lower().startswith(("postgres://", "postgresql://")):
        raise ValueError("Target PostgreSQL URL (postgresql://...) is required.")

    src_conn = sqlite3.connect(sqlite_path)
    src_conn.row_factory = sqlite3.Row
    raw_pg = db._connect_postgres_raw(target_url)
    dest_conn = db._PgCompatConnection(raw_pg)
    try:
        db._init_postgres_db(dest_conn)
        result = migrate_sqlite_connection(src_conn, dest_conn, dry_run=dry_run)
        if dry_run:
            dest_conn.rollback()
        else:
            dest_conn.commit()
        return result
    except Exception:
        dest_conn.rollback()
        raise
    finally:
        src_conn.close()
        dest_conn.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Migrate SILENT VOICE SQLite database to Neon PostgreSQL.")
    parser.add_argument(
        "--source",
        default=os.environ.get("SILENT_VOICE_DB", "") or str(ROOT_DIR / "silent_voice.db"),
        help="Path to local SQLite database file (default: SILENT_VOICE_DB or silent_voice.db)",
    )
    parser.add_argument(
        "--target",
        default=(
            os.environ.get("DATABASE_URL")
            or os.environ.get("NEON_DATABASE_URL")
            or os.environ.get("POSTGRES_URL")
            or ""
        ),
        help="Destination Neon PostgreSQL URL (default: DATABASE_URL / NEON_DATABASE_URL)",
    )
    parser.add_argument("--dry-run", action="store_true", help="Inspect records and rollback without modifying Neon DB.")
    args = parser.parse_args()

    summary = run_migration(args.source, args.target, dry_run=args.dry_run)
    mode = "DRY RUN" if args.dry_run else "COMPLETED"
    print(f"[{mode}] Migrated users={summary['users_migrated']}, matched={summary['users_matched']}, tables={summary['tables']}")


if __name__ == "__main__":
    main()
