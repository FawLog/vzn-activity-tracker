from fastapi.testclient import TestClient
from app.database import connection
from app.security import token_hash
from test_api import create_onboarded_group,group_payload
from publication_helpers import publish_saved

PASSWORD="test-only personal password 123"
RESET="test-only replacement password 456"
ACCOUNTS="/api/v1/admin/accounts"

def login(client,username,password=PASSWORD):
    csrf=client.get("/api/v1/auth/csrf").json()["csrf_token"]
    response=client.post("/api/v1/auth/login",json={"username":username,"password":password},headers={"X-CSRF-Token":csrf})
    if response.status_code==200:
        client.headers["X-CSRF-Token"]=response.json()["csrf_token"]
    return response

def create(admin,gid,name,role="officer"):
    response=admin.post(ACCOUNTS,json={"username":name,"group_id":gid,"role":role,"password":PASSWORD})
    assert response.status_code==201,response.text
    data=response.json()
    assert "password_hash" not in data and "generation" not in data and "password" not in data
    return data

def test_personal_roles_scope_csrf_and_attributed_mutations(authenticated_client,settings):
    owner=authenticated_client
    gid=create_onboarded_group(owner)["id"]
    other=owner.post("/api/v1/groups",json=group_payload("ABC")).json()["id"]
    root=f"/api/v1/groups/{gid}"
    otherroot=f"/api/v1/groups/{other}"
    aid=owner.get(root+"/alliances").json()["items"][0]["id"]
    otheraid=owner.get(otherroot+"/alliances").json()["items"][0]["id"]
    officer=create(owner,gid,"North.Officer")
    analyst=create(owner,gid,"analyst-one","analyst")
    assert officer["username"]=="north.officer"
    assert owner.post(ACCOUNTS,json={"username":"NORTH.OFFICER","group_id":gid,"role":"officer","password":PASSWORD}).status_code==409
    assert owner.post(ACCOUNTS,json={"username":"bad-role","group_id":gid,"role":"admin","password":PASSWORD}).status_code==422
    assert owner.post(ACCOUNTS,json={"username":"same-owner","group_id":gid,"role":"officer","password":"a sufficiently long test password"}).status_code==409
    assert owner.post(ACCOUNTS,json={"username":"no-csrf","group_id":gid,"role":"officer","password":PASSWORD},headers={"X-CSRF-Token":"wrong"}).status_code==403
    o=TestClient(owner.app); a=TestClient(owner.app)
    assert login(o,"NORTH.OFFICER").json()["role"]=="officer"
    assert login(a,"analyst-one").json()["role"]=="analyst"
    assert o.get("/api/v1/auth/session").json()["username"]=="north.officer"
    with connection(settings.database_path) as db:
        stored=db.execute("SELECT is_authenticated,member_group_id,account_id FROM admin_sessions WHERE token_hash=?",(token_hash(o.cookies.get("vzn_session")),)).fetchone()
        assert tuple(stored)==(0,None,officer["id"])
    for client in (o,a):
        assert [g["id"] for g in client.get("/api/v1/groups").json()["items"]]==[gid]
        for path in (otherroot,otherroot+"/players",otherroot+"/analytics?start=2026-01-01&end=2026-01-31",ACCOUNTS,"/api/v1/admin/audit","/api/v1/admin/member-access","/api/v1/version","/api/v1/onboarding"):
            assert client.get(path).status_code==403,path
        assert client.post(ACCOUNTS,json={"username":"evil","group_id":gid,"role":"officer","password":PASSWORD}).status_code==403
        assert client.patch(root,json={"name":"Unauthorized"}).status_code==403
        assert client.post(root+"/alliances",json={"name":"Academy","tag":"ACA","state_id":"1001"}).status_code==403
        assert client.post(ACCOUNTS+"/"+officer["id"]+"/disable").status_code==403
        assert client.post(otherroot+"/players",json={"fid":"evil","nickname":"Evil"}).status_code==403
        assert client.post(otherroot+"/alliances/"+otheraid+"/events",json={"event_type":"alliance_championship","occurred_on":"2026-01-01"}).status_code==403
    assert a.get(root+"/players?technical=true").status_code==403
    assert a.get(root+"/membership-review").status_code==403
    assert a.get("/api/v1/ocr/status").status_code==403
    assert a.post(root+"/players",json={"fid":"no","nickname":"No"}).status_code==403
    assert o.post(root+"/players",json={"fid":"p","nickname":"Player"},headers={"X-CSRF-Token":"wrong"}).status_code==403
    assert o.post(root+"/players",json={"fid":"p","nickname":"Player"}).status_code==201
    event=o.post(root+"/alliances/"+aid+"/events",json={"event_type":"alliance_championship","occurred_on":"2026-11-25"})
    assert event.status_code==201,event.text
    eid=event.json()["id"]; eroot=root+"/events/"+eid
    assert a.get(eroot).status_code==404
    assert a.get(eroot+"/editor").status_code==404
    assert a.post(eroot+"/manage",json={"action":"delete","confirmed":True}).status_code==403
    session=o.get(eroot+"/editor").json()["sessions"][0]
    assert o.put(eroot+"/sessions/"+session["id"],json={"revision":session["revision"],"rows":[{"fid":"p","nickname":"Player","registration":"registered"}]}).status_code==200
    assert publish_saved(o,eroot).status_code==200
    assert a.get(eroot).status_code==200
    audit=owner.get("/api/v1/admin/audit").json()["items"]
    for action in ("created","session_saved","published"):
        assert any(r["entity_id"]==eid and r["action"]==action and r["actor"]=="officer:north.officer" for r in audit),(action,audit)
    assert any(r["entity_id"]==gid+":p" and r["actor"]=="officer:north.officer" for r in audit)
    assert owner.get("/api/v1/auth/session").json()["role"]=="admin"


def test_personal_password_revocation_reset_and_archive(authenticated_client,settings):
    owner=authenticated_client
    gid=create_onboarded_group(owner)["id"];root=f"/api/v1/groups/{gid}"
    account=create(owner,gid,"alice")
    first=TestClient(owner.app); second=TestClient(owner.app)
    assert login(first,"alice").status_code==200
    assert login(second,"alice").status_code==200
    assert first.post("/api/v1/auth/password",json={"current_password":PASSWORD,"new_password":RESET},headers={"X-CSRF-Token":"wrong"}).status_code==403
    assert first.post("/api/v1/auth/password",json={"current_password":"wrong","new_password":RESET}).status_code==403
    assert first.post("/api/v1/auth/password",json={"current_password":PASSWORD,"new_password":RESET}).status_code==204
    assert second.get(root).status_code==401
    assert login(first,"alice",PASSWORD).status_code==401
    assert login(first,"alice",RESET).status_code==200
    assert owner.post(ACCOUNTS+"/"+account["id"]+"/disable").status_code==200
    assert first.get(root).status_code==401
    assert login(first,"alice",RESET).status_code==401
    assert owner.put(ACCOUNTS+"/"+account["id"]+"/password",json={"password":PASSWORD}).status_code==200
    assert login(first,"alice",PASSWORD).status_code==200
    assert owner.patch(root,json={"status":"archived","confirm_archive":True}).status_code==200
    assert first.get(root).status_code==401
    assert owner.patch(root,json={"status":"active"}).status_code==200
    assert first.get(root).status_code==401
    assert login(first,"alice",PASSWORD).status_code==200
    assert any(r["action"]=="account_password_changed" and r["actor"]=="officer:alice" for r in owner.get("/api/v1/admin/audit").json()["items"])


def test_named_login_cannot_fall_back_to_owner_or_shared_password(authenticated_client):
    owner=authenticated_client
    gid=create_onboarded_group(owner)["id"]
    create(owner,gid,"named")
    shared="test-only shared member secret"
    assert owner.put("/api/v1/admin/member-access",json={"group_id":gid,"password":shared}).status_code==200
    assert owner.post(ACCOUNTS,json={"username":"shared-reuse","group_id":gid,"role":"officer","password":shared}).status_code==409
    c=TestClient(owner.app)
    assert login(c,"named","a sufficiently long test password").status_code==401
    assert login(c,"unknown","a sufficiently long test password").status_code==401
    assert login(c,"named",shared).status_code==401
    assert login(c,"named").status_code==200
    assert c.get("/api/v1/auth/session").json()["role"]=="officer"
    assert c.post("/api/v1/auth/logout").status_code==204
    assert any(r["action"]=="account_signed_out" and r["actor"]=="officer:named" for r in owner.get("/api/v1/admin/audit").json()["items"])


def test_officers_in_two_groups_cannot_access_each_others_events(authenticated_client):
    owner = authenticated_client
    first = create_onboarded_group(owner, "VZN")["id"]
    second = owner.post("/api/v1/groups", json=group_payload("000")).json()["id"]
    create(owner, first, "vzn-officer")
    create(owner, second, "000-officer")
    assert owner.put("/api/v1/admin/member-access", json={"group_id":first,"password":PASSWORD}).status_code == 409
    roots = [f"/api/v1/groups/{gid}" for gid in (first, second)]
    aids = [owner.get(root + "/alliances").json()["items"][0]["id"] for root in roots]
    def create_event(client, root, aid):
        return client.post(root + f"/alliances/{aid}/events",
                           json={"event_type":"alliance_championship","occurred_on":"2026-01-01"})
    with TestClient(owner.app) as vzn, TestClient(owner.app) as group000:
        assert login(vzn, "vzn-officer").status_code == 200
        assert login(group000, "000-officer").status_code == 200
        own = [create_event(client, root, aid) for client, root, aid in zip((vzn, group000), roots, aids)]
        assert [response.status_code for response in own] == [201, 201]
        for index, client in enumerate((vzn, group000)):
            other = 1 - index
            eid = own[other].json()["id"]
            assert [x["id"] for x in client.get("/api/v1/groups").json()["items"]] == [(first, second)[index]]
            assert create_event(client, roots[other], aids[other]).status_code == 403
            assert client.get(roots[other] + f"/events/{eid}").status_code == 403
            assert client.get(roots[index] + f"/events/{eid}").status_code == 404
            assert client.post(roots[other] + f"/events/{eid}/manage",
                               json={"action":"delete","confirmed":True}).status_code == 403
            assert owner.get(roots[other] + f"/events/{eid}").status_code == 200


def test_reserved_admin_login_uses_only_the_owner_password(authenticated_client):
    owner = authenticated_client
    gid = create_onboarded_group(owner)["id"]
    shared = "test-only shared viewer password"
    owner_password = "a sufficiently long test password"
    assert owner.put("/api/v1/admin/member-access", json={"group_id":gid,"password":shared}).status_code == 200
    assert owner.post(ACCOUNTS, json={"username":"ADMIN","group_id":gid,"role":"officer","password":PASSWORD}).status_code == 409
    create(owner, gid, "actual-officer")
    with TestClient(owner.app) as browser:
        assert login(browser, "admin", shared).status_code == 401
        assert login(browser, "admin", PASSWORD).status_code == 401
        assert login(browser, "actual-officer", owner_password).status_code == 401
        result = login(browser, "admin", owner_password)
        assert result.status_code == 200, result.text
        assert result.json()["role"] == "admin"
        assert browser.get("/api/v1/admin/accounts").status_code == 200
        assert browser.get("/api/v1/auth/session").json()["role"] == "admin"
