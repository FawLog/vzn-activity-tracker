"""Opaque server-side sessions, CSRF validation, and login throttling."""

from __future__ import annotations

import hmac
import secrets
import time
from dataclasses import dataclass

from fastapi import HTTPException, Request, Response, status

from ..config import Settings
from ..database import connection, transaction
from ..security import hash_password, keyed_identifier, token_hash, verify_password

COOKIE_NAME = "vzn_session"
MAX_ANONYMOUS_SESSIONS = 2048


@dataclass(frozen=True)
class Session:
    raw_token: str
    csrf_token: str
    is_authenticated: bool
    expires_at: int
    member_group_id: str | None = None

    @property
    def role(self) -> str | None:
        return "member" if self.member_group_id else "admin" if self.is_authenticated else None


def _set_cookie(response: Response, settings: Settings, raw_token: str) -> None:
    response.set_cookie(
        key=COOKIE_NAME,
        value=raw_token,
        max_age=settings.session_ttl_seconds,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="lax",
        path="/",
    )


def create_session(settings: Settings, response: Response, *, authenticated: bool = False, member_group_id: str | None = None, member_generation: str | None = None) -> Session:
    now = int(time.time())
    raw_token = secrets.token_urlsafe(48)
    csrf = secrets.token_urlsafe(32)
    expires_at = now + settings.session_ttl_seconds
    with transaction(settings.database_path) as connection:
        connection.execute("DELETE FROM admin_sessions WHERE expires_at <= ?", (now,))
        connection.execute(
            """
            INSERT INTO admin_sessions(token_hash, csrf_token, is_authenticated, created_at, updated_at, expires_at, member_group_id, member_generation)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (token_hash(raw_token), csrf, int(authenticated), now, now, expires_at, member_group_id, member_generation),
        )
        if not authenticated and member_group_id is None:
            connection.execute(
                """
                DELETE FROM admin_sessions
                WHERE token_hash IN (
                  SELECT token_hash
                  FROM admin_sessions
                  WHERE is_authenticated = 0 AND member_group_id IS NULL
                  ORDER BY created_at DESC, rowid DESC
                  LIMIT -1 OFFSET ?
                )
                """,
                (MAX_ANONYMOUS_SESSIONS,),
            )
    _set_cookie(response, settings, raw_token)
    return Session(raw_token, csrf, authenticated or member_group_id is not None, expires_at, member_group_id)


def load_session(request: Request, settings: Settings) -> Session | None:
    raw_token = request.cookies.get(COOKIE_NAME, "")
    if not raw_token:
        return None
    now = int(time.time())
    with connection(settings.database_path) as database:
        row = database.execute(
            """
            SELECT s.csrf_token, s.is_authenticated, s.expires_at, s.member_group_id,
                   EXISTS(SELECT 1 FROM member_access m JOIN alliance_groups g ON g.id=m.group_id
                          WHERE m.group_id=s.member_group_id AND m.generation=s.member_generation AND g.status='active') AS member_valid
            FROM admin_sessions s
            WHERE s.token_hash = ? AND s.expires_at > ?
            """,
            (token_hash(raw_token), now),
        ).fetchone()
    if row is None or (row["member_group_id"] is not None and not row["member_valid"]):
        return None
    return Session(raw_token, row["csrf_token"], bool(row["is_authenticated"] or row["member_valid"]), row["expires_at"], row["member_group_id"])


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
    return session


def require_group_reader(request: Request, settings: Settings, group_id: str) -> Session:
    session = require_authenticated(request, settings)
    if session.role == "member" and (request.method != "GET" or session.member_group_id != group_id):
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
) -> Session:
    with transaction(settings.database_path) as connection:
        connection.execute(
            "DELETE FROM admin_sessions WHERE token_hash = ?",
            (token_hash(previous_session.raw_token),),
        )
    return create_session(settings, response, authenticated=member_group_id is None, member_group_id=member_group_id, member_generation=member_generation)


def destroy_session(settings: Settings, response: Response, session: Session) -> None:
    with transaction(settings.database_path) as connection:
        connection.execute(
            "DELETE FROM admin_sessions WHERE token_hash = ?",
            (token_hash(session.raw_token),),
        )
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


def member_credentials(settings: Settings):
    with connection(settings.database_path) as db:
        return db.execute("""SELECT m.group_id,m.password_hash,m.generation FROM member_access m
            JOIN alliance_groups g ON g.id=m.group_id WHERE m.singleton=1 AND g.status='active'""").fetchone()


def member_access_status(settings: Settings) -> dict:
    with connection(settings.database_path) as db:
        row=db.execute("SELECT group_id FROM member_access WHERE singleton=1").fetchone()
    return {"enabled": row is not None, "group_id": row["group_id"] if row else None}


def configure_member_access(settings: Settings, group_id: str, password: str) -> dict:
    if not password.strip() or verify_password(password, settings.admin_password_hash):
        raise ValueError("Choose a nonblank password different from the administrator password")
    hashed=hash_password(password)
    with transaction(settings.database_path) as db:
        if not db.execute("SELECT 1 FROM alliance_groups WHERE id=? AND status='active'",(group_id,)).fetchone():
            raise ValueError("Select an active group")
        db.execute("DELETE FROM admin_sessions WHERE member_group_id IS NOT NULL")
        db.execute("""INSERT INTO member_access(singleton,group_id,password_hash,generation) VALUES (1,?,?,?)
            ON CONFLICT(singleton) DO UPDATE SET group_id=excluded.group_id,password_hash=excluded.password_hash,generation=excluded.generation""",(group_id,hashed,secrets.token_urlsafe(32)))
        db.execute("INSERT INTO audit_log(action,entity_type,entity_id,actor) VALUES ('member_access_updated','alliance_group',?,'admin')",(group_id,))
    return {"enabled":True,"group_id":group_id}


def disable_member_access(settings: Settings) -> dict:
    with transaction(settings.database_path) as db:
        row=db.execute("SELECT group_id FROM member_access WHERE singleton=1").fetchone()
        db.execute("DELETE FROM admin_sessions WHERE member_group_id IS NOT NULL")
        db.execute("DELETE FROM member_access")
        if row:
            db.execute("INSERT INTO audit_log(action,entity_type,entity_id,actor) VALUES ('member_access_disabled','alliance_group',?,'admin')",(row["group_id"],))
    return {"enabled":False,"group_id":None}
