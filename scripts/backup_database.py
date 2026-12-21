"""Create a consistent SQLite backup for SILENT VOICE."""
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path


def main() -> None:
    source = os.environ.get("SILENT_VOICE_DB", "").strip()
    if not source:
        source = str(Path(__file__).resolve().parents[1] / "silent_voice.db")

    output_dir = Path(os.environ.get("SILENT_VOICE_BACKUP_DIR", "backups")).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    destination = output_dir / f"silent_voice_{stamp}.db"

    source_connection = sqlite3.connect(source)
    destination_connection = sqlite3.connect(str(destination))
    try:
        source_connection.backup(destination_connection)
        print(destination)
    finally:
        destination_connection.close()
        source_connection.close()


if __name__ == "__main__":
    main()
