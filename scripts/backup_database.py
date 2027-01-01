"""Create a consistent SQLite backup for SIGNEXA."""
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path


def main() -> None:
    source = os.environ.get("SIGNEXA_DB", "").strip()
    if not source:
        source = str(Path(__file__).resolve().parents[1] / "signexa.db")

    output_dir = Path(os.environ.get("SIGNEXA_BACKUP_DIR", "backups")).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    destination = output_dir / f"signexa_{stamp}.db"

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
