from datetime import date

import pytest

from app.database import connection
from app.services.whiteout_state_calendar import apply_state_snapshot, set_state_overlay
from app.services.whiteout_state_delivery import refresh


def snapshot(day, name="Lucky Wheel"):
    return {"state_id":4284,"calendar_date":day.isoformat(),"event_count":1,
            "events":[{"name":name,"when":"15 Dec 00:00 – 17 Dec 24:00"}]}


def prepare(client, settings, tag="VZN"):
    group=client.post("/api/v1/onboarding/groups",json={"name":"Test","primary_alliance_name":"Test",
         "primary_alliance_tag":tag,"primary_alliance_state_id":"4284"}).json()["id"]
    apply_state_snapshot(settings.database_path,group,state_id=4284,source_day=date(2090,12,13),
                         data=snapshot(date(2090,12,13)))
    return group


def test_enabled_target_only_and_once_per_source_day(authenticated_client,settings):
    group=prepare(authenticated_client,settings)
    day=date(2090,12,14)
    requests=[]
    def download():
        requests.append(1)
        return snapshot(day,"Canyon Clash")

    assert refresh(settings.database_path,day,download=download)=="disabled_or_missing"
    assert not requests
    set_state_overlay(settings.database_path,group,state_id=4284,enabled=True)
    assert refresh(settings.database_path,day,download=download)=="updated"
    assert refresh(settings.database_path,day,download=download)=="current"
    assert requests==[1]
    with connection(settings.database_path) as db:
        assert db.execute("SELECT calendar_date FROM whiteout_state_feed").fetchone()[0]==str(day)
        assert [x[0] for x in db.execute("SELECT event_type FROM whiteout_state_windows WHERE active=1")]==["canyon"]


def test_stale_snapshot_and_disable_during_fetch_leave_last_good_schedule(authenticated_client,settings):
    group=prepare(authenticated_client,settings)
    set_state_overlay(settings.database_path,group,state_id=4284,enabled=True)
    day=date(2090,12,14)
    def disabled():
        set_state_overlay(settings.database_path,group,state_id=4284,enabled=False)
        return snapshot(day)
    with pytest.raises(ValueError):
        refresh(settings.database_path,day,download=lambda: snapshot(date(2090,12,13)))
    assert refresh(settings.database_path,day,download=disabled)=="disabled_or_missing"
    with connection(settings.database_path) as db:
        assert tuple(db.execute("SELECT calendar_date,enabled FROM whiteout_state_feed").fetchone())==("2090-12-13",0)


def test_public_delivery_status_only_exposes_source_freshness(authenticated_client,settings):
    from app.services.whiteout_state_delivery import public_status

    group=prepare(authenticated_client,settings)
    day=date(2090,12,14)
    assert public_status(settings.database_path,day)=={"status":"not_enabled"}
    set_state_overlay(settings.database_path,group,state_id=4284,enabled=True)
    assert public_status(settings.database_path,day)=={"status":"stale","source_date":"2090-12-13"}
    refresh(settings.database_path,day,download=lambda:snapshot(day))
    assert public_status(settings.database_path,day)=={"status":"current","source_date":"2090-12-14"}
