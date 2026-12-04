"""Discord OAuth: ephemeral read-only sessions for one configured guild."""
from __future__ import annotations

import asyncio
import hmac
import json
import re
import secrets
import time
from dataclasses import dataclass, field
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request as OutboundRequest, build_opener

from fastapi import Request
from fastapi.responses import RedirectResponse

from ..config import Settings
from ..database import connection
from ..security import token_hash

DISCORD_PATH = "/api/v1/auth/discord"
CALLBACK_PATH = DISCORD_PATH + "/callback"
STATE_COOKIE = "vzn_discord_state"
STATE_TTL = 300
RECHECK_SECONDS = 300
CAPACITY = 1024
SCOPES = "identify guilds.members.read"
SESSION_PREFIX = "discord."
API = "https://discord.com/api/v10"


class DiscordUnavailable(Exception):
    pass


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def discord_json(path: str, *, data=None, token=None) -> dict:
    headers = {"Accept":"application/json", "User-Agent":"VZN Arctic Intelligence OAuth"}
    if data is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    if token is not None:
        headers["Authorization"] = "Bearer " + token
    request = OutboundRequest(API + path, data=urlencode(data).encode() if data is not None else None, headers=headers)
    try:
        with build_opener(NoRedirect()).open(request, timeout=5) as response:
            value = json.loads(response.read(65536))
            if not isinstance(value, dict):
                raise DiscordUnavailable
            return value
    except HTTPError as error:
        if token is not None and error.code in (401, 403, 404):
            return {}
        raise DiscordUnavailable from None
    except (URLError, OSError, ValueError):
        raise DiscordUnavailable from None


@dataclass
class Grant:
    token: str = field(repr=False)
    csrf: str = field(repr=False)
    group_id: str
    expires_at: int
    check_after: int
    lock: asyncio.Lock = field(default_factory=asyncio.Lock, repr=False)


class DiscordAccess:
    # Production runs one worker. Secrets stay in RAM; restart revokes Discord grants.
    def __init__(self, settings: Settings):
        self.settings = settings
        self.pending: dict[str, int] = {}
        self.grants: dict[str, Grant] = {}
        self.requests = asyncio.Semaphore(8)

    def group_id(self) -> str | None:
        settings = self.settings
        if not (settings.discord_client_id and settings.discord_client_secret and settings.discord_guild_id and settings.discord_redirect_uri):
            return None
        if not all(re.fullmatch(r"[0-9]{17,20}", item) for item in (settings.discord_client_id, settings.discord_guild_id)):
            return None
        try:
            uri = urlsplit(settings.discord_redirect_uri)
            if (uri.scheme != "https" or uri.netloc not in settings.allowed_hosts or uri.path != CALLBACK_PATH
                or uri.query or uri.fragment):
                return None
        except ValueError:
            return None
        with connection(settings.database_path) as db:
            rows = db.execute("SELECT id FROM alliance_groups WHERE status='active' AND discord_server_id=? LIMIT 2",
                              (settings.discord_guild_id,)).fetchall()
        return rows[0]["id"] if len(rows) == 1 else None

    def start(self, request: Request) -> RedirectResponse:
        if not self.group_id():
            return RedirectResponse("/login?discord=unavailable", status_code=303)
        now = int(time.time())
        self.pending = {key: expiry for key, expiry in self.pending.items() if expiry > now}
        previous = request.cookies.get(STATE_COOKIE)
        if previous:
            self.pending.pop(token_hash(previous), None)
        if len(self.pending) >= CAPACITY:
            return RedirectResponse("/login?discord=unavailable", status_code=303)
        state = secrets.token_urlsafe(32)
        self.pending[token_hash(state)] = now + STATE_TTL
        location = "https://discord.com/oauth2/authorize?" + urlencode({
            "client_id": self.settings.discord_client_id, "redirect_uri": self.settings.discord_redirect_uri,
            "response_type": "code", "scope": SCOPES, "state": state,
        })
        result = RedirectResponse(location, status_code=303)
        result.set_cookie(STATE_COOKIE, state, max_age=STATE_TTL, path=DISCORD_PATH, httponly=True,
                          secure=self.settings.secure_cookies, samesite="lax")
        return result

    @staticmethod
    def result(error: str | None) -> RedirectResponse:
        result = RedirectResponse("/" if error is None else "/login?discord=" + error, status_code=303)
        result.delete_cookie(STATE_COOKIE, path=DISCORD_PATH, httponly=True, samesite="lax")
        return result

    async def exchange(self, request: Request) -> tuple[str | None, str | None, Grant | None]:
        state = request.query_params.get("state", "")
        cookie = request.cookies.get(STATE_COOKIE, "")
        if not re.fullmatch(r"[A-Za-z0-9_-]{43}", state) or not hmac.compare_digest(state.encode(), cookie.encode()):
            return "invalid", None, None
        if self.pending.pop(token_hash(state), 0) <= int(time.time()):
            return "invalid", None, None
        code = request.query_params.get("code", "")
        if request.query_params.get("error") or not code or len(code) > 1024:
            return "invalid", None, None
        group_id = self.group_id()
        if not group_id:
            return "unavailable", None, None
        try:
            async with self.requests:
                payload = await asyncio.to_thread(discord_json, "/oauth2/token", data={
                    "grant_type":"authorization_code", "client_id":self.settings.discord_client_id,
                    "client_secret":self.settings.discord_client_secret, "redirect_uri":self.settings.discord_redirect_uri,
                    "code":code,
                })
                token, ttl = payload.get("access_token"), payload.get("expires_in")
                scope = payload.get("scope")
                if (not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9._~+/-]{1,2048}={0,2}", token)
                    or str(payload.get("token_type", "")).lower() != "bearer" or type(ttl) is not int or ttl <= 0
                    or not isinstance(scope, str) or "guilds.members.read" not in scope.split()):
                    raise DiscordUnavailable
                expiry = int(time.time()) + min(ttl, self.settings.session_ttl_seconds)
                if not await self._member(token):
                    return "not_member", None, None
        except DiscordUnavailable:
            return "unavailable", None, None
        now = int(time.time())
        self.grants = {key: item for key, item in self.grants.items() if item.expires_at > now}
        if len(self.grants) >= CAPACITY or expiry <= now or self.group_id() != group_id:
            return "unavailable", None, None
        raw = SESSION_PREFIX + secrets.token_urlsafe(48)
        grant = Grant(token, secrets.token_urlsafe(32), group_id, expiry, now + RECHECK_SECONDS)
        self.grants[token_hash(raw)] = grant
        return None, raw, grant

    async def _member(self, token: str) -> bool:
        result = await asyncio.to_thread(discord_json, f"/users/@me/guilds/{self.settings.discord_guild_id}/member", token=token)
        return isinstance(result.get("joined_at"), str) and result.get("pending") is not True

    def forget(self, raw: str) -> None:
        self.grants.pop(token_hash(raw), None)

    def current(self, raw: str) -> Grant | None:
        item = self.grants.get(token_hash(raw))
        if not item or item.expires_at <= int(time.time()) or item.group_id != self.group_id():
            self.forget(raw)
            return None
        return item if item.check_after > int(time.time()) else None

    async def revalidate(self, raw: str) -> None:
        key = token_hash(raw)
        item = self.grants.get(key)
        if not item or item.check_after > int(time.time()):
            return
        async with item.lock:
            if self.grants.get(key) is not item or item.check_after > int(time.time()):
                return
            try:
                async with self.requests:
                    valid = item.expires_at > int(time.time()) and await self._member(item.token)
            except DiscordUnavailable:
                valid = False
            if valid:
                item.check_after = int(time.time()) + RECHECK_SECONDS
            else:
                self.grants.pop(key, None)
