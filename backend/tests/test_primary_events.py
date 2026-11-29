"""The academy is a Bear host, never an independent event owner."""
from datetime import datetime, timezone

from app.database import transaction
from app.services.calendar import renew_schedules
from test_api import create_onboarded_group


def test_primary_events_and_calendar_scope(authenticated_client, settings):
    c = authenticated_client
    gid = create_onboarded_group(c)["id"]
    root = f"/api/v1/groups/{gid}"
    primary = c.get(root+"/alliances").json()["items"][0]["id"]
    host = c.post(root+"/alliances",json={"name":"Academy","tag":"ACA","state_id":"1002"}).json()["id"]
    for kind in ("foundry","canyon","alliance_mobilization","alliance_championship","bear_trap"):
        denied = c.post(root+f"/alliances/{host}/events",json={"event_type":kind,"occurred_on":"2090-05-01"})
        assert denied.status_code == 409, denied.text
        fields = {"event_type":kind,"scope":"alliance","alliance_id":host,"state_id":"1002",
                  "precision":"minute","starts_at":"2090-05-01T18:00Z"}
        response = c.post(root+"/calendar",json=fields)
        assert response.status_code == (201 if kind=="bear_trap" else 409), response.text
        if kind=="bear_trap":
            trap = response.json()["items"][0]["id"]
    state = {"event_type":"svs_preparation","scope":"state","precision":"date","starts_at":"2090-05-02"}
    assert c.post(root+"/calendar",json={**state,"state_id":"1002"}).status_code == 409
    assert c.post(root+"/calendar",json={**state,"state_id":"1001"}).status_code == 201
    fields={"event_type":"foundry","scope":"alliance","alliance_id":primary,"state_id":"1001",
            "starts_at":"2090-05-03","precision":"date"}
    response=c.post(root+"/calendar",json={**fields,"occurrence_count":2,"interval_minutes":20160,
                                         "reject_existing":True,"rolling":True})
    assert response.status_code==201,response.text
    rows=response.json()["items"]
    # Model pre-v2 auxiliary schedules without permitting creation through the new API.
    with transaction(settings.database_path) as db:
        db.execute("UPDATE calendar_occurrences SET alliance_id=?,state_id='1002' WHERE series_id=?",(host,rows[0]["series_id"]))
        db.execute("""UPDATE calendar_rolling_series
            SET template_json=json_set(template_json,'$.alliance_id',?,'$.state_id','1002')
            WHERE series_id=?""",(host,rows[0]["series_id"]))
    assert renew_schedules(settings.database_path,datetime(2090,5,20,tzinfo=timezone.utc))==0
    with transaction(settings.database_path) as db:
        assert db.execute("SELECT COUNT(*) FROM calendar_occurrences WHERE series_id=?",(rows[0]["series_id"],)).fetchone()[0]==2
    listed=c.get(root+"/calendar",params={"start":"2090-05-01","end":"2090-07-01"})
    assert listed.status_code==200,listed.text
    assert {r["event_type"] for r in listed.json()["items"]}=={"bear_trap","svs_preparation"}
    assert trap in {r["id"] for r in listed.json()["items"]}
    cycle=c.post(root+f"/alliances/{primary}/events",json={"event_type":"bear_trap","occurred_on":"2090-05-01"})
    assert cycle.status_code==201,cycle.text
    result=c.post(root+f"/events/{cycle.json()['id']}/sessions",json={
        "session_key":"trap_1","started_at":"2090-05-01T18:00:00Z","host_alliance_id":host})
    assert result.status_code==201,result.text
    assert result.json()["sessions"][0]["host_alliance_id"]==host
