"""Synthetic year-scale regression, no production data or external services."""
from datetime import date,timedelta
from time import perf_counter
from app.database import migrate,transaction
from app.services import analytics


def test_year_report_preserves_counts_and_reuses_same_day_home(tmp_path,monkeypatch,record_property):
    path=str(tmp_path/"scale.sqlite3")
    migrate(path)
    start=date(2025,1,1)
    fids=[f"synthetic-{i}" for i in range(100)]
    events=[(f"event-{i}-{kind}",kind,(start+timedelta(days=i)).isoformat()) for i in range(0,365,2)
            for kind in ("bear_trap","alliance_mobilization")]
    with transaction(path) as db:
        db.execute("INSERT INTO alliance_groups(id,name) VALUES ('g','Synthetic')")
        db.execute("INSERT INTO alliances(id,group_id,name,tag,state_id,alliance_type) VALUES ('a','g','Primary','P','1001','primary')")
        db.executemany("INSERT INTO players(fid,nickname) VALUES (?,?)",[(f,f) for f in fids])
        db.executemany("INSERT INTO player_group_profiles(player_fid,group_id,primary_alliance_id,status,source_type) VALUES (?,'g','a','active','manual')",[(f,) for f in fids])
        db.executemany("INSERT INTO player_primary_alliance_history(player_fid,group_id,alliance_id,effective_observed_at,source_type) VALUES (?,'g','a','2024-12-01','manual')",[(f,) for f in fids])
        db.executemany("INSERT INTO events(id,event_type,occurred_on,status,alliance_id) VALUES (?,?,?,'published','a')",events)
        db.executemany("INSERT INTO event_sessions(id,event_id,session_key,started_at,host_alliance_id) VALUES (?,?,?,?, 'a')",
                       [(eid,eid,"trap_1" if kind=="bear_trap" else "main",day+"T15:00Z") for eid,kind,day in events])
        db.executemany("""INSERT INTO event_session_roster(session_id,player_fid,nickname,eligibility,registration,attendance)
            VALUES (?,?,?,'confirmed','unknown','confirmed_present')""",
            [(eid,f,f) for eid,kind,day in events for f in fids])
        db.executemany("INSERT INTO event_session_metrics(session_id,player_fid,metric_key,raw_value) VALUES (?,?,'points',?)",
            [(eid,f,i) for eid,kind,day in events if kind=="alliance_mobilization" for i,f in enumerate(fids)])
    calls=0
    original=analytics.history_home_set
    def counted(rows,day):
        nonlocal calls
        calls+=1
        return original(rows,day)
    monkeypatch.setattr(analytics,"history_home_set",counted)
    t=perf_counter()
    report=analytics.report(path,"g",None,start,date(2025,12,31),managed=True)
    elapsed=perf_counter()-t
    record_property("synthetic_year_report_seconds",round(elapsed,3))
    assert len(report["players"])==100
    assert report["published_events"]==366
    assert calls==183*100
    for p in report["players"]:
        assert p["overall_coverage"]["expected"]==366
        assert p["overall_coverage"]["resolved"]==366
        assert p["metrics"]["bear_trap"]["attendance"]["positive"]==183
        assert p["metrics"]["alliance_mobilization"]["points"]["samples"]==183
    # Compare one individual's history to the group report, not timings.
    player=analytics.report(path,"g",None,start,date(2025,12,31),fids[0],managed=True)["players"][0]
    group_player=next(p for p in report["players"] if p["fid"]==fids[0])
    assert player["overall_coverage"]==group_player["overall_coverage"]
    assert player["metrics"]==group_player["metrics"]
