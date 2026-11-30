"""Private, ephemeral retry checkpoints for the isolated GitHub test database.

Not an application or production restore tool. Serial Playwright workers call
this before tests; SQLite's backup API takes/restores a consistent snapshot.
"""
import os
import re
import sqlite3
import sys
from contextlib import closing
from pathlib import Path

def paths(key):
    if (os.environ.get("APP_ENV")!="test" or os.environ.get("E2E_BASE_URL")
            or not os.environ.get("RUNNER_TEMP") or not os.environ.get("DATABASE_PATH")
            or not re.fullmatch(r"[a-f0-9]{64}",key)):
        raise RuntimeError("Checkpoint requires the isolated CI test database")
    root=Path(os.environ["RUNNER_TEMP"]).resolve(strict=True)
    db=Path(os.environ["DATABASE_PATH"])
    if db.is_symlink() or db.resolve(strict=True)!=root/"vzn-e2e.sqlite3" or not db.is_file():
        raise RuntimeError("Unexpected test database path")
    target=root/f"vzn-e2e-retry-{key}.sqlite3"
    if target.is_symlink():
        raise RuntimeError("Unexpected checkpoint symlink")
    return db,target

def connect(path,mode):
    return sqlite3.connect(path.resolve(strict=True).as_uri()+"?mode="+mode,uri=True,timeout=15)

def checkpoint(operation,key):
    db,target=paths(key)
    if operation=="discard":
        target.unlink(missing_ok=True)
        return
    if operation=="save":
        fd=os.open(target,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        os.close(fd)
        try:
            with closing(connect(db,"ro")) as source,closing(connect(target,"rw")) as destination:
                source.backup(destination)
                destination.execute("PRAGMA journal_mode=DELETE").fetchone()
                if destination.execute("PRAGMA integrity_check").fetchone()[0]!="ok":
                    raise RuntimeError("Retry checkpoint verification failed")
        except BaseException:
            target.unlink(missing_ok=True)
            raise
    elif operation=="restore":
        with closing(connect(target,"ro")) as source,closing(connect(db,"rw")) as destination:
            if source.execute("PRAGMA integrity_check").fetchone()[0]!="ok":
                raise RuntimeError("Retry checkpoint is not valid")
            source.backup(destination)
    else:
        raise ValueError("Unknown checkpoint operation")

if __name__=="__main__":
    if len(sys.argv)!=3:
        raise SystemExit("Expected operation and checkpoint key")
    checkpoint(*sys.argv[1:])
