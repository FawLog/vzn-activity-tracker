from dataclasses import replace
from urllib.parse import parse_qs, urlencode, urlsplit

import pytest
from fastapi.testclient import TestClient

from app.factory import create_app
from app.services import discord_auth
from test_api import group_payload
from test_member_access import MEMBER_PASSWORD, sign_in

GUILD = "123456789012345678"
START = "/api/v1/auth/discord/start"
CALLBACK = "/api/v1/auth/discord/callback"


@pytest.fixture
def discord_app(settings, monkeypatch):
    cfg = replace(settings, discord_client_id="234567890123456789", discord_guild_id=GUILD,
                  discord_client_secret="test-only-secret", discord_redirect_uri="https://testserver" + CALLBACK)
    provider = {"member": True, "calls": []}

    def mock_discord(path, *, data=None, token=None):
        provider["calls"].append(path)
        if path == "/oauth2/token":
            assert data["redirect_uri"] == cfg.discord_redirect_uri
            assert data["client_secret"] == cfg.discord_client_secret and data["code"] == "test-code"
            return {"access_token": "test-token", "token_type": "Bearer", "expires_in": 900,
                    "scope": "identify guilds.members.read"}
        assert path == f"/users/@me/guilds/{GUILD}/member" and token == "test-token"
        if provider["member"] is None:
            raise discord_auth.DiscordUnavailable
        return {"joined_at": "2026-01-01T00:00:00Z", "roles":[]} if provider["member"] else {}

    monkeypatch.setattr(discord_auth, "discord_json", mock_discord)
    with TestClient(create_app(cfg)) as admin:
        assert sign_in(admin, "a sufficiently long test password").status_code == 200
        admin.headers["X-CSRF-Token"] = admin.get("/api/v1/auth/csrf").json()["csrf_token"]
        group = admin.post("/api/v1/onboarding/groups", json=group_payload(discord_server_id=GUILD))
        assert group.status_code == 201, group.text
        other = admin.post("/api/v1/groups", json=group_payload("ABC"))
        assert other.status_code == 201, other.text
        yield admin, group.json()["id"], other.json()["id"], provider


def begin(client):
    start = client.get(START, follow_redirects=False)
    assert start.status_code == 303
    dest = urlsplit(start.headers["location"])
    assert dest.netloc == "discord.com"
    params = parse_qs(dest.query)
    assert params["scope"] == ["identify guilds.members.read"]
    assert params["redirect_uri"] == ["https://testserver" + CALLBACK]
    return CALLBACK + "?" + urlencode({"code": "test-code", "state": params["state"][0]})


def test_discord_off_by_default(client):
    assert "discord_enabled" not in client.get("/api/v1/auth/csrf").json()
    assert client.get(START, follow_redirects=False).headers["location"] == "/login?discord=unavailable"


def test_discord_member_read_only_and_local_fallback(discord_app):
    admin, gid, other, _ = discord_app
    assert admin.put("/api/v1/admin/member-access", json={"group_id": gid, "password": MEMBER_PASSWORD}).status_code == 200
    root = f"/api/v1/groups/{gid}"
    aid = admin.get(root + "/alliances").json()["items"][0]["id"]
    draft = admin.post(root + f"/alliances/{aid}/events", json={"event_type":"bear_trap","occurred_on":"2026-11-25"})
    assert draft.status_code == 201, draft.text
    with TestClient(admin.app) as viewer:
        assert viewer.get("/api/v1/auth/csrf").json()["discord_enabled"]
        path = begin(viewer)
        old_cookie = viewer.cookies.get("vzn_session")
        assert viewer.get(path, follow_redirects=False).headers["location"] == "/"
        assert old_cookie != viewer.cookies.get("vzn_session")
        session = viewer.get("/api/v1/auth/session").json()
        assert session["role"] == "member"
        assert [row["id"] for row in viewer.get("/api/v1/groups").json()["items"]] == [gid]
        assert viewer.get(root + "/overview").status_code == 200
        assert viewer.get(f"/api/v1/groups/{other}").status_code == 403
        assert viewer.get(root + "/events/" + draft.json()["id"]).status_code == 404
        assert viewer.get("/api/v1/admin/member-access").status_code == 403
        csrf = {"X-CSRF-Token": session["csrf_token"]}
        assert viewer.post(root + "/players", json={"fid":"test","nickname":"Write"}, headers=csrf).status_code == 403
        assert viewer.post("/api/v1/auth/logout", headers=csrf).status_code == 204
        assert viewer.get(root + "/overview").status_code == 401
        assert viewer.get(path, follow_redirects=False).headers["location"] == "/login?discord=invalid"
        assert sign_in(viewer, MEMBER_PASSWORD).json()["role"] == "member"
    assert admin.get("/api/v1/auth/session").json()["role"] == "admin"


def test_discord_state_bound_to_browser_and_nonmember_denied(discord_app):
    admin, _, _, provider = discord_app
    with TestClient(admin.app) as viewer, TestClient(admin.app) as other:
        path = begin(viewer)
        assert other.get(path, follow_redirects=False).headers["location"] == "/login?discord=invalid"
        assert provider["calls"] == []
        provider["member"] = False
        assert viewer.get(path, follow_redirects=False).headers["location"] == "/login?discord=not_member"
        assert viewer.get("/api/v1/groups").status_code == 401


@pytest.mark.parametrize("member", [False, None])
def test_discord_revoked_or_unavailable_after_recheck(discord_app, member, monkeypatch):
    admin, gid, _, provider = discord_app
    monkeypatch.setattr(discord_auth, "RECHECK_SECONDS", 0)
    with TestClient(admin.app) as viewer:
        assert viewer.get(begin(viewer), follow_redirects=False).headers["location"] == "/"
        provider["member"] = member
        assert viewer.get(f"/api/v1/groups/{gid}").status_code == 401
        assert viewer.get("/api/v1/auth/session").json()["authenticated"] is False
