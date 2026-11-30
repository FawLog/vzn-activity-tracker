"""Foundry report storage, source identity and observed ranking coverage."""
from copy import deepcopy

from app.database import connection
from test_legion_publication import setup_battle,row,payload
from test_bear_publication import save,DAY,report


def details():
    return {
        "main_count": 1, "substitute_count": 1, "outcome": "victory",
        "own_score": 310246, "opponent_score": 210652,
        "opponent_tag": "JTF", "opponent_name": "Tensura", "opponent_state": "4170",
        "foundry_report": {
            "legion": 1, "own_tag": "CAL", "own_name": "Calendar", "own_state": "1001",
            "reported_at": DAY+"T23:00:01", "ranking_size": 2,
            "stats": [
                {"label": "Imperial Foundry Control Duration", "value": "00:02:00"},
                {"label": "Control Rewards", "value": "173974", "mvp": "Callum", "mvp_value": 66120},
                {"label": "Gathering Rewards", "value": "87796", "mvp": "Nastyaa", "mvp_value": 16808},
                {"label": "Loot Rewards", "value": "48476", "mvp": "KIRIKOU", "mvp_value": 7605},
                {"label": "KO Rewards", "value": "12300880", "mvp_value": 3061640},
                {"label": "Sieges by Mercenaries", "value": "1"},
            ],
        },
    }


def test_foundry_report_persists_without_materializing_player_results(authenticated_client,settings):
    c=authenticated_client
    root,event,aid,host,l1,l2=setup_battle(c,settings,"foundry")
    d=details()
    editor=save(c,event,l1,[],foundry_details=d)
    saved=next(s for s in editor["sessions"] if s["id"]==l1["id"])
    assert saved["rows"]==[]
    assert editor["status"]=="draft"
    actual=saved["foundry_details"]["foundry_report"]
    assert actual["ranking_size"]==2
    assert actual["stats"][4]["mvp"] is None
    assert actual["stats"][4]["mvp_value"]==3061640
    assert actual["reported_at"]==DAY+"T23:00:01"
    assert c.get(event+"/editor").json()==editor
    with connection(settings.database_path) as db:
        assert db.execute("SELECT COUNT(*) FROM event_session_metrics WHERE session_id=?",(l1["id"],)).fetchone()[0]==0
    # A revision-checked manual save preserves report fields.
    editor=save(c,event,saved,[],foundry_details=saved["foundry_details"])
    assert editor["sessions"][0]["foundry_details"]["foundry_report"]==actual


def test_foundry_report_validation_is_atomic(authenticated_client,settings):
    c=authenticated_client
    root,event,aid,host,l1,l2=setup_battle(c,settings,"foundry")
    before=c.get(event+"/editor").json()
    d=details()
    for change in ({"legion":2},{"own_tag":"OTHER"},{"own_state":"4284"},
                   {"reported_at":"2090-06-07T23:00:01"},{"reported_at":"2090-06-01T25:00:00"},
                   {"stats":d["foundry_report"]["stats"]+[d["foundry_report"]["stats"][0]]},
                   {"stats":[{"label":"KO Rewards","value":"1","mvp_value":2}]},
                   {"stats":[{"label":"Imperial Foundry Control Duration","value":"00:90:00"}]}):
        bad=deepcopy(d)
        bad["foundry_report"].update(change)
        r=c.put(event+"/sessions/"+l1["id"],json={"revision":l1["revision"],"rows":[],"foundry_details":bad})
        assert r.status_code in (409,422),r.text
        assert c.get(event+"/editor").json()==before
    bad=deepcopy(d);bad["own_score"]+=1
    r=c.put(event+"/sessions/"+l1["id"],json={"revision":l1["revision"],"rows":[],"foundry_details":bad})
    assert r.status_code==409,r.text
    assert c.get(event+"/editor").json()==before


def test_foundry_observed_ranking_size_blocks_full_publication_until_zero_is_recorded(authenticated_client,settings):
    c=authenticated_client
    root,event,aid,host,l1,l2=setup_battle(c,settings,"foundry")
    d=details()
    first=[row("present",metrics={"personal_points":3082530,"rank":1}),row("absent",role="substitute")]
    save(c,event,l1,first,foundry_details=d)
    editor=save(c,event,l2,[row("unknown")],foundry_details={"main_count":1,"substitute_count":0})
    p=payload(editor,mode="complete",roster=["present","absent","unknown"],empty_rankings=[l2["id"]])
    r=c.post(event+"/publish-legions",json=p)
    assert r.status_code==409,r.text
    assert "missing or duplicate positions" in r.text
    assert c.get(event+"/editor").json()==editor
    l1=next(s for s in editor["sessions"] if s["id"]==l1["id"])
    editor=save(c,event,l1,[first[0],row("absent",role="substitute",metrics={"personal_points":0,"rank":2})],foundry_details=d)
    r=c.post(event+"/publish-legions",json=payload(editor,mode="complete",roster=["present","absent","unknown"],empty_rankings=[l2["id"]]))
    assert r.status_code==200,r.text
    assert r.json()["sessions"][0]["foundry_details"]["foundry_report"]["ranking_size"]==2
    assert report(c,root)["metrics"]["personal_points"]["total"]=="3082530"
    assert report(c,root)["metrics"]["no_shows"]==2
