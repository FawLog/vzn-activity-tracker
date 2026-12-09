"""Opaque server-side sessions, CSRF validation, and login throttling."""

from __future__ import annotations

import hmac
import secrets
import time
from dataclasses import dataclass

from fastapi import HTTPException, Request, Response, status

from ..config import Settings
from ..database import connection, transaction, audit_actor
from .discord_auth import SESSION_PREFIX
from ..security import hash_member_password, keyed_identifier, normalize_group_login, token_hash, verify_password

COOKIE_NAME = "vzn_session"
MAX_ANONYMOUS_SESSIONS = 2048


@dataclass(frozen=True)
class Session:
    raw_token: str
    csrf_token: str
    is_authenticated: bool
    expires_at: int
    member_group_id: str | None = None
    account_id: str | None = None
    account_role: str | None = None
    account_group_id: str | None = None
    username: str | None = None
    account_generation: str | None = None

    @property
    def role(self) -> str | None:
        return self.account_role if self.account_id else "member" if self.member_group_id else "admin" if self.is_authenticated else None

    @property
    def group_id(self) -> str | None:
        return self.account_group_id if self.account_id else self.member_group_id

    @property
    def read_only(self) -> bool:
        return self.role in ("member","analyst")

    @property
    def actor(self) -> str:
        return f"{self.account_role}:{self.username}" if self.account_id else "admin"


def set_session_cookie(response: Response, settings: Settings, raw_token: str, *, max_age: int | None = None) -> None:
    response.set_cookie(
        key=COOKIE_NAME,
        value=raw_token,
        max_age=settings.session_ttl_seconds if max_age is None else max_age,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="lax",
        path="/",
    )


def create_session(settings: Settings, response: Response, *, authenticated: bool = False, member_group_id: str | None = None, member_generation: str | None = None, account_id: str | None = None, account_generation: str | None = None) -> Session:
    now = int(time.time())
    raw_token = secrets.token_urlsafe(48)
    csrf = secrets.token_urlsafe(32)
    expires_at = now + settings.session_ttl_seconds
    with transaction(settings.database_path) as connection:
        account=None
        if account_id is not None:
            account=connection.execute("""SELECT a.* FROM officer_accounts a JOIN alliance_groups g ON g.id=a.group_id
                WHERE a.id=? AND a.generation=? AND a.enabled=1 AND g.status='active'""",(account_id,account_generation)).fetchone()
            if account is None or authenticated or member_group_id is not None:
                raise HTTPException(status_code=401,detail="Invalid credentials")
        connection.execute("DELETE FROM admin_sessions WHERE expires_at <= ?", (now,))
        connection.execute(
            """
            INSERT INTO admin_sessions(token_hash, csrf_token, is_authenticated, created_at, updated_at, expires_at, member_group_id, member_generation, account_id, account_generation)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (token_hash(raw_token), csrf, int(authenticated), now, now, expires_at, member_group_id, member_generation, account_id, account_generation),
        )
        if account is not None:
            connection.execute("INSERT INTO audit_log(action,entity_type,entity_id,actor) VALUES ('account_signed_in','officer_account',?,?)",
                (account_id,f"{account['role']}:{account['username']}"))
        if not authenticated and member_group_id is None and account_id is None:
            connection.execute(
                """
                DELETE FROM admin_sessions
                WHERE token_hash IN (
                  SELECT token_hash
                  FROM admin_sessions
                  WHERE is_authenticated = 0 AND member_group_id IS NULL AND account_id IS NULL
                  ORDER BY created_at DESC, rowid DESC
                  LIMIT -1 OFFSET ?
                )
                """,
                (MAX_ANONYMOUS_SESSIONS,),
            )
    set_session_cookie(response, settings, raw_token)
    return Session(raw_token, csrf, authenticated or member_group_id is not None or account is not None, expires_at, member_group_id,
                   account_id,account["role"] if account else None,account["group_id"] if account else None,
                   account["username"] if account else None,account_generation)


def load_session(request: Request, settings: Settings) -> Session | None:
    raw_token = request.cookies.get(COOKIE_NAME, "")
    if not raw_token:
        return None
    if raw_token.startswith(SESSION_PREFIX):
        grant = request.app.state.discord_access.current(raw_token)
        return Session(raw_token, grant.csrf, True, grant.expires_at, grant.group_id) if grant else None
    now = int(time.time())
    with connection(settings.database_path) as database:
        row = database.execute(
            """
            SELECT s.csrf_token, s.is_authenticated, s.expires_at, s.member_group_id,
                   s.account_id,s.account_generation,a.role AS account_role,a.group_id AS account_group_id,a.username,
                   (a.id IS NOT NULL AND a.enabled=1 AND a.generation=s.account_generation AND g2.status='active') AS account_valid,
                   EXISTS(SELECT 1 FROM member_access m JOIN alliance_groups g ON g.id=m.group_id
                          WHERE m.group_id=s.member_group_id AND m.generation=s.member_generation AND g.status='active') AS member_valid
            FROM admin_sessions s
            LEFT JOIN officer_accounts a ON a.id=s.account_id
            LEFT JOIN alliance_groups g2 ON g2.id=a.group_id
            WHERE s.token_hash = ? AND s.expires_at > ?
            """,
            (token_hash(raw_token), now),
        ).fetchone()
    if row is None or (row["member_group_id"] is not None and not row["member_valid"]) or (row["account_id"] is not None and not row["account_valid"]):
        return None
    return Session(raw_token, row["csrf_token"], bool(row["is_authenticated"] or row["member_valid"] or row["account_valid"]), row["expires_at"], row["member_group_id"],
                   row["account_id"],row["account_role"],row["account_group_id"],row["username"],row["account_generation"])


def require_session(request: Request, settings: Settings) -> Session:
    session = load_session(request, settings)
    if session is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    return session


def require_authenticated(request: Request, settings: Settings) -> Session:
    session = require_session(request, settings)
    if not session.is_authenticated:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    return session


def require_admin(request: Request, settings: Settings) -> Session:
    session = require_authenticated(request, settings)
    if session.role != "admin":
        raise HTTPException(status_code=403, detail="Administrator access required")
    audit_actor.set(session.actor)
    return session


def require_operator(request: Request, settings: Settings, group_id: str | None = None) -> Session:
    session=require_authenticated(request,settings)
    if session.role=="admin" or (session.role=="officer" and (group_id is None or session.group_id==group_id)):
        audit_actor.set(session.actor)
        return session
    raise HTTPException(status_code=403,detail="Officer access required for this group")


def require_group_reader(request: Request, settings: Settings, group_id: str) -> Session:
    session = require_authenticated(request, settings)
    if session.role != "admin" and (request.method != "GET" or session.group_id != group_id):
        raise HTTPException(status_code=403, detail="Access denied for this group or operation")
    return session


def require_csrf(request: Request, session: Session) -> None:
    supplied = request.headers.get("X-CSRF-Token", "")
    if not supplied or not hmac.compare_digest(session.csrf_token, supplied):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid CSRF token")


def rotate_authenticated_session(
    settings: Settings,
    response: Response,
    previous_session: Session,
    *, member_group_id: str | None = None, member_generation: str | None = None,
    account_id: str | None = None, account_generation: str | None = None,
) -> Session:
    with transaction(settings.database_path) as connection:
        connection.execute(
            "DELETE FROM admin_sessions WHERE token_hash = ?",
            (token_hash(previous_session.raw_token),),
        )
    return create_session(settings, response, authenticated=member_group_id is None and account_id is None, member_group_id=member_group_id, member_generation=member_generation,account_id=account_id,account_generation=account_generation)


def destroy_session(settings: Settings, response: Response, session: Session) -> None:
    with transaction(settings.database_path) as connection:
        connection.execute(
            "DELETE FROM admin_sessions WHERE token_hash = ?",
            (token_hash(session.raw_token),),
        )
        if session.account_id and connection.execute("SELECT changes()").fetchone()[0]:
            connection.execute("INSERT INTO audit_log(action,entity_type,entity_id,actor) VALUES ('account_signed_out','officer_account',?,?)",
                (session.account_id,session.actor))
    response.delete_cookie(COOKIE_NAME, path="/")


def client_ip(request: Request, settings: Settings) -> str:
    peer = request.client.host if request.client else "unknown"
    if peer in settings.trusted_proxies:
        forwarded = request.headers.get("X-Forwarded-For", "")
        first = forwarded.split(",", 1)[0].strip()
        if first:
            return first
    return peer


def login_is_blocked(request: Request, settings: Settings) -> bool:
    now = int(time.time())
    key = keyed_identifier(client_ip(request, settings), settings.session_secret)
    with connection(settings.database_path) as database:
        row = database.execute(
            "SELECT blocked_until FROM login_attempts WHERE client_key = ?",
            (key,),
        ).fetchone()
    return bool(row and row["blocked_until"] and row["blocked_until"] > now)


def record_login_failure(request: Request, settings: Settings) -> None:
    now = int(time.time())
    key = keyed_identifier(client_ip(request, settings), settings.session_secret)
    with transaction(settings.database_path) as connection:
        connection.execute(
            """
            DELETE FROM login_attempts
            WHERE window_started_at < ?
              AND (blocked_until IS NULL OR blocked_until <= ?)
            """,
            (now - settings.login_window_seconds, now),
        )
        row = connection.execute(
            "SELECT failure_count, window_started_at FROM login_attempts WHERE client_key = ?",
            (key,),
        ).fetchone()
        if row is None or now - row["window_started_at"] >= settings.login_window_seconds:
            failure_count = 1
            window_started_at = now
        else:
            failure_count = row["failure_count"] + 1
            window_started_at = row["window_started_at"]
        blocked_until = (
            now + settings.login_window_seconds
            if failure_count >= settings.login_max_attempts
            else None
        )
        connection.execute(
            """
            INSERT INTO login_attempts(client_key, failure_count, window_started_at, blocked_until)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(client_key) DO UPDATE SET
              failure_count = excluded.failure_count,
              window_started_at = excluded.window_started_at,
              blocked_until = excluded.blocked_until
            """,
            (key, failure_count, window_started_at, blocked_until),
        )


def clear_login_failures(request: Request, settings: Settings) -> None:
    key = keyed_identifier(client_ip(request, settings), settings.session_secret)
    with transaction(settings.database_path) as connection:
        connection.execute("DELETE FROM login_attempts WHERE client_key = ?", (key,))


def member_credentials(settings: Settings, group_name: str | None = None):
    with connection(settings.database_path) as db:
        rows = db.execute("""SELECT m.group_id,m.password_hash,m.generation,g.name AS group_name
            FROM member_access m JOIN alliance_groups g ON g.id=m.group_id WHERE g.status='active'""").fetchall()
    # Older clients omit the group name. Keep that shortcut only while there is
    # a single configured group; never choose one arbitrarily once there are two.
    if group_name is not None:
        key = normalize_group_login(group_name)
        rows = [row for row in rows if normalize_group_login(row["group_name"]) == key]
    return rows[0] if len(rows) == 1 else None


def member_password_group_count(settings: Settings) -> int:
    with connection(settings.database_path) as db:
        return int(db.execute("""SELECT COUNT(*) FROM member_access m JOIN alliance_groups g
            ON g.id=m.group_id WHERE g.status='active'""").fetchone()[0])


def member_access_status(settings: Settings, group_id: str | None = None) -> dict:
    if group_id is None:
        row = member_credentials(settings)
    else:
        with connection(settings.database_path) as db:
            row = db.execute("""SELECT m.group_id FROM member_access m JOIN alliance_groups g ON g.id=m.group_id
                WHERE m.group_id=? AND g.status='active'""", (group_id,)).fetchone()
    return {"enabled": row is not None, "group_id": row["group_id"] if row else None}


def configure_member_access(settings: Settings, group_id: str, password: str) -> dict:
    if not password.strip() or verify_password(password, settings.admin_password_hash):
        raise ValueError("Choose a nonblank password different from the administrator password")
    hashed=hash_member_password(password)
    with transaction(settings.database_path) as db:
        groups = db.execute("SELECT id,name FROM alliance_groups WHERE status='active'").fetchall()
        group = next((row for row in groups if row["id"] == group_id), None)
        if group is None:
            raise ValueError("Select an active group")
        key = normalize_group_login(group["name"])
        if any(row["id"] != group_id and normalize_group_login(row["name"]) == key for row in groups):
            raise ValueError("Active groups must have unique names for password sign-in")
        other_passwords = db.execute("SELECT password_hash FROM member_access WHERE group_id<>?", (group_id,))
        if any(verify_password(password, row["password_hash"]) for row in other_passwords):
            raise ValueError("Choose a different password for each group")
        officers = db.execute("SELECT password_hash FROM officer_accounts WHERE enabled=1")
        if any(verify_password(password, row["password_hash"]) for row in officers):
            raise ValueError("Choose a shared password different from personal account passwords")
        db.execute("""INSERT INTO member_access(group_id,password_hash,generation) VALUES (?,?,?)
            ON CONFLICT(group_id) DO UPDATE SET password_hash=excluded.password_hash,generation=excluded.generation""",
            (group_id,hashed,secrets.token_urlsafe(32)))
        db.execute("DELETE FROM admin_sessions WHERE member_group_id=?", (group_id,))
        db.execute("INSERT INTO audit_log(action,entity_type,entity_id,actor) VALUES ('member_access_updated','alliance_group',?,'admin')",(group_id,))
    return {"enabled":True,"group_id":group_id}


def disable_member_access(settings: Settings, group_id: str | None = None) -> dict:
    with transaction(settings.database_path) as db:
        if group_id is None:
            rows = db.execute("SELECT group_id FROM member_access LIMIT 2").fetchall()
            if len(rows) > 1:
                raise ValueError("Select the group whose password access should be disabled")
            group_id = rows[0]["group_id"] if rows else None
        if group_id is not None:
            db.execute("DELETE FROM admin_sessions WHERE member_group_id=?", (group_id,))
            if db.execute("DELETE FROM member_access WHERE group_id=?", (group_id,)).rowcount:
                db.execute("INSERT INTO audit_log(action,entity_type,entity_id,actor) VALUES ('member_access_disabled','alliance_group',?,'admin')",(group_id,))
    return {"enabled":False,"group_id":None}
