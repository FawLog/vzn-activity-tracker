"""Read-only, evidence-aware analytics over published session records."""
import json
from collections import defaultdict, Counter
from datetime import date
from ..database import connection
from .whiteoutstats import normalize_avatar_url
from .alliance_scope import resolve_alliance_scope, managed_roster_condition, managed_event_home, event_home_sets, history_home_set, OUTSIDE_HOME

TYPES = ("alliance_championship", "alliance_mobilization", "bear_trap", "foundry", "canyon")
ACTIVITY_TYPES = tuple(kind for kind in TYPES if kind != "alliance_mobilization")
OUTCOMES = ("positive", "negative", "excused", "unknown")
METRICS = {"bear_trap": ("damage",), "alliance_mobilization": ("points", "missions_completed"), "foundry": ("personal_points",), "canyon": ("personal_points",)}


def counts(values):
    c = Counter(values)
    result = {k: c[k] for k in OUTCOMES}
    known = c["positive"] + c["negative"]
    result["known"] = known
    result["eligible_unknown"] = c["unknown"]
    result["rate"] = round(100 * c["positive"] / known, 2) if known else None
    return result


def registration(row, session):
    if row["eligibility"] == "no_duty" or row["registration"] == "excused":
        return "excused"
    if row["registration"] == "registered":
        return "positive"
    if row["registration"] == "not_registered" and row["eligibility"] == "confirmed" and session["roster_complete"] and session["registration_complete"]:
        return "negative"
    return "unknown"


def attendance(row, session):
    if row["eligibility"] == "no_duty" or row["attendance"] in ("excused", "no_duty"):
        return "excused"
    if row["attendance"] == "confirmed_present":
        return "positive"
    if row["attendance"] == "confirmed_absent" and row["eligibility"] == "confirmed" and session["roster_complete"] and session["attendance_complete"]:
        return "negative"
    return "unknown"


def bear_cycle(sessions, expected_keys=None, complete=False):
    by_key = {s["session_key"]: s["attendance_outcome"] for s in sessions}
    values = [by_key.get(k, "unknown") for k in (expected_keys or ("trap_1", "trap_2"))]
    if "positive" in values:
        return "positive"
    if complete and values and all(v in ("negative","excused") for v in values) and "negative" in values:
        return "negative"
    if complete and values and all(v == "excused" for v in values):
        return "excused"
    return "unknown"


def metric_summary(values):
    return {"samples": len(values), "total": str(sum(values)) if values else None,
            "average": round(sum(values) / len(values), 2) if values else None,
            "maximum": max(values) if values else None}


def project_event(event, ss, completed, home_sets, tracked, finalized, *, alliance_id, managed):
    """One event's read-only evidence projection shared by all published summaries."""
    kind=event["event_type"]
    session_by_id={s["id"]:s for s in ss}
    fids={f for s in ss for f in s["rows"]} | set(completed)
    entries=[]
    unknown_home=0
    for f in sorted(fids):
        homes=home_sets.get(f, set())
        final_row=completed.get(f)
        ordinary_without_home = False
        if managed:
            home, eligible, ordinary_without_home = managed_event_home(
                kind, alliance_id, homes, final_row, finalized, f in tracked,
                any(f in s["rows"] for s in ss))
        else:
            home=next(iter(homes)) if len(homes)==1 else None
            if home != OUTSIDE_HOME and final_row and final_row["home_alliance_id"]:
                home=final_row["home_alliance_id"]
            eligible=home!=OUTSIDE_HOME and (kind!="bear_trap" or alliance_id is None or home==alliance_id)
        if kind=="bear_trap" and home is None:
            unknown_home+=1
        if not eligible:
            continue
        evidence=[]
        for s in ss:
            row=s["rows"].get(f)
            if row is None:
                continue
            evidence.append({"session_id":s["id"],"session_key":s["session_key"],"started_at":s["started_at"],"host_alliance_id":s["host_alliance_id"],
                "nickname":row["nickname"],"eligibility":row["eligibility"],"registration":row["registration"],
                "attendance":row["attendance"],"role":row["role"],"registered_by":row["registered_by"],
                "registration_outcome":registration(row,s),"attendance_outcome":attendance(row,s),"metrics":row["metrics"]})
        if kind=="bear_trap":
            for item in evidence:
                if item["metrics"].get("damage",0)>0 and item["eligibility"]!="no_duty" and item["attendance"] not in ("excused","no_duty","confirmed_absent"):
                    item["attendance_outcome"]="positive"
        entry={"fid":f,"event_id":event["id"],"event_type":kind,"occurred_on":event["occurred_on"],"alliance_id":event["alliance_id"],"alliance_name":event["alliance_name"],"home_alliance_id":home,"sessions":evidence}
        final=final_row["outcome"] if finalized and final_row and not ordinary_without_home else None
        if kind in ("foundry", "canyon"):
            # Missing scores are negative only in a verified complete ranking; no fabricated zero metric.
            for item in evidence:
                score = item["metrics"].get("personal_points")
                if final in ("excused", "no_duty") or item["eligibility"] == "no_duty" or item["attendance"] in ("excused", "no_duty"):
                    item["attendance_outcome"] = "excused"
                elif kind == "foundry" and item["registration_outcome"] == "positive" and item["role"] and item["attendance"] == "confirmed_absent" and (score is None or score == 0):
                    item["attendance_outcome"] = "negative"
                elif score is not None:
                    item["attendance_outcome"] = "positive" if score > 0 else "negative" if item["registration_outcome"] == "positive" else "unknown"
                elif item["registration_outcome"] == "positive" and session_by_id[item["session_id"]]["registration_complete"] and session_by_id[item["session_id"]]["results_complete"]:
                    item["attendance_outcome"] = "negative"
                elif item["attendance_outcome"] != "negative":
                    item["attendance_outcome"] = "unknown"
            if ordinary_without_home:
                # An unverified home must not turn a partial ranking into
                # a penalty. A negative requires explicit eligibility and
                # a reviewed roster plus complete attendance or ranking.
                for item in evidence:
                    if item["attendance_outcome"] != "negative":
                        continue
                    session = session_by_id[item["session_id"]]
                    verified_negative = (
                        item["eligibility"] == "confirmed"
                        and session["roster_complete"]
                        and ((item["attendance"] == "confirmed_absent" and session["attendance_complete"])
                             or (session["registration_complete"] and session["results_complete"]))
                    )
                    if not verified_negative:
                        item["attendance_outcome"] = "unknown"
            registered = any(s["registration_outcome"] == "positive" for s in evidence)
            full_registration = {s["session_key"] for s in ss} == {"legion_1", "legion_2"} and all(s["registration_complete"] for s in ss)
            if final in ("excused", "no_duty"):
                entry["cycle_registration"] = "excused"
            elif registered:
                entry["cycle_registration"] = "positive"
            elif final is not None and final_row["roster_member"] and full_registration:
                entry["cycle_registration"] = "negative"
            else:
                entry["cycle_registration"] = "unknown"
            if any(s["attendance_outcome"] == "positive" for s in evidence):
                entry["cycle_attendance"] = "positive"
            elif final in ("excused", "no_duty"):
                entry["cycle_attendance"] = "excused"
            elif kind == "foundry" and any(s["attendance"] == "confirmed_absent" and s["attendance_outcome"] == "negative" and s["registration_outcome"] == "positive" for s in evidence):
                entry["cycle_attendance"] = "negative"
            elif final == "negative" and full_registration and all(s["results_complete"] for s in ss) and all(s["registration_outcome"] != "positive" or s["attendance_outcome"] != "unknown" for s in evidence):
                entry["cycle_attendance"] = "negative"
            else:
                entry["cycle_attendance"] = "unknown"
            entry["attendance_finalized"] = final is not None
        elif final is not None:
            entry["attendance_finalized"]=kind!="bear_trap" or bool(event["bear_cycle_complete"])
            entry["cycle_attendance"]="excused" if final=="no_duty" else final
        elif finalized and not ordinary_without_home:
            entry["cycle_attendance"]="unknown"
        elif kind=="bear_trap":
            entry["cycle_attendance"]=bear_cycle(evidence, [s["session_key"] for s in ss], bool(event["bear_cycle_complete"]))
        entries.append(entry)
    return entries, unknown_home


def published_event_projection(db, group_id, event):
    """Load one published event in the caller's read transaction."""
    event=dict(event)
    event.setdefault("alliance_name", "")
    eid=event["id"]
    sessions=[]
    for s in db.execute("SELECT * FROM event_sessions WHERE event_id=? ORDER BY session_key", (eid,)):
        session=dict(s)
        session["rows"]={}
        sessions.append(session)
    by_id={s["id"]:s for s in sessions}
    for r in db.execute("""SELECT r.* FROM event_session_roster r
        JOIN event_sessions s ON s.id=r.session_id
        JOIN player_group_profiles p ON p.player_fid=r.player_fid AND p.group_id=?
        WHERE s.event_id=?""", (group_id,eid)):
        row=dict(r);row["metrics"]={}
        by_id[r["session_id"]]["rows"][r["player_fid"]]=row
    for m in db.execute("""SELECT m.* FROM event_session_metrics m
        JOIN event_sessions s ON s.id=m.session_id WHERE s.event_id=?""", (eid,)):
        row=by_id[m["session_id"]]["rows"].get(m["player_fid"])
        if row is not None:
            row["metrics"][m["metric_key"]]=m["raw_value"]
    finalized=bool(db.execute("SELECT 1 FROM event_completion_reviews WHERE event_id=?", (eid,)).fetchone())
    completed={r["player_fid"]:dict(r) for r in db.execute(
        "SELECT * FROM event_completion_roster WHERE event_id=?", (eid,))}
    condition,args=managed_roster_condition("tracked",event["alliance_id"])
    tracked={r["player_fid"] for r in db.execute(
        f"SELECT player_fid FROM player_group_profiles pgp WHERE group_id=? AND {condition}", (group_id,*args))}
    entries,_=project_event(event,sessions,completed,event_home_sets(db,group_id,event["occurred_on"]),
                            tracked,finalized,alliance_id=event["alliance_id"],managed=True)
    return sessions, entries, finalized


def legion_conflict(entry):
    return sum(s["registration_outcome"]=="positive" or s["attendance_outcome"]=="positive"
               for s in entry["sessions"])>1


def primary_event_fids(event, entries, home_sets, completed, finalized):
    return {f for f in home_sets.keys() | completed.keys() | {e["fid"] for e in entries}
            if managed_event_home(event["event_type"],event["alliance_id"],home_sets.get(f,set()),
                                  completed.get(f),finalized,False,False)[0]==event["alliance_id"]}


def participation_summary(event, entries, home_sets, completed, finalized, sessions):
    """Alliance card population: event-date primary home, never trap host.

    Known rates exclude unresolved/excused outcomes. Confirmed primary members
    without evidence are explicitly unknown, not silently absent or omitted.
    Saved ordinary-event evidence with unresolved home remains available in
    individual metrics, but cannot establish the alliance roster.
    """
    primary=event["alliance_id"]
    kind=event["event_type"]
    by_fid={e["fid"]:e for e in entries}
    eligible=primary_event_fids(event,entries,home_sets,completed,finalized)
    result={"eligible":len(eligible),"unresolved_home":sum(e["home_alliance_id"] is None for e in entries),
            "session_count":len(sessions),"conflicting_legions":0}
    if kind=="bear_trap":
        result["attendance"]=counts(by_fid[f].get("cycle_attendance","unknown") if f in by_fid else "unknown" for f in eligible)
        result["complete_cycles"]=int(bool(event["bear_cycle_complete"]))
    elif kind in ("foundry","canyon"):
        registration_outcomes=[]
        attended=[]
        for f in eligible:
            e=by_fid.get(f)
            registration_outcome=e.get("cycle_registration","unknown") if e else "unknown"
            registration_outcomes.append(registration_outcome)
            if not e:
                continue
            if legion_conflict(e):
                result["conflicting_legions"]+=1
            if registration_outcome=="positive":
                # One registration per event, presence in either legion wins.
                obligations=[s["attendance_outcome"] for s in e["sessions"] if s["registration_outcome"]=="positive"]
                if any(s["attendance_outcome"]=="positive" for s in e["sessions"]):
                    attended.append("positive")
                elif obligations and all(v=="excused" for v in obligations):
                    attended.append("excused")
                elif obligations and all(v in ("negative","excused") for v in obligations):
                    attended.append("negative")
                else:
                    attended.append("unknown")
        result["registration"]=counts(registration_outcomes)
        result["attendance"]=counts(attended)
    return result


def championship_reviewed_roster(event, sessions, home_sets, baseline):
    """Complete single-session publication is independent event-date roster evidence."""
    if len(sessions)!=1 or sessions[0]["session_key"]!="main" or not all(
        sessions[0][flag] for flag in ("roster_complete","registration_complete")):
        return None
    if baseline is not None:
        if baseline.get("mode")!="complete":
            return None
        roster=set(baseline["roster"])
    else:
        # Legacy complete publication: the saved confirmed/no-duty rows are
        # the historical roster, not the current alliance roster.
        roster={f for f,r in sessions[0]["rows"].items() if r["eligibility"] in ("confirmed","no_duty")}
    return {f for f in roster if home_sets.get(f,set()) in (set(),{None},{event["alliance_id"]})}


def chat_event_summary(event, entries, eligible, sessions, *, reviewed_championship=False):
    """Only verified event-date primary FIDs or an explicitly reviewed Championship roster."""
    kind=event["event_type"]
    by_fid={e["fid"]:e for e in entries if e["fid"] in eligible}
    outcomes=dict.fromkeys(eligible,"unknown")
    result={"eligible":len(eligible),
            "unresolved_home":sum(e["home_alliance_id"] is None for e in entries)}
    if kind=="bear_trap":
        outcomes.update({f:e.get("cycle_attendance","unknown") for f,e in by_fid.items()})
        result.update(attendance=counts(outcomes.values()),complete=bool(event["bear_cycle_complete"]))
    elif kind=="alliance_championship":
        if reviewed_championship:
            session=sessions[0]
            for f in eligible:
                if f in session["rows"]:
                    outcomes[f]=registration(session["rows"][f],session)
            result["unresolved_home"]=sum(e["home_alliance_id"] is None and e["fid"] not in eligible for e in entries)
        else:
            for f,e in by_fid.items():
                value=activity_cell(e,kind)
                outcomes[f]=value if value in OUTCOMES else "unknown"
        result["registration"]=counts(outcomes.values())
    else:
        def assigned_outcome(items):
            values=[s["attendance_outcome"] for s in items]
            if "positive" in values:
                return "positive"
            if values and all(v=="excused" for v in values):
                return "excused"
            if values and all(v in ("negative","excused") for v in values):
                return "negative"
            return "unknown"

        assigned={}
        unassigned_present=0
        for f,e in by_fid.items():
            selected=[s for s in e["sessions"] if s["registration"]=="registered"]
            if selected:
                assigned[f]=selected
            value=e.get("cycle_attendance","unknown")
            outcomes[f]=value if value in OUTCOMES else "unknown"
            if value=="positive" and not selected:
                unassigned_present+=1
        complete_selection={s["session_key"] for s in sessions}=={"legion_1","legion_2"} and all(s["registration_complete"] for s in sessions)
        result.update(applicants=None,assigned=len(assigned) if assigned or complete_selection else None,
                      assignment_complete=complete_selection,
                      attendance=counts(assigned_outcome(items) for items in assigned.values()),
                      conflicting_legions=sum(legion_conflict(e) for e in by_fid.values()),
                      unassigned_present=unassigned_present)
        legions=[]
        for key in ("legion_1","legion_2"):
            session=next((s for s in sessions if s["session_key"]==key),None)
            if session is None:
                legions.append({"key":key,"assigned":None,"assignment_complete":False,"attendance":None,"outcome":None})
                continue
            members=[]
            for selected in assigned.values():
                items=[s for s in selected if s["session_key"]==key]
                if items:
                    members.append(items)
            complete=bool(session["registration_complete"])
            legions.append({"key":key,"assigned":len(members) if members or complete else None,
                            "assignment_complete":complete,
                            "attendance":counts(assigned_outcome(items) for items in members),
                            "outcome":session.get("foundry_details",{}).get("outcome"),
                            "rank":session.get("canyon_rank") if kind=="canyon" else None})
        result["legions"]=legions
    return result,outcomes


def new_overall_coverage():
    return dict(expected=0,resolved=0,unknown=0,unobserved=0,outside=0,
                unresolved_home=0,unverified_evidence=0,excused=0,partial_battles=0,last_activity=None)


def record_overall_coverage(coverage, event, home_sets, entries, completed, finalized,
                            contribution_points, battle_complete):
    """Count event-date eligibility independently of recorded outcomes.

    Only confirmed primary home (interval or compatible published review)
    enters the personal denominator. A known non-primary home is outside;
    missing/conflicting history stays unresolved. Ordinary-event fallback
    may contribute to the existing score, but never proves membership.
    """
    kind=event["event_type"]
    if kind not in ACTIVITY_TYPES:
        return {}
    personal={}
    primary=event["alliance_id"]
    day=event["occurred_on"]
    by_fid={e["fid"]:e for e in entries}
    for fid,c in coverage.items():
        entry=by_fid.get(fid)
        home,_,_=managed_event_home(kind,primary,home_sets.get(fid,set()),completed.get(fid),
                                     finalized,False,False)
        cell=activity_cell(entry) if entry is not None else "unknown"
        registration_outcome=None
        if kind=="alliance_championship":
            # Never mistake a finalized attendance outcome for registration.
            values={s["registration_outcome"] for s in entry["sessions"]}-{"unknown"} if entry is not None else set()
            registration_outcome=next(iter(values)) if len(values)==1 else "unknown"
        elif entry is not None and kind in ("foundry","canyon"):
            registration_outcome=entry.get("cycle_registration","unknown")
        personal[fid]={"home":"unresolved" if home is None else "primary" if home==primary else "outside",
                       "outcome":cell,"recorded":entry is not None,
                       "registration":registration_outcome,
                       "partial_battle":kind in ("foundry","canyon") and (not battle_complete or (entry is not None and legion_conflict(entry)))}
        if home is None:
            c["unresolved_home"]+=1
            if entry is not None:
                c["unverified_evidence"]+=1
        elif home!=primary:
            c["outside"]+=1
        else:
            c["expected"]+=1
            if entry is None:
                c["unobserved"]+=1
            else:
                cell=activity_cell(entry)
                if cell in ("unknown","mixed"):
                    c["unknown"]+=1
                else:
                    c["resolved"]+=1
                    if cell=="excused":
                        c["excused"]+=1
        if kind in ("foundry","canyon") and (not battle_complete or (entry is not None and legion_conflict(entry))) and (home==primary or entry is not None):
            c["partial_battles"]+=1
        if entry is not None:
            # Registration is activity even when the subsequent commitment was missed.
            active=(activity_cell(entry) in ("positive","present_no_show") or
                any(s["registration_outcome"]=="positive" and s["attendance_outcome"]!="excused"
                    for s in entry["sessions"]))
            if active and (c["last_activity"] is None or day>c["last_activity"]):
                c["last_activity"]=day
    return personal


def project_viewer_report(data):
    """Keep published outcomes and counts, not the editor's evidence/provenance."""
    for event in data["events"]:
        event.pop("evidence", None)
    for player in data["players"]:
        for entry in player.get("history", []):
            entry["sessions"] = [
                {key: value for key, value in session.items()
                 if key in ("session_id", "session_key", "started_at", "role",
                            "registration_outcome", "attendance_outcome", "metrics")}
                for session in entry["sessions"]
            ]
    return data


def report(path, group_id, alliance_id, start: date, end: date, fid=None, *, managed=False, viewer=False):
    if end < start or (end-start).days > 365:
        raise ValueError("Date range must be between 1 and 366 days")
    with connection(path) as db:
        db.execute("BEGIN")
        if not db.execute("SELECT 1 FROM alliance_groups WHERE id=?", (group_id,)).fetchone():
            raise LookupError("Group not found")
        if alliance_id and not db.execute("SELECT 1 FROM alliances WHERE id=? AND group_id=?", (alliance_id,group_id)).fetchone():
            raise LookupError("Alliance not found in selected group")
        if managed:
            alliance_id = resolve_alliance_scope(db, group_id).require_event_owner(alliance_id)
            if fid is not None:
                condition, args = managed_roster_condition("tracked", alliance_id)
                if not db.execute(
                    f"SELECT 1 FROM player_group_profiles pgp WHERE group_id=? AND player_fid=? AND {condition}",
                    (group_id, fid, *args),
                ).fetchone():
                    raise LookupError("Player not found in selected group")
        if fid is not None and not db.execute("SELECT 1 FROM player_group_profiles WHERE group_id=? AND player_fid=?", (group_id,fid)).fetchone():
            raise LookupError("Player not found in selected group")
        events = [dict(r) for r in db.execute("""
            SELECT e.id,e.event_type,e.occurred_on,e.alliance_id,e.bear_cycle_complete,e.previous_publication_json,a.name AS alliance_name
            FROM events e JOIN alliances a ON a.id=e.alliance_id
            WHERE a.group_id=? AND (? IS NULL OR a.id=? OR e.event_type=\'bear_trap\') AND e.status='published'
              AND e.occurred_on BETWEEN ? AND ?
            ORDER BY e.occurred_on,e.id
        """,(group_id,alliance_id,alliance_id,start.isoformat(),end.isoformat()))]
        if managed:
            events = [event for event in events if event["alliance_id"] == alliance_id]
        publication_baselines={}
        for event in events:
            raw_baseline=event.pop("previous_publication_json")
            if managed and fid is None and event["event_type"]=="alliance_championship" and raw_baseline:
                publication_baselines[event["id"]]=json.loads(raw_baseline)
        managed_event_ids = {event["id"] for event in events}
        sessions = defaultdict(list)
        for r in db.execute("""
            SELECT s.* FROM event_sessions s JOIN events e ON e.id=s.event_id JOIN alliances a ON a.id=e.alliance_id
            WHERE a.group_id=? AND (? IS NULL OR a.id=? OR e.event_type=\'bear_trap\') AND e.status='published' AND e.occurred_on BETWEEN ? AND ?
            ORDER BY s.session_key
        """,(group_id,alliance_id,alliance_id,start.isoformat(),end.isoformat())):
            if r["event_id"] not in managed_event_ids:
                continue
            item=dict(r);item["rows"]={};sessions[r["event_id"]].append(item)
        session_by_id={s["id"]:s for v in sessions.values() for s in v}
        for detail in db.execute("""SELECT f.* FROM foundry_session_details f JOIN event_sessions s ON s.id=f.session_id
            JOIN events e ON e.id=s.event_id JOIN alliances a ON a.id=e.alliance_id
            WHERE a.group_id=? AND (? IS NULL OR a.id=?) AND e.event_type IN ('foundry','canyon') AND e.status='published' AND e.occurred_on BETWEEN ? AND ?""",
            (group_id,alliance_id,alliance_id,start.isoformat(),end.isoformat())):
            if detail["session_id"] in session_by_id:
                session=session_by_id[detail["session_id"]]
                session["foundry_details"] = {k: detail[k] for k in ("outcome","own_score","opponent_score","opponent_tag","opponent_name","opponent_state")}
                if detail["canyon_summary_json"]:
                    canyon=json.loads(detail["canyon_summary_json"])
                    rank=canyon.get("rank")
                    if type(rank) is int and rank in (1,2,3) and session["session_key"]=="legion_"+str(canyon.get("legion")):
                        session["canyon_rank"]=rank
        for r in db.execute("""
            SELECT r.* FROM event_session_roster r JOIN event_sessions s ON s.id=r.session_id
            JOIN events e ON e.id=s.event_id JOIN alliances a ON a.id=e.alliance_id
            JOIN player_group_profiles p ON p.player_fid=r.player_fid AND p.group_id=a.group_id
            WHERE a.group_id=? AND (? IS NULL OR a.id=? OR e.event_type=\'bear_trap\') AND e.status='published' AND e.occurred_on BETWEEN ? AND ?
              AND (? IS NULL OR r.player_fid=?)
        """,(group_id,alliance_id,alliance_id,start.isoformat(),end.isoformat(),fid,fid)):
            if r["session_id"] not in session_by_id:
                continue
            row=dict(r);row["metrics"]={};session_by_id[r["session_id"]]["rows"][r["player_fid"]]=row
        for m in db.execute("""
            SELECT m.* FROM event_session_metrics m JOIN event_sessions s ON s.id=m.session_id
            JOIN events e ON e.id=s.event_id JOIN alliances a ON a.id=e.alliance_id
            WHERE a.group_id=? AND (? IS NULL OR a.id=? OR e.event_type=\'bear_trap\') AND e.status='published' AND e.occurred_on BETWEEN ? AND ?
              AND (? IS NULL OR m.player_fid=?)
        """,(group_id,alliance_id,alliance_id,start.isoformat(),end.isoformat(),fid,fid)):
            if m["session_id"] not in session_by_id:
                continue
            row=session_by_id[m["session_id"]]["rows"].get(m["player_fid"])
            if row is not None:
                row["metrics"][m["metric_key"]]=m["raw_value"]
        profiles={}
        for p in db.execute("""
            SELECT p.player_fid AS fid,p.status AS group_status,p.primary_alliance_id,wsp.avatar_url,
            (SELECT n.nickname FROM player_nickname_observations n WHERE n.group_id=p.group_id AND n.player_fid=p.player_fid
              ORDER BY n.observed_at DESC,n.id DESC LIMIT 1) AS nickname
            FROM player_group_profiles p LEFT JOIN player_whiteoutstats_profiles wsp ON wsp.player_fid=p.player_fid AND wsp.group_id=p.group_id WHERE p.group_id=? AND (? IS NULL OR p.player_fid=?)
        """,(group_id,fid,fid)):
            profiles[p["fid"]]={**dict(p),"avatar_url":normalize_avatar_url(p["avatar_url"])}
        # The managed roster is a population boundary, not evidence that a
        # player belonged to the primary alliance on a particular date.
        tracked = set()
        if managed:
            condition, args = managed_roster_condition("tracked", alliance_id)
            tracked = {r["player_fid"] for r in db.execute(
                f"SELECT player_fid FROM player_group_profiles pgp WHERE group_id=? AND (? IS NULL OR player_fid=?) AND {condition}",
                (group_id, fid, fid, *args),
            )}
        finalized_ids={r["event_id"] for r in db.execute("""SELECT v.event_id FROM event_completion_reviews v
            JOIN events e ON e.id=v.event_id JOIN alliances a ON a.id=e.alliance_id
            WHERE a.group_id=? AND e.status='published' AND e.occurred_on BETWEEN ? AND ?""",
            (group_id,start.isoformat(),end.isoformat())) if r["event_id"] in managed_event_ids}
        completed=defaultdict(dict)
        for r in db.execute("""SELECT r.* FROM event_completion_roster r JOIN events e ON e.id=r.event_id JOIN alliances a ON a.id=e.alliance_id WHERE a.group_id=? AND e.status='published' AND e.occurred_on BETWEEN ? AND ? AND (? IS NULL OR r.player_fid=?)""",(group_id,start.isoformat(),end.isoformat(),fid,fid)):
            completed[r["event_id"]][r["player_fid"]]=dict(r)
        home_history=defaultdict(list)
        for h in db.execute("SELECT player_fid,alliance_id,effective_observed_at,ended_observed_at,source_type,source_transition_id FROM player_primary_alliance_history WHERE group_id=? AND (? IS NULL OR player_fid=?)",(group_id,fid,fid)):
            home_history[h["player_fid"]].append(dict(h))
    # Every historical participant is retained, plus current alliance roster for context.
    included={f for f,p in profiles.items() if fid is not None or (p["group_status"]=="active" and (alliance_id is None or p["primary_alliance_id"]==alliance_id))}
    histories=defaultdict(list)
    overall_coverage={f:new_overall_coverage() for f in tracked} if managed else {}
    event_reports=[]
    chat_current={f for f,p in profiles.items() if p["group_status"]=="active" and p["primary_alliance_id"]==alliance_id} if managed and fid is None else set()
    chat_active=set()
    chat_disqualified=set()
    home_day=None
    home_sets={}
    for event in events:
        kind=event["event_type"]
        ss=sessions[event["id"]]
        finalized=event["id"] in finalized_ids
        # The same date-only interval predicate as the single-event projection.
        # Events are sorted by day; reuse the exact same historical projection
        # for multiple events on one date, without caching across requests.
        if home_day!=event["occurred_on"]:
            home_day=event["occurred_on"]
            home_sets={f:history_home_set(hs,home_day) for f,hs in home_history.items()}
        entries,unknown_home=project_event(event,ss,completed[event["id"]],home_sets,tracked,
                                          finalized,alliance_id=alliance_id,managed=managed)
        for entry in entries:
            included.add(entry["fid"])
            histories[entry["fid"]].append(entry)
        # Compare contribution within each actual event, not across unlike point units.
        contribution_points = {}
        if kind == "alliance_mobilization":
            for e in entries:
                values = [s["metrics"]["points"] for s in e["sessions"] if "points" in s["metrics"]]
                if values and not all(s["eligibility"] == "no_duty" for s in e["sessions"]):
                    contribution_points[e["fid"]] = str(sum(values))
        battle_complete=bool(finalized and {s["session_key"] for s in ss}=={"legion_1","legion_2"}
                             and all(s["registration_complete"] and s["results_complete"] for s in ss))
        personal=record_overall_coverage(overall_coverage,event,home_sets,entries,completed[event["id"]],
                                    finalized,contribution_points,battle_complete) if managed else {}
        chat={}
        if managed and fid is None and kind in ACTIVITY_TYPES:
            eligible=primary_event_fids(event,entries,home_sets,completed[event["id"]],finalized)
            reviewed=championship_reviewed_roster(event,ss,home_sets,publication_baselines.get(event["id"])) if kind=="alliance_championship" else None
            if reviewed is not None:
                eligible=reviewed
            summary,outcomes=chat_event_summary(event,entries,eligible,ss,reviewed_championship=reviewed is not None)
            if reviewed is not None:
                # The event's reviewed roster can confirm registration independently
                # of home history. Do not change home, eligibility, or attendance.
                for player_fid,outcome in outcomes.items():
                    cell=personal.get(player_fid)
                    if cell is not None and cell["home"]!="outside" and outcome!="unknown":
                        cell["registration"]=outcome
            chat={"chat_participation":summary}
            for f in chat_current:
                if f in eligible:
                    value=outcomes[f]
                    if value=="positive":
                        chat_active.add(f)
                    elif value!="excused":
                        chat_disqualified.add(f)
                elif managed_event_home(kind,alliance_id,home_sets.get(f,set()),completed[event["id"]].get(f),
                                        finalized,False,False)[0] is None:
                    chat_disqualified.add(f)
            if summary.get("conflicting_legions"):
                chat_disqualified.update(e["fid"] for e in entries if e["fid"] in eligible and legion_conflict(e))
        event_reports.append({**event,**chat,**({"foundry_review_complete":battle_complete,"foundry_battles":[{"session_key":s["session_key"],"started_at":s["started_at"],"alliance_id":event["alliance_id"],**s.get("foundry_details",{})} for s in ss]} if kind=="foundry" else {}),"contribution_points":contribution_points,
            "contribution_complete":bool(kind == "alliance_mobilization" and ss and all(s["results_complete"] and s["roster_complete"] for s in ss)),
            "session_count":len(ss),"recorded_players":len(entries),"unknown_home_players":unknown_home,
            "evidence":[{k:s[k] for k in ("session_key","host_alliance_id","roster_complete","registration_complete","attendance_complete","results_complete")} for s in ss],
            **({"participation":participation_summary(event,entries,home_sets,completed[event["id"]],finalized,ss)}
               if managed and kind in ("bear_trap","foundry","canyon") else {}),
            "metrics":aggregate(entries,kind), "activity_cells": {e["fid"]: activity_cell(e) for e in entries},
            **({"personal_activity":personal} if managed and kind in ACTIVITY_TYPES else {})})
    players=[]
    for f in sorted(included,key=lambda f:((profiles[f]["nickname"] or f).casefold(),f)):
        history=histories[f]
        by_kind=defaultdict(list)
        for entry in history:
            by_kind[entry["event_type"]].append(entry)
        open_homes=[h for h in home_history[f] if h["ended_observed_at"] is None]
        current_home_since=(open_homes[0]["effective_observed_at"][:10] if len(open_homes)==1 and open_homes[0]["alliance_id"]==alliance_id and profiles[f]["group_status"]=="active" and profiles[f]["primary_alliance_id"]==alliance_id else None)
        players.append({**profiles[f],**({"current_home_since":current_home_since} if managed else {}),"metrics":{k:aggregate(by_kind[k],k) for k in TYPES},
                        **({"overall_coverage":overall_coverage[f]} if f in overall_coverage else {}),
                        **({"history":history} if fid is not None else {})})
    chat_overall={"chat_overall":{"members":len(chat_current),"active_participants":len(chat_active),
                                 "all_eligible_events":len(chat_active-chat_disqualified)}} if managed and fid is None else {}
    result = {"group_id":group_id,"alliance_id":alliance_id,"start":start.isoformat(),"end":end.isoformat(),**chat_overall,
            "published_events":len(events),"events":event_reports,"players":players,
            "coverage":{"events_with_sessions":sum(bool(sessions[e["id"]]) for e in events),"events_without_sessions":sum(not sessions[e["id"]] for e in events)},
            "semantics":{"rates":"known positive / (known positive + known negative); unknown and excused excluded","population":"recorded score evidence; personal coverage uses confirmed event-date home, unresolved membership is separate","bear":"one event is one cycle","legacy":"no session evidence means no analytics","metric_total":"decimal string"}}
    return project_viewer_report(result) if viewer else result


def activity_cell(entry, kind=None):
    kind = entry["event_type"] if kind is None else kind
    if kind in ("foundry", "canyon") and "cycle_registration" in entry:
        outcome = entry.get("cycle_attendance", "unknown")
        if outcome == "positive" and any(s["registration_outcome"] == "positive" and s["attendance_outcome"] == "negative" for s in entry["sessions"]):
            return "present_no_show"
        if outcome == "negative":
            if entry.get("cycle_registration") == "negative":
                return "not_registered"
            if any(s["registration_outcome"] == "positive" and s["attendance_outcome"] == "negative" for s in entry["sessions"]):
                return "no_show"
        return outcome
    if "cycle_attendance" in entry:
        return entry["cycle_attendance"]
    if kind=="alliance_championship":
        values=[s["registration_outcome"] for s in entry["sessions"]]
    elif kind in ("foundry","canyon"):
        values=[s["attendance_outcome"] for s in entry["sessions"]]
    elif kind=="alliance_mobilization":
        return "recorded" if any("points" in s["metrics"] or "missions_completed" in s["metrics"] for s in entry["sessions"]) else "unknown"
    else:
        return "unknown"
    # Preserve conflicting session evidence rather than hiding a no-show behind presence.
    known=set(values)
    if len(known)==1:
        return values[0]
    return "mixed" if len(known-{"unknown"})>1 else "unknown"


def aggregate(entries, kind):
    evidence=[s for e in entries for s in e["sessions"]]
    out={"observed_events":len(entries),"observed_sessions":len(evidence)}
    if kind in ("foundry", "canyon"):
        out["registration"]=counts(e.get("cycle_registration", "positive" if any(s["registration_outcome"] == "positive" for s in e["sessions"]) else "unknown") for e in entries)
        out["missed_unregistered"]=sum(activity_cell(e, kind) == "not_registered" for e in entries)
        out["missed_registered"]=sum(activity_cell(e, kind) == "no_show" for e in entries)
    elif kind == "alliance_championship":
        out["registration"]=counts(s["registration_outcome"] for s in evidence)
    if kind=="bear_trap":
        out["attendance"]=counts(e["cycle_attendance"] for e in entries)
    if kind in ("foundry","canyon"):
        out["attendance"]=counts(e.get("cycle_attendance", "positive" if any(s["attendance_outcome"]=="positive" for s in e["sessions"]) else "unknown") for e in entries)
        out["reliability"]=counts(s["attendance_outcome"] for s in evidence if s["registration_outcome"]=="positive")
        out["no_shows"]=out["reliability"]["negative"]
    for metric in METRICS.get(kind,()):
        out[metric]=metric_summary([s["metrics"][metric] for s in evidence if metric in s["metrics"]])
    return out
