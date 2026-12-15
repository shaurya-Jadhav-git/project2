"""Database migration tests run against an isolated copy of the repository's original silent_voice.db."""
import contextlib
import os
import shutil
import sqlite3
import tempfile
import unittest

from werkzeug.security import generate_password_hash

import app as sv_app
import database as db

ROOT_LEGACY_DB = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "silent_voice.db")


class LegacyDatabaseMigrationTestCase(unittest.TestCase):
    """Verify safe, idempotent in-place migration on copies of the legacy silent_voice.db."""

    def setUp(self):
        self.assertTrue(os.path.exists(ROOT_LEGACY_DB), "Expected original silent_voice.db in project root.")
        self._prev_db = os.environ.get("SILENT_VOICE_DB")
        self._tmp_files = []
        sv_app.reset_rate_limits()
        sv_app.app.config["TESTING"] = True

    def tearDown(self):
        sv_app.reset_rate_limits()
        if self._prev_db is None:
            os.environ.pop("SILENT_VOICE_DB", None)
        else:
            os.environ["SILENT_VOICE_DB"] = self._prev_db
        for p in self._tmp_files:
            try:
                if os.path.exists(p):
                    os.unlink(p)
            except OSError:
                pass

    def _copy_legacy_db(self) -> str:
        tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        tmp.close()
        with contextlib.closing(sqlite3.connect(tmp.name)) as conn:
            conn.executescript(
                """
                CREATE TABLE users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    full_name TEXT NOT NULL,
                    email TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    role TEXT DEFAULT 'learner',
                    preferred_voice TEXT DEFAULT '',
                    speech_rate REAL DEFAULT 1.0,
                    speech_pitch REAL DEFAULT 1.0,
                    auto_speak INTEGER DEFAULT 1,
                    high_contrast INTEGER DEFAULT 0,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP
                );
                CREATE TABLE translation_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    direction TEXT NOT NULL,
                    source_text TEXT NOT NULL,
                    translated_text TEXT NOT NULL,
                    confidence REAL DEFAULT 1.0,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );
                CREATE TABLE learning_progress (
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
                CREATE TABLE favorite_signs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    sign_key TEXT NOT NULL,
                    category TEXT NOT NULL,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(user_id, sign_key),
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );
                CREATE TABLE contact_messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    email TEXT NOT NULL,
                    subject TEXT NOT NULL,
                    message TEXT NOT NULL,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP
                );
                """
            )
        self._tmp_files.append(tmp.name)
        return tmp.name

    def test_clean_copy_of_old_silent_voice_db_migrates_safely_and_idempotently(self):
        copy_path = self._copy_legacy_db()

        with contextlib.closing(sqlite3.connect(copy_path)) as conn:
            pre_tables = {
                r[0]
                for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
            }
            pre_user_cols = {r[1] for r in conn.execute("PRAGMA table_info(users)").fetchall()}

        self.assertTrue(
            {"users", "translation_history", "learning_progress", "favorite_signs", "contact_messages"}.issubset(
                pre_tables
            )
        )
        self.assertNotIn("token_wallets", pre_tables)
        self.assertNotIn("is_admin", pre_user_cols)

        os.environ["SILENT_VOICE_DB"] = copy_path
        db.init_db()
        # Running init_db a second time must be completely idempotent
        db.init_db()

        with contextlib.closing(sqlite3.connect(copy_path)) as conn:
            post_tables = {
                r[0]
                for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
            }
            post_user_cols = {r[1] for r in conn.execute("PRAGMA table_info(users)").fetchall()}

        expected_new_tables = {
            "token_wallets",
            "token_ledger",
            "token_grants",
            "assistant_messages",
            "sign_reviews",
            "video_projects",
            "feedback_reports",
            "improvement_suggestions",
            "retrieval_knowledge_versions",
            "eval_runs",
            "model_change_registry",
        }
        self.assertTrue(expected_new_tables.issubset(post_tables))
        self.assertTrue(
            {"is_admin", "avatar_style", "ai_improvement_consent", "ai_improvement_consent_at"}.issubset(
                post_user_cols
            )
        )

    def test_migrated_copy_preserves_existing_legacy_user_history_progress_and_favorites(self):
        copy_path = self._copy_legacy_db()

        # Seed legacy data matching the exact old schema BEFORE running init_db()
        with contextlib.closing(sqlite3.connect(copy_path)) as conn:
            pw_hash = generate_password_hash("LegacyPass123!")
            cur = conn.execute(
                """
                INSERT INTO users (full_name, email, password_hash, role, preferred_voice, speech_rate, speech_pitch, auto_speak, high_contrast)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                ("Legacy User", "legacy.user@example.com", pw_hash, "learner", "en-US", 1.0, 1.0, 1, 0),
            )
            legacy_uid = cur.lastrowid
            conn.execute(
                "INSERT INTO translation_history (user_id, direction, source_text, translated_text, confidence) VALUES (?, ?, ?, ?, ?)",
                (legacy_uid, "speech_to_sign", "Hello please help", "HELLO PLEASE HELP", 0.95),
            )
            conn.execute(
                "INSERT INTO learning_progress (user_id, sign_key, category, attempts, successes, mastery_score, completed) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (legacy_uid, "HELLO", "word", 2, 2, 0.94, 1),
            )
            conn.execute(
                "INSERT INTO favorite_signs (user_id, sign_key, category) VALUES (?, ?, ?)",
                (legacy_uid, "WATER", "word"),
            )
            conn.execute(
                "INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)",
                ("Legacy Contact", "contact@example.com", "Help", "Pre-migration support message."),
            )
            conn.commit()

        # Migrate the seeded copy
        os.environ["SILENT_VOICE_DB"] = copy_path
        db.init_db()

        migrated_user = db.get_user_by_email("legacy.user@example.com")
        self.assertIsNotNone(migrated_user)
        self.assertEqual(migrated_user["full_name"], "Legacy User")
        self.assertFalse(migrated_user["is_admin"])
        self.assertEqual(migrated_user["avatar_style"], "cyber")
        self.assertFalse(migrated_user["ai_improvement_consent"])

        self.assertEqual(len(db.get_translation_history(migrated_user["id"])), 1)
        prog_rows = db.get_learning_progress(migrated_user["id"])
        self.assertEqual(len(prog_rows), 1)
        self.assertEqual(prog_rows[0]["sign_key"], "HELLO")
        self.assertEqual(db.get_favorite_signs(migrated_user["id"])[0]["sign_key"], "WATER")

        # Verify legacy user can log in, receive daily tokens, and render authenticated pages cleanly
        client = sv_app.app.test_client()
        csrf = client.get("/api/csrf-token").get_json()["csrf_token"]
        login_res = client.post(
            "/api/auth/login",
            json={"email": "legacy.user@example.com", "password": "LegacyPass123!"},
            headers={"X-CSRF-Token": csrf},
        )
        self.assertEqual(login_res.status_code, 200)
        bal = client.get("/api/tokens/balance")
        self.assertEqual(bal.status_code, 200)
        self.assertGreater(bal.get_json()["balance"], 0)
        self.assertEqual(client.get("/dashboard").status_code, 200)
