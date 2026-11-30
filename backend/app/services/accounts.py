"""Owner-managed named credentials; never expose password hashes or generations."""
from __future__ import annotations

import re
import secrets
import uuid
from pydantic import BaseModel, ConfigDict, Field
from typing import Literal

from ..config import Settings
from ..database import connection, transaction
from ..security import hash_password, verify_password

PUBLIC_FIELDS = "id,username,group_id,role,enabled,created_at,updated_at"


class AccountCreate(BaseModel):
    model_config=ConfigDict(extra="forbid")
    username: str=Field(min_length=3,max_length=32,pattern=r"^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,31}$")
    group_id: str=Field(min_length=1,max_length=64)
    role: Literal["officer","analyst"]
    password: str=Field(min_length=14,max_length=512)


class AccountReset(BaseModel):
    model_config=ConfigDict(extra="forbid")
    password: str=Field(min_length=14,max_length=512)


class PersonalPasswordChange(BaseModel):
    model_config=ConfigDict(extra="forbid")
    current_password: str=Field(min_length=1,max_length=512)
    new_password: str=Field(min_length=14,max_length=512)


def credentials(settings: Settings, username: str):
    with connection(settings.database_path) as db:
        return db.execute("""SELECT a.* FROM officer_accounts a JOIN alliance_groups g ON g.id=a.group_id
            WHERE a.username=? COLLATE NOCASE AND a.enabled=1 AND g.status='active'""",(username,)).fetchone()


def _password(settings, password):
    if not password.strip() or verify_password(password,settings.admin_password_hash):
        raise ValueError("Choose a nonblank personal password different from the owner password")
    with connection(settings.database_path) as db:
        shared=db.execute("SELECT password_hash FROM member_access WHERE singleton=1").fetchone()
    if shared and verify_password(password,shared["password_hash"]):
        raise ValueError("Choose a personal password different from the shared member password")
    return hash_password(password)


def _public(db, account_id):
    return dict(db.execute(f"SELECT {PUBLIC_FIELDS} FROM officer_accounts WHERE id=?",(account_id,)).fetchone())


def list_accounts(settings):
    with connection(settings.database_path) as db:
        return [dict(row) for row in db.execute(f"SELECT {PUBLIC_FIELDS} FROM officer_accounts ORDER BY username COLLATE NOCASE")]


def _audit(db, action, account_id, actor="admin"):
    db.execute("INSERT INTO audit_log(action,entity_type,entity_id,actor) VALUES (?,?,?,?)",(action,"officer_account",account_id,actor))


def create(settings,payload:AccountCreate):
    username=payload.username.lower()
    if not re.fullmatch(r"[a-z0-9][a-z0-9_.-]{2,31}",username) or username in ("admin","owner","member","system"):
        raise ValueError("Choose a unique personal username")
    hashed=_password(settings,payload.password)
    account_id=uuid.uuid4().hex
    with transaction(settings.database_path) as db:
        if not db.execute("SELECT 1 FROM alliance_groups WHERE id=? AND status='active'",(payload.group_id,)).fetchone():
            raise ValueError("Select an active group")
        if db.execute("SELECT 1 FROM officer_accounts WHERE username=? COLLATE NOCASE",(username,)).fetchone():
            raise ValueError("Username already exists")
        db.execute("""INSERT INTO officer_accounts(id,username,group_id,role,password_hash,generation)
            VALUES (?,?,?,?,?,?)""",(account_id,username,payload.group_id,payload.role,hashed,secrets.token_urlsafe(32)))
        _audit(db,"account_created",account_id)
        return _public(db,account_id)


def reset(settings,account_id,password):
    hashed=_password(settings,password)
    with transaction(settings.database_path) as db:
        row=db.execute("""SELECT a.id FROM officer_accounts a JOIN alliance_groups g ON g.id=a.group_id
            WHERE a.id=? AND g.status='active'""",(account_id,)).fetchone()
        if not row:
            raise LookupError("Active account group not found")
        db.execute("""UPDATE officer_accounts SET password_hash=?,generation=?,enabled=1,updated_at=CURRENT_TIMESTAMP
            WHERE id=?""",(hashed,secrets.token_urlsafe(32),account_id))
        db.execute("DELETE FROM admin_sessions WHERE account_id=?",(account_id,))
        _audit(db,"account_password_reset",account_id)
        return _public(db,account_id)


def disable(settings,account_id):
    with transaction(settings.database_path) as db:
        if not db.execute("SELECT 1 FROM officer_accounts WHERE id=?",(account_id,)).fetchone():
            raise LookupError("Account not found")
        db.execute("UPDATE officer_accounts SET enabled=0,generation=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",(secrets.token_urlsafe(32),account_id))
        db.execute("DELETE FROM admin_sessions WHERE account_id=?",(account_id,))
        _audit(db,"account_disabled",account_id)
        return _public(db,account_id)


def change_password(settings,session,payload:PersonalPasswordChange):
    row=credentials(settings,session.username)
    if not row or row["id"]!=session.account_id or row["generation"]!=session.account_generation or not verify_password(payload.current_password,row["password_hash"]):
        raise PermissionError("Invalid current credentials")
    if verify_password(payload.new_password,row["password_hash"]):
        raise ValueError("Choose a different password")
    hashed=_password(settings,payload.new_password)
    with transaction(settings.database_path) as db:
        changed=db.execute("""UPDATE officer_accounts SET password_hash=?,generation=?,updated_at=CURRENT_TIMESTAMP
            WHERE id=? AND generation=? AND enabled=1 AND EXISTS(SELECT 1 FROM alliance_groups g WHERE g.id=officer_accounts.group_id AND g.status='active')""",
            (hashed,secrets.token_urlsafe(32),session.account_id,session.account_generation))
        if changed.rowcount!=1:
            raise PermissionError("Account access changed")
        db.execute("DELETE FROM admin_sessions WHERE account_id=?",(session.account_id,))
        _audit(db,"account_password_changed",session.account_id,session.actor)
