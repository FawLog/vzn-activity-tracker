"""Regression for the CI-only SQLite retry checkpoint without a browser."""
import os
import sqlite3
import subprocess
import sys
from pathlib import Path
import pytest
from app.database import migrate,transaction

SCRIPT=Path(__file__).resolve().parents[2]/"frontend"/"e2e"/"fixture_checkpoint.py"
KEY="a"*64

def test_retry_checkpoint_restores_exact_pre_attempt_state(tmp_path):
    path=tmp_path/"vzn-e2e.sqlite3"
    migrate(str(path))
    env={**os.environ,"APP_ENV":"test","DATABASE_PATH":str(path),"RUNNER_TEMP":str(tmp_path)}
    env.pop("E2E_BASE_URL",None)
    def run(op,**overrides):
        return subprocess.run([sys.executable,str(SCRIPT),op,KEY],env={**env,**overrides},capture_output=True)
    with transaction(str(path)) as db:
        db.execute("INSERT INTO players(fid,nickname) VALUES ('before','Before')")
    assert run("save").returncode==0
    with transaction(str(path)) as db:
        db.execute("INSERT INTO players(fid,nickname) VALUES ('partial','Failed attempt')")
    assert run("restore").returncode==0
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT fid FROM players").fetchall()==[("before",)]
    assert run("restore",APP_ENV="production").returncode!=0
    assert run("restore",E2E_BASE_URL="https://example.test").returncode!=0
    assert run("discard").returncode==0
    assert not list(tmp_path.glob("vzn-e2e-retry-*.sqlite3"))
