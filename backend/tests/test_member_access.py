from publication_helpers import publish_saved
from fastapi.testclient import TestClient
from app.database import connection
from app.security import token_hash
from test_api import create_onboarded_group, group_payload

MEMBER_PASSWORD="a long test-only member password"
NEW_PASSWORD="a different test-only member password"


def sign_in(client,password):
    csrf=client.get("/api/v1/auth/csrf").json()["csrf_token"]
    return client.post("/api/v1/auth/login",json={"password":password},headers={"X-CSRF-Token":csrf})


def test_member_access_is_scoped_read_only_and_revocable(authenticated_client,settings):
    admin=authenticated_client
    g=create_onboarded_group(admin); gid=g["id"]
    other=admin.post("/api/v1/groups",json=group_payload("ABC")).json()["id"]
    root=f"/api/v1/groups/{gid}"
    aid=admin.get(root+"/alliances").json()["items"][0]["id"]
    other_root=f"/api/v1/groups/{other}"
    other_aid=admin.get(other_root+"/alliances").json()["items"][0]["id"]
    access="/api/v1/admin/member-access"
    member=TestClient(admin.app)
    assert admin.get(access).json()=={"enabled":False,"group_id":None}
    assert sign_in(member,MEMBER_PASSWORD).status_code==401
    assert admin.put(access,json={"group_id":gid,"password":"a sufficiently long test password"}).status_code==409
    assert admin.put(access,json={"group_id":gid,"password":MEMBER_PASSWORD},headers={"X-CSRF-Token":"wrong"}).status_code==403
    assert admin.put(access,json={"group_id":gid,"password":MEMBER_PASSWORD}).json()=={"enabled":True,"group_id":gid}
    assert admin.post(root+"/players",json={"fid":"member-fid","nickname":"Member"}).status_code==201
    assert admin.post(other_root+"/players",json={"fid":"other-fid","nickname":"Private other group"}).status_code==201
    from app.database import transaction
    with transaction(settings.database_path) as db:
        db.execute("UPDATE player_group_profiles SET primary_alliance_id=?,status='active' WHERE group_id=? AND player_fid='member-fid'", (aid,gid))
    assert admin.post(root+"/players",json={"fid":"auxiliary-fid","nickname":"Unconfirmed technical profile"}).status_code==201
    def scheduled(day):
        row=admin.post(root+"/calendar",json={"event_type":"alliance_championship","scope":"alliance","alliance_id":aid,"state_id":"1001","starts_at":day,"precision":"date"}).json()["items"][0]
        linked=admin.post(root+"/calendar/"+row["id"]+"/draft",json={"revision":1,"confirmed":True}).json()["linked"]
        session=admin.get(root+"/events/"+linked["id"]+"/editor").json()["sessions"][0]
        return row["id"],linked["id"],session["id"]
    draft_occ,draft_id,_=scheduled("2026-11-28")
    pub_occ,pub_id,sid=scheduled("2026-11-27")
    assert admin.put(root+"/events/"+pub_id+"/sessions/"+sid,json={"revision":0,"rows":[{"fid":"member-fid","nickname":"Member","registration":"registered"}]}).status_code==200
    assert publish_saved(admin,root+"/events/"+pub_id).status_code==200
    login=sign_in(member,MEMBER_PASSWORD)
    assert login.status_code==200,login.text
    assert login.json()["role"]=="member"
    member.headers["X-CSRF-Token"]=login.json()["csrf_token"]
    assert member.get("/api/v1/auth/session").json()["role"]=="member"
    with connection(settings.database_path) as db:
        row=db.execute("SELECT is_authenticated,member_group_id FROM admin_sessions WHERE token_hash=?",(token_hash(member.cookies.get("vzn_session")),)).fetchone()
        assert tuple(row)==(0,gid)
        assert MEMBER_PASSWORD not in db.execute("SELECT password_hash FROM member_access").fetchone()[0]
    assert [g["id"] for g in member.get("/api/v1/groups").json()["items"]]==[gid]
    assert "last_sync_error" not in member.get(root+"/alliances").json()["items"][0]
    assert member.get(root+"/players").json()["total"]==1
    assert member.get(root+"/players/member-fid").status_code==200
    assert member.get(root+"/players?technical=true").status_code==403
    assert member.get(root+"/players/auxiliary-fid?technical=true").status_code==403
    assert member.get(root+"/players/auxiliary-fid?managed=false").status_code==404
    assert member.get(root+"/players/other-fid").status_code==404
    assert member.get(other_root).status_code==403
    assert member.get(other_root+"/players").status_code==403
    assert member.get(other_root+"/alliances/"+other_aid+"/events").status_code==403
    period="?start=2026-11-01&end=2026-11-30"
    for endpoint in ("/analytics",f"/alliances/{aid}/analytics","/players/member-fid/activity"):
        public=member.get(root+endpoint+period)
        private=admin.get(root+endpoint+period)
        assert public.status_code==private.status_code==200
        public_event=public.json()["events"][0]
        private_event=private.json()["events"][0]
        assert "evidence" not in public_event and "evidence" in private_event
        assert {k:v for k,v in private_event.items() if k!="evidence"}==public_event
        if endpoint.endswith("/activity"):
            public_session=public.json()["players"][0]["history"][0]["sessions"][0]
            private_session=private.json()["players"][0]["history"][0]["sessions"][0]
            assert public_session["registration_outcome"]==private_session["registration_outcome"]=="positive"
            assert "registered_by" in private_session
            assert not {"registered_by","registration","attendance","eligibility","host_alliance_id","nickname"} & public_session.keys()
    overview=member.get(root+"/overview").json()
    assert overview["events"]==overview["published_events"]==1
    assert [e["id"] for e in overview["recent_events"]]==[pub_id]
    assert [e["id"] for e in overview["recent_published_events"]]==[pub_id]
    for day in ("2026-11-29","2026-11-30","2026-12-01","2026-12-02"):
        created=admin.post(root+f"/alliances/{aid}/events",json={"event_type":"alliance_championship","occurred_on":day})
        assert created.status_code==201,created.text
    officer_overview=admin.get(root+"/overview").json()
    assert len(officer_overview["recent_events"])==5
    assert all(record["status"]=="draft" for record in officer_overview["recent_events"])
    assert [e["id"] for e in officer_overview["recent_published_events"]]==[pub_id]
    assert [e["id"] for e in member.get(root+"/alliances/"+aid+"/events").json()["items"]]==[pub_id]
    assert member.get(root+"/events/"+draft_id).status_code==404
    assert member.get(root+"/events/"+draft_id+"/editor").status_code==404
    assert member.get(root+"/events/"+pub_id).status_code==200
    assert member.get(root+"/events/"+pub_id+"/editor").json()["sessions"][0]["rows"][0]["fid"]=="member-fid"
    rows=member.get(root+"/calendar?start=2026-11-27&end=2026-11-29").json()["items"]
    assert "review" not in next(r for r in rows if r["id"]==draft_occ)
    assert next(r for r in rows if r["id"]==pub_occ)["review"]["event_id"]==pub_id
    for path in (access,"/api/v1/admin/audit","/api/v1/ocr/status","/api/v1/onboarding",root+"/calendar/"+draft_occ+"/event-link",root+"/calendar/"+draft_occ+"/workspace",root+"/events/"+pub_id+"/calendar",root+"/alliances/"+aid+"/sync"):
        assert member.get(path).status_code==403,path
    writes=[("POST",root+"/players",{"fid":"injected","nickname":"Injected"}),("POST",root+"/events/"+pub_id+"/manage",{"action":"reopen","confirmed":True}),("PUT",root+"/events/"+pub_id+"/sessions/"+sid,{"revision":1,"rows":[]}),("POST",root+"/events/"+draft_id+"/publish",None),("PATCH",root,{"name":"Hijacked"}),("PUT",access,{"group_id":other,"password":NEW_PASSWORD}),("DELETE",access,None),("POST",root+"/events/"+draft_id+"/sessions/"+sid+"/ocr/preview",None)]
    for method,path,payload in writes:
        response=member.request(method,path,**({"json":payload} if payload is not None else {}))
        assert response.status_code==403,(path,response.text)
    assert admin.get(root+"/events/"+pub_id).json()["status"]=="published"
    assert admin.put(access,json={"group_id":gid,"password":NEW_PASSWORD}).status_code==200
    assert member.get(root+"/players").status_code==401
    assert sign_in(member,MEMBER_PASSWORD).status_code==401
    login=sign_in(member,NEW_PASSWORD); assert login.status_code==200
    member.headers["X-CSRF-Token"]=login.json()["csrf_token"]
    assert member.post("/api/v1/auth/logout").status_code==204
    assert member.get(root+"/players").status_code==401
    login=sign_in(member,NEW_PASSWORD); assert login.status_code==200
    assert admin.delete(access).status_code==200
    assert member.get(root+"/players").status_code==401
    assert admin.get("/api/v1/auth/session").json()["role"]=="admin"
    member.close()



def test_member_bear_projection_keeps_raw_host_evidence_admin_only(authenticated_client,settings):
    from app.database import transaction
    admin=authenticated_client
    gid=create_onboarded_group(admin)["id"]
    root=f"/api/v1/groups/{gid}"
    primary=admin.get(root+"/alliances").json()["items"][0]["id"]
    host=admin.post(root+"/alliances",json={"name":"Academy","tag":"ACA","state_id":"1001"}).json()["id"]
    for fid in ("primary-visitor","academy-player","unknown-home","reviewed-primary"):
        assert admin.post(root+"/players",json={"fid":fid,"nickname":fid}).status_code==201
    with transaction(settings.database_path) as db:
        for fid,home in (("primary-visitor",primary),("academy-player",host)):
            db.execute("INSERT INTO player_primary_alliance_history(player_fid,group_id,alliance_id,effective_observed_at,source_type) VALUES (?,?,?,'2026-11-01','manual')",(fid,gid,home))
        db.execute("INSERT INTO events(id,alliance_id,event_type,occurred_on,status) VALUES ('legacy-academy-published',?,'foundry','2026-11-25','published')",(host,))
    eid=admin.post(root+f"/alliances/{primary}/events",json={"event_type":"bear_trap","occurred_on":"2026-11-25"}).json()["id"]
    eroot=root+"/events/"+eid
    response=admin.post(eroot+"/sessions",json={"session_key":"trap_1","started_at":"2026-11-25T18:00:00Z","host_alliance_id":host})
    assert response.status_code==201,response.text
    sid=response.json()["sessions"][0]["id"]
    rows=[{"fid":fid,"nickname":fid,"attendance":"confirmed_present","metrics":{"damage":100}} for fid in ("primary-visitor","academy-player","unknown-home","reviewed-primary")]
    assert admin.put(eroot+"/sessions/"+sid,json={"revision":0,"rows":rows}).status_code==200
    assert publish_saved(admin,eroot).status_code==200
    assert admin.put("/api/v1/admin/member-access",json={"group_id":gid,"password":MEMBER_PASSWORD}).status_code==200
    member=TestClient(admin.app)
    assert sign_in(member,MEMBER_PASSWORD).status_code==200
    assert member.get(root+"/events/legacy-academy-published").status_code==404
    assert member.get(root+"/events/legacy-academy-published/editor").status_code==404
    assert member.get(root+f"/alliances/{host}/events").json()["items"]==[]
    assert member.get(root+f"/alliances/{host}/analytics?start=2026-11-01&end=2026-11-30").status_code==422
    assert {r["fid"] for r in member.get(eroot+"/editor").json()["sessions"][0]["rows"]}=={"primary-visitor"}
    assert len(admin.get(eroot+"/editor").json()["sessions"][0]["rows"])==4
    assert admin.post(eroot+"/manage",json={"action":"unpublish","confirmed":True}).status_code==200
    revision=admin.get(eroot+"/editor").json()["sessions"][0]["revision"]
    # Partial Bear review resolves a participant home without claiming full attendance.
    assert revision>0
    result=publish_saved(admin,eroot,homes={"reviewed-primary":primary})
    assert result.status_code==200,result.text
    data=member.get(eroot+"/editor").json()
    assert {r["fid"] for r in data["sessions"][0]["rows"]}=={"primary-visitor","reviewed-primary"}
    assert {r["fid"] for r in data["completion"]}=={"primary-visitor","reviewed-primary"}
    assert len(admin.get(eroot+"/editor").json()["sessions"][0]["rows"])==4
    member.close()


def test_group_name_password_is_read_only_scoped_and_revoked(authenticated_client):
    admin = authenticated_client
    gid = create_onboarded_group(admin, "VZN")["id"]
    other = admin.post("/api/v1/groups", json=group_payload("ABC")).json()["id"]
    access = "/api/v1/admin/member-access"
    key = "/api/v1/auth/member/login"
    viewer = TestClient(admin.app)
    try:
        assert "group_password_enabled" not in viewer.get("/api/v1/auth/csrf").json()
        assert admin.put(access, json={"group_id": gid, "password": MEMBER_PASSWORD}).status_code == 200
        capabilities = viewer.get("/api/v1/auth/csrf").json()
        assert capabilities["group_password_enabled"] is True
        assert "group_name" not in capabilities
        headers = {"X-CSRF-Token": capabilities["csrf_token"]}
        assert viewer.post(key, json={"group_name":"VZN","password":MEMBER_PASSWORD}).status_code == 403
        assert viewer.post(key, json={"group_name":"ABC","password":MEMBER_PASSWORD}, headers=headers).status_code == 401
        assert viewer.post(key, json={"group_name":"VZN","password":"a sufficiently long test password"}, headers=headers).status_code == 401
        response = viewer.post(key, json={"group_name":"  vzn  ","password":MEMBER_PASSWORD}, headers=headers)
        assert response.status_code == 200, response.text
        assert response.json()["role"] == "member"
        assert [x["id"] for x in viewer.get("/api/v1/groups").json()["items"]] == [gid]
        assert viewer.get(f"/api/v1/groups/{other}").status_code == 403
        headers = {"X-CSRF-Token": response.json()["csrf_token"]}
        assert viewer.post(f"/api/v1/groups/{gid}/players", json={"fid":"test","nickname":"Write"}, headers=headers).status_code == 403
        minimum_password = "Vzn8!x2a"
        assert admin.put(access, json={"group_id":gid, "password":minimum_password[:-1]}).status_code == 422
        assert viewer.get("/api/v1/groups").status_code == 200
        assert admin.put(access, json={"group_id":gid, "password":minimum_password}).status_code == 200
        assert viewer.get("/api/v1/groups").status_code == 401
        headers = {"X-CSRF-Token": viewer.get("/api/v1/auth/csrf").json()["csrf_token"]}
        assert viewer.post(key, json={"group_name":"VZN","password":MEMBER_PASSWORD}, headers=headers).status_code == 401
        assert viewer.post(key, json={"group_name":"VZN","password":minimum_password}, headers=headers).status_code == 200
        assert admin.get("/api/v1/auth/session").json()["role"] == "admin"
    finally:
        viewer.close()


def test_password_only_member_entry_never_authenticates_as_admin(authenticated_client):
    admin = authenticated_client
    gid = create_onboarded_group(admin, "VZN")["id"]
    other = admin.post("/api/v1/groups", json=group_payload("000")).json()["id"]
    password = "Vzn8!x2a"
    assert admin.put("/api/v1/admin/member-access", json={"group_id": gid, "password": password}).status_code == 200
    with TestClient(admin.app) as viewer:
        key = "/api/v1/auth/member/login"
        capabilities = viewer.get("/api/v1/auth/csrf").json()
        assert capabilities["group_password_enabled"] is True
        assert "member_group_name_required" not in capabilities
        assert viewer.post(key, json={"password": password}).status_code == 403
        headers = {"X-CSRF-Token": capabilities["csrf_token"]}
        assert viewer.post(key, json={"password": "a sufficiently long test password"}, headers=headers).status_code == 401
        result = viewer.post(key, json={"password": password}, headers=headers)
        assert result.status_code == 200, result.text
        assert result.json()["role"] == "member"
        assert [x["id"] for x in viewer.get("/api/v1/groups").json()["items"]] == [gid]
        assert viewer.get(f"/api/v1/groups/{other}/overview").status_code == 403
        assert viewer.post(f"/api/v1/groups/{gid}/players", json={"fid": "test", "nickname": "Write"},
                           headers={"X-CSRF-Token": result.json()["csrf_token"]}).status_code == 403


def test_two_group_passwords_and_scoped_revocation(authenticated_client):
    owner = authenticated_client
    first = create_onboarded_group(owner, "VZN")["id"]
    second = owner.post("/api/v1/groups", json=group_payload("000")).json()["id"]
    assert owner.post("/api/v1/groups", json=group_payload("vzn")).status_code == 409
    assert owner.patch(f"/api/v1/groups/{second}", json={"name":"vZn"}).status_code == 409
    access = "/api/v1/admin/member-access"
    key = "/api/v1/auth/member/login"
    scoped = lambda gid: access + "?group_id=" + gid
    other_password = "a separate test-only second group password"

    assert owner.put(access, json={"group_id":first,"password":MEMBER_PASSWORD}).status_code == 200
    assert owner.put(access, json={"group_id":second,"password":MEMBER_PASSWORD}).status_code == 409
    assert owner.put(access, json={"group_id":second,"password":other_password}).status_code == 200
    assert owner.get(scoped(first)).json()["enabled"]
    assert owner.get(scoped(second)).json()["enabled"]
    assert owner.delete(access).status_code == 409
    assert [row["id"] for row in owner.get("/api/v1/groups").json()["items"]] == [second, first]

    def by_group(client, group_name, password):
        csrf = client.get("/api/v1/auth/csrf").json()["csrf_token"]
        return client.post(key, json={"group_name":group_name,"password":password},
                           headers={"X-CSRF-Token":csrf})

    with TestClient(owner.app) as vzn, TestClient(owner.app) as group000:
        capabilities = vzn.get("/api/v1/auth/csrf").json()
        assert capabilities["group_password_enabled"] is True
        assert capabilities["member_group_name_required"] is True
        assert vzn.post(key, json={"password": MEMBER_PASSWORD},
                        headers={"X-CSRF-Token": capabilities["csrf_token"]}).status_code == 401
        assert sign_in(vzn, MEMBER_PASSWORD).status_code == 401
        assert by_group(vzn, "000", MEMBER_PASSWORD).status_code == 401
        assert by_group(vzn, "vzn", MEMBER_PASSWORD).status_code == 200
        assert by_group(group000, "000", other_password).status_code == 200
        for viewer, gid, other in ((vzn, first, second), (group000, second, first)):
            assert [row["id"] for row in viewer.get("/api/v1/groups").json()["items"]] == [gid]
            assert viewer.get(f"/api/v1/groups/{gid}/overview").status_code == 200
            assert viewer.get(f"/api/v1/groups/{other}/overview").status_code == 403
        assert owner.put(access, json={"group_id":first,"password":NEW_PASSWORD}).status_code == 200
        assert vzn.get("/api/v1/groups").status_code == 401
        assert group000.get("/api/v1/groups").status_code == 200
        assert by_group(vzn, "VZN", NEW_PASSWORD).status_code == 200
        assert owner.delete(scoped(second)).status_code == 200
        assert group000.get("/api/v1/groups").status_code == 401
        assert vzn.get("/api/v1/groups").status_code == 200
        assert owner.get(scoped(first)).json()["enabled"]
