"""Single-step publication is atomic, scoped and evidence-aware."""
from app.database import transaction
from test_api import create_onboarded_group


def setup_event(c, settings, kind="alliance_championship"):
    gid = create_onboarded_group(c)["id"]
    root = f"/api/v1/groups/{gid}"
    primary = c.get(root+"/alliances").json()["items"][0]["id"]
    host = c.post(root+"/alliances",json={"name":"Academy","tag":"ACA","state_id":"1001"}).json()["id"]
    for fid in ("registered","missing","excused","academy","technical"):
        assert c.post(root+"/players",json={"fid":fid,"nickname":fid}).status_code==201
    with transaction(settings.database_path) as db:
        db.execute("UPDATE player_group_profiles SET primary_alliance_id=?,status='active' WHERE group_id=? AND player_fid IN ('registered','missing','excused')",(primary,gid))
        db.execute("UPDATE player_group_profiles SET primary_alliance_id=?,status='active' WHERE group_id=? AND player_fid='academy'",(host,gid))
        db.execute("INSERT INTO player_primary_alliance_history(player_fid,group_id,alliance_id,effective_observed_at,source_type) VALUES ('academy',?,?,'2026-11-01','manual')",(gid,host))
    res=c.post(root+f"/alliances/{primary}/events",json={"event_type":kind,"occurred_on":"2026-11-23"})
    assert res.status_code==201,res.text
    eroot=root+"/events/"+res.json()["id"]
    editor=c.get(eroot+"/editor").json()
    return root,eroot,editor["sessions"][0],editor


def row(fid, **values):
    return {"fid":fid,"nickname":fid,**values}


def test_single_championship_complete_is_atomic_and_scope_checked(authenticated_client,settings):
    c=authenticated_client
    root,eroot,s,original=setup_event(c,settings)
    rows=[row("registered",registration="registered"),row("missing"),row("excused",eligibility="no_duty"),row("academy"),row("technical")]
    payload={"session_id":s["id"],"revision":s["revision"],"mode":"complete","rows":rows,
             "roster":["registered","missing","excused"],"expected_registered":1}
    url=eroot+"/publish-single"
    for patch in ({"expected_registered":2},{"revision":s["revision"]+1},
                  {"roster":payload["roster"]+["academy"]},
                  {"roster":payload["roster"]+["technical"]},
                  {"roster":["missing","excused"]},
                  {"rows":rows+[rows[0]]},
                  {"rows":rows+[row("foreign")]},
                  {"rows":[{**r,"metrics":{"damage":1}} if r["fid"]=="registered" else r for r in rows]}):
        denied=c.post(url,json={**payload,**patch})
        assert denied.status_code==409,denied.text
        assert c.get(eroot+"/editor").json()==original
    assert c.post(url,json=payload,headers={"X-CSRF-Token":"wrong"}).status_code==403
    result=c.post(url,json=payload)
    assert result.status_code==200,result.text
    data=result.json()
    assert data["status"]=="published"
    session=data["sessions"][0]
    assert session["revision"]==s["revision"]+1
    assert session["roster_complete"] and session["registration_complete"]
    assert {r["fid"]:r["registration"] for r in session["rows"]}=={
        "registered":"registered","missing":"not_registered","excused":"excused","academy":"unknown","technical":"unknown"}
    report=c.get(root+"/analytics?start=2026-11-01&end=2026-11-30").json()["events"][0]
    assert report["activity_cells"]=={"registered":"positive","missing":"negative","excused":"excused"}
    assert c.post(url,json=payload).status_code==409
    assert c.get(eroot+"/editor").json()==data


def test_single_championship_partial_saves_unsaved_rows_without_negatives(authenticated_client,settings):
    c=authenticated_client
    root,eroot,s,original=setup_event(c,settings)
    payload={"session_id":s["id"],"revision":s["revision"],"mode":"partial",
             "rows":[row("registered",registration="registered"),row("missing",registration="not_registered",eligibility="confirmed"),
                     row("excused",eligibility="no_duty"),row("academy",registration="registered")]}
    assert c.post(eroot+"/publish-single",json={**payload,"roster":["registered"]}).status_code==409
    assert c.get(eroot+"/editor").json()==original
    result=c.post(eroot+"/publish-single",json=payload)
    assert result.status_code==200,result.text
    session=result.json()["sessions"][0]
    assert not session["roster_complete"] and not session["registration_complete"]
    assert {r["fid"]:r["registration"] for r in session["rows"]}=={
        "registered":"registered","missing":"unknown","excused":"excused","academy":"registered"}
    report=c.get(root+"/analytics?start=2026-11-01&end=2026-11-30").json()["events"][0]
    assert report["activity_cells"]=={"registered":"positive","missing":"unknown","excused":"excused"}


def test_single_mobilization_missing_is_not_zero_and_full_requires_scores(authenticated_client,settings):
    c=authenticated_client
    root,eroot,s,original=setup_event(c,settings,"alliance_mobilization")
    rows=[row("registered",metrics={"points":0,"missions_completed":0}),row("missing"),row("excused",eligibility="no_duty")]
    payload={"session_id":s["id"],"revision":s["revision"],"mode":"complete","rows":rows,"roster":["registered","missing","excused"]}
    assert c.post(eroot+"/publish-single",json=payload).status_code==409
    assert c.get(eroot+"/editor").json()==original
    partial={k:v for k,v in payload.items() if k!="roster"}
    result=c.post(eroot+"/publish-single",json={**partial,"mode":"partial"})
    assert result.status_code==200,result.text
    data=c.get(root+"/analytics?start=2026-11-01&end=2026-11-30").json()["events"][0]
    assert data["contribution_points"]=={"registered":"0"}
    assert not data["contribution_complete"]
    assert c.post(eroot+"/manage",json={"action":"unpublish","confirmed":True}).status_code==200
    s=c.get(eroot+"/editor").json()["sessions"][0]
    result=c.post(eroot+"/publish-single",json={**payload,"revision":s["revision"],"rows":[rows[0],row("missing",metrics={"points":100}),rows[2]]})
    assert result.status_code==200,result.text
    assert result.json()["sessions"][0]["results_complete"]
    data=c.get(root+"/analytics?start=2026-11-01&end=2026-11-30").json()["events"][0]
    assert data["contribution_points"]=={"registered":"0","missing":"100"}
    assert data["contribution_complete"]


def test_single_publication_cannot_mutate_bear_or_bypass_member_permissions(authenticated_client,settings):
    from fastapi.testclient import TestClient
    from test_member_access import sign_in,MEMBER_PASSWORD
    c=authenticated_client
    root,eroot,s,original=setup_event(c,settings)
    payload={"session_id":s["id"],"revision":s["revision"],"mode":"partial","rows":[row("registered",registration="registered")]}
    aid=c.get(root+"/alliances").json()["items"][0]["id"]
    bear=c.post(root+f"/alliances/{aid}/events",json={"event_type":"bear_trap","occurred_on":"2026-11-23"}).json()["id"]
    assert c.post(root+"/events/"+bear+"/publish-single",json=payload).status_code==409
    assert c.put("/api/v1/admin/member-access",json={"group_id":root.rsplit("/",1)[1],"password":MEMBER_PASSWORD}).status_code==200
    with TestClient(c.app) as member:
        login=sign_in(member,MEMBER_PASSWORD)
        assert login.status_code==200,login.text
        member.headers["X-CSRF-Token"]=login.json()["csrf_token"]
        assert member.post(eroot+"/publish-single",json=payload).status_code==403
    assert c.get(eroot+"/editor").json()==original
