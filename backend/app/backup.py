"""Online SQLite backup and integrity verification for the production volume."""

from __future__ import annotations

import argparse
import os
import sqlite3
import tempfile
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path


def open_readonly(path: Path) -> sqlite3.Connection:
    # URI-encode paths (including # and ?) and fail on missing inputs.
    return sqlite3.connect(path.resolve(strict=True).as_uri() + "?mode=ro", uri=True, timeout=15)


def require_tracker_schema(db: sqlite3.Connection) -> None:
    tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if not {"schema_migrations", "players", "events"}.issubset(tables):
        raise RuntimeError("Not a migrated VZN tracker database")
    if not db.execute("SELECT 1 FROM schema_migrations LIMIT 1").fetchone():
        raise RuntimeError("VZN migration history is empty")


def backup(source: Path, destination_directory: Path) -> Path:
    """Publish only a fully verified, private online SQLite snapshot."""
    with closing(open_readonly(source)) as source_database:
        require_tracker_schema(source_database)
        destination_directory.mkdir(parents=True, exist_ok=True)
        timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
        destination = destination_directory / f"vzn-{timestamp}.sqlite3"
        if destination.exists():
            raise RuntimeError(f"Backup already exists: {destination}")
        fd, temporary_name = tempfile.mkstemp(prefix=".vzn-incomplete-", suffix=".sqlite3", dir=destination_directory)
        os.close(fd)
        temporary = Path(temporary_name)
        try:
            with closing(sqlite3.connect(temporary, timeout=15)) as snapshot:
                source_database.backup(snapshot)
                # The published file must be self-contained, not depend on a WAL.
                snapshot.execute("PRAGMA journal_mode=DELETE").fetchone()
            verify(temporary)
            with temporary.open("rb") as file:
                os.fsync(file.fileno())
            # Same-filesystem hard link publishes atomically without overwriting
            # another backup even if two processes chose the same timestamp.
            os.link(temporary, destination)
            if os.name == "posix":
                directory_fd = os.open(destination_directory, os.O_RDONLY | os.O_DIRECTORY)
                try:
                    os.fsync(directory_fd)
                finally:
                    os.close(directory_fd)
        finally:
            temporary.unlink(missing_ok=True)
    return destination


def verify(target: Path) -> None:
    with closing(open_readonly(target)) as database:
        database.execute("BEGIN")
        require_tracker_schema(database)
        result = database.execute("PRAGMA integrity_check").fetchone()[0]
    if result != "ok":
        raise RuntimeError("SQLite integrity check failed")


def restore(source: Path, destination: Path) -> None:
    """Restore a verified backup through SQLite's backup API.

    The caller must ensure that no application process is connected to
    ``destination``.  This deliberately does not copy a database or WAL file.
    """

    if source.resolve() == destination.resolve() or (destination.exists() and source.exists() and source.samefile(destination)):
        raise RuntimeError("Backup and restore destination must be different files")
    verify(source)
    destination.parent.mkdir(parents=True, exist_ok=True)
    with closing(open_readonly(source)) as source_database, closing(sqlite3.connect(
        destination, timeout=15
    )) as destination_database, destination_database:
        source_database.backup(destination_database)
        integrity = destination_database.execute("PRAGMA integrity_check").fetchone()[0]
        if integrity != "ok":
            raise RuntimeError(f"Restored database integrity check failed: {integrity}")
        # Historical backups must not resurrect revoked shared passwords or sessions.
        if destination_database.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='member_access'").fetchone():
            destination_database.execute("DELETE FROM admin_sessions WHERE member_group_id IS NOT NULL")
            destination_database.execute("DELETE FROM member_access")
        # A historical snapshot must not reactivate revoked named access.
        if destination_database.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='officer_accounts'").fetchone():
            destination_database.execute("DELETE FROM admin_sessions WHERE account_id IS NOT NULL")
            destination_database.execute("UPDATE officer_accounts SET enabled=0")


def main() -> None:
    parser = argparse.ArgumentParser()
    subcommands = parser.add_subparsers(dest="command", required=True)
    create = subcommands.add_parser("create")
    create.add_argument("--database", type=Path, default=Path("/data/vzn.sqlite3"))
    create.add_argument("--destination", type=Path, default=Path("/data/backups"))
    check = subcommands.add_parser("verify")
    check.add_argument("backup", type=Path)
    restore_command = subcommands.add_parser("restore")
    restore_command.add_argument("backup", type=Path)
    restore_command.add_argument("--database", type=Path, default=Path("/data/vzn.sqlite3"))
    arguments = parser.parse_args()
    if arguments.command == "create":
        print(backup(arguments.database, arguments.destination))
    elif arguments.command == "verify":
        verify(arguments.backup)
        print("ok")
    else:
        restore(arguments.backup, arguments.database)
        print("ok")


if __name__ == "__main__":
    main()
