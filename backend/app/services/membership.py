"""Officer-reviewed membership decisions, separate from raw provider observations."""
from datetime import date, datetime, timezone
import hashlib
import json
import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictInt

from ..database import connection, transaction
from .alliance_scope import MANUAL_DAY_SUFFIX, managed_roster_condition, resolve_alliance_scope


class MembershipDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["change","temporary","correct","resume"]
    revision: str = Field(pattern=r"^[a-f0-9]{64}$")
    reason: str = Field(min_length=3,max_length=500)
    confirmed: Literal[True]
    alliance_id: str | None = Field(default=None,max_length=64)
    effective_on: date | None = None
    interval_id: StrictInt | None = None


def _digest(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(",",":")).encode()).hexdigest()


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds").replace("+00:00","Z")


def _time(value):
    parsed=datetime.fromisoformat(value.replace("Z","+00:00"))
    return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed.astimezone(timezone.utc)


def _one(db,sql,args):
    row=db.execute(sql,args).fetchone()
    return dict(row) if row else None


def _note(row):
    try:
        value=json.loads(row["manual_note"] or "{}")
        return value if isinstance(value,dict) else {}
    except (ValueError,TypeError):
        return {}


def _state(db,group_id,fid,scope):
    profile=_one(db,"""SELECT p.*,a.name AS home_name,
        (SELECT nickname FROM player_nickname_observations n WHERE n.group_id=p.group_id AND n.player_fid=p.player_fid
        ORDER BY observed_at DESC,id DESC LIMIT 1) AS nickname
        FROM player_group_profiles p LEFT JOIN alliances a ON a.id=p.primary_alliance_id
        WHERE p.group_id=? AND p.player_fid=?""",(group_id,fid))
    if profile is None:
        raise LookupError("Player not found in selected group")
    history=[dict(r) for r in db.execute("""SELECT h.*,a.name AS alliance_name,
        CASE WHEN h.alliance_id IS NULL AND h.source_type IN ('manual','transition_rule') AND h.source_transition_id IS NOT NULL THEN 1 ELSE 0 END AS confirmed_outside
        FROM player_primary_alliance_history h
        LEFT JOIN alliances a ON a.id=h.alliance_id WHERE h.group_id=? AND h.player_fid=?
        ORDER BY h.effective_observed_at,h.id""",(group_id,fid))]
    transitions=[dict(r) for r in db.execute("""SELECT t.*,a.name AS from_name,b.name AS to_name
        FROM player_alliance_transitions t LEFT JOIN alliances a ON a.id=t.from_alliance_id
        LEFT JOIN alliances b ON b.id=t.to_alliance_id WHERE t.group_id=? AND t.player_fid=?
        ORDER BY t.created_at DESC,t.id DESC""",(group_id,fid))]
    latest=_one(db,"""SELECT m.id,m.alliance_id,a.name AS alliance_name,m.observed_at FROM player_membership_observations m
        JOIN alliances a ON a.id=m.alliance_id WHERE m.group_id=? AND m.player_fid=?
        AND m.confidence='confirmed' ORDER BY m.observed_at DESC,m.id DESC LIMIT 1""",(group_id,fid))
    primary=scope.primary_alliance_id
    last_primary=_one(db,"""SELECT id,observed_at FROM player_membership_observations WHERE group_id=?
        AND player_fid=? AND alliance_id=? AND confidence='confirmed'
        ORDER BY observed_at DESC,id DESC LIMIT 1""",(group_id,fid,primary))
    absence=_one(db,"""SELECT id,observed_at FROM player_roster_absence_observations
        WHERE group_id=? AND player_fid=? AND alliance_id=? ORDER BY observed_at DESC,id DESC LIMIT 1""",(group_id,fid,primary))
    missing=None
    if absence and (not last_primary or absence["observed_at"]>last_primary["observed_at"]):
        snapshot=_one(db,"""SELECT s.id,s.source_observed_at,
            EXISTS(SELECT 1 FROM alliance_roster_snapshot_members m WHERE m.alliance_snapshot_id=s.id AND m.player_fid=?) AS present
            FROM alliance_stat_snapshots s WHERE s.alliance_id=? AND s.roster_complete=1
            ORDER BY s.source_observed_at DESC,s.id DESC LIMIT 1""",(fid,primary))
        if snapshot and not snapshot["present"] and snapshot["source_observed_at"]>=absence["observed_at"]:
            missing={"since":absence["observed_at"],"last_checked":snapshot["source_observed_at"],"snapshot_id":snapshot["id"]}
    evidence=_digest([latest,last_primary,missing])
    home=profile["primary_alliance_id"]
    current=profile["status"]=="active" and home==primary
    reasons=[]
    if current and missing:
        reasons.append("Missing from complete primary roster")
    if current and latest and latest["alliance_id"]!=primary:
        reasons.append("Observed in another tracked alliance")
    if not current and latest and latest["alliance_id"]==primary and not missing:
        reasons.append("Observed in primary; possible return")
    if home and latest and latest["alliance_id"]!=home and profile["source_type"]=="manual" and not current:
        reasons.append("Observation conflicts with confirmed home")
    manual=sorted((r for r in transitions if r["classification"]=="manual_corrected"),key=lambda r:(r["classified_at"] or "",r["id"]),reverse=True)
    decision=next((r for r in manual if _note(r).get("action") in ("change","temporary","resume")),None)
    if decision and _note(decision).get("evidence")==evidence:
        reasons=[]
    revision=_digest([profile,history,transitions,latest,last_primary,missing])
    return {"fid":fid,"nickname":profile["nickname"],"home_alliance_id":home,"home_name":profile["home_name"],
        "status":profile["status"],"manual_home":profile["source_type"]=="manual" and profile["status"]!="unconfirmed",
        "latest_observation":latest,"missing":missing,"reasons":reasons,"history":history,
        "decisions":[{**r,"decision":_note(r)} for r in manual],"revision":revision,"evidence":evidence,
        "can_change":home is not None or any(h["alliance_id"] is not None for h in history) or profile["status"]=="archived"}


def review(path,group_id):
    with connection(path) as db:
        db.execute("BEGIN")
        scope=resolve_alliance_scope(db,group_id)
        condition,args=managed_roster_condition("tracked",scope.primary_alliance_id)
        fids=[r["player_fid"] for r in db.execute(f"""SELECT player_fid FROM player_group_profiles pgp
            WHERE group_id=? AND ({condition} OR EXISTS(SELECT 1 FROM player_membership_observations m
            WHERE m.group_id=pgp.group_id AND m.player_fid=pgp.player_fid AND m.alliance_id=?))""",
            (group_id,*args,scope.primary_alliance_id))]
        items=[]
        for fid in fids:
            item=_state(db,group_id,fid,scope)
            if item["reasons"]:
                items.append({k:item[k] for k in ("fid","nickname","home_name","status","latest_observation","missing","reasons")})
        return {"items":sorted(items,key=lambda r:((r["nickname"] or r["fid"]).casefold(),r["fid"]))}


def detail(path,group_id,fid):
    with connection(path) as db:
        db.execute("BEGIN")
        scope=resolve_alliance_scope(db,group_id)
        return _state(db,group_id,fid,scope)


def decide(path,group_id,fid,payload):
    reason=payload.reason.strip()
    if len(reason)<3:
        raise ValueError("A specific reason is required")
    with transaction(path) as db:
        scope=resolve_alliance_scope(db,group_id)
        before=_state(db,group_id,fid,scope)
        if before["revision"]!=payload.revision:
            raise ValueError("Membership evidence changed; reload before confirming")
        if not before["can_change"]:
            raise ValueError("Resolve unconfirmed identity through roster synchronization first")
        action=payload.action
        current=before["home_alliance_id"]
        target=payload.alliance_id
        now=_now()
        transition=uuid.uuid4().hex
        history=before["history"]
        prior=None
        if action in ("change","correct"):
            if target is not None:
                if not db.execute("SELECT 1 FROM alliances WHERE group_id=? AND id=? AND (?='correct' OR status='active')",(group_id,target,action)).fetchone():
                    raise ValueError("Select an alliance in the selected group")
            if action=="change":
                if payload.interval_id is not None or payload.effective_on is None or payload.effective_on>datetime.now(timezone.utc).date():
                    raise ValueError("Specify a past or current UTC effective date")
                if target==current:
                    raise ValueError("Select a different home")
                effective=payload.effective_on.isoformat()+MANUAL_DAY_SUFFIX
                opens=[h for h in history if h["ended_observed_at"] is None]
                if len(opens)>1 or (opens and opens[0]["alliance_id"]!=current):
                    raise ValueError("Conflicting current intervals require separate historical review")
                prior=opens[0] if opens else None
                if prior and prior["effective_observed_at"][:10]>=payload.effective_on.isoformat():
                    raise ValueError("Effective date must follow the start of the current interval")
                if any(h["ended_observed_at"] is not None and _time(h["ended_observed_at"])>_time(effective) for h in history):
                    raise ValueError("Effective date overlaps closed history; correct that interval separately")
                from_home=current
            else:
                if payload.effective_on is not None or payload.interval_id is None:
                    raise ValueError("Select a closed history interval; its boundaries are preserved")
                prior=next((h for h in history if h["id"]==payload.interval_id and h["ended_observed_at"] is not None),None)
                if prior is None or (prior["alliance_id"]==target and (target is not None or prior["confirmed_outside"])):
                    raise ValueError("Select a closed interval and a different home")
                start,end=_time(prior["effective_observed_at"]),_time(prior["ended_observed_at"])
                if any(h["id"]!=prior["id"] and _time(h["effective_observed_at"])<end
                    and (h["ended_observed_at"] is None or _time(h["ended_observed_at"])>start) for h in history):
                    raise ValueError("Overlapping historical intervals require separate review")
                effective=prior["effective_observed_at"]
                from_home=prior["alliance_id"]
        else:
            if payload.alliance_id is not None or payload.interval_id is not None or payload.effective_on is not None:
                raise ValueError("This decision does not change home or dates")
            if action=="temporary" and (current is None or not before["reasons"]):
                raise ValueError("Temporary visit requires an existing home and unresolved evidence")
            if action=="resume" and (not before["manual_home"] or current is None or before["status"]!="active"):
                raise ValueError("Automatic transitions require a confirmed active home")
            effective=now
            from_home=target=current
        note=json.dumps({"action":action,"reason":reason,"evidence":before["evidence"],"before_interval":prior,
            "before_home":current,"before_status":before["status"],"before_manual":before["manual_home"]},
            ensure_ascii=False,sort_keys=True)
        db.execute("""INSERT INTO player_alliance_transitions
            (id,player_fid,group_id,from_alliance_id,to_alliance_id,first_observed_at,classification,classified_at,manual_note)
            VALUES (?,?,?,?,?,?,'manual_corrected',?,?)""",
            (transition,fid,group_id,from_home,target,effective,now,note))
        if action=="change":
            if prior:
                db.execute("UPDATE player_primary_alliance_history SET ended_observed_at=? WHERE id=?",(effective,prior["id"]))
            db.execute("""INSERT INTO player_primary_alliance_history
                (player_fid,group_id,alliance_id,effective_observed_at,source_type,source_transition_id)
                VALUES (?,?,?,?,'manual',?)""",(fid,group_id,target,effective,transition))
            db.execute("""UPDATE player_group_profiles SET primary_alliance_id=?,status=?,source_type='manual',
                updated_at=CURRENT_TIMESTAMP WHERE group_id=? AND player_fid=?""",
                (target,"active" if target else "archived",group_id,fid))
        elif action=="correct":
            db.execute("""UPDATE player_primary_alliance_history SET alliance_id=?,source_type='manual',source_transition_id=?
                WHERE id=?""",(target,transition,prior["id"]))
        elif action=="resume":
            db.execute("""UPDATE player_group_profiles SET source_type='transition_rule',updated_at=CURRENT_TIMESTAMP
                WHERE group_id=? AND player_fid=?""",(group_id,fid))
        if action in ("change","resume"):
            db.execute("""UPDATE player_alliance_transitions SET classification='disputed',classified_at=?,updated_at=CURRENT_TIMESTAMP
                WHERE group_id=? AND player_fid=? AND classification='temporary_pending'""",(now,group_id,fid))
        db.execute("INSERT INTO audit_log(action,entity_type,entity_id,actor) VALUES (?,?,?,vzn_actor())",
            ("membership_"+action,"player_alliance_transition",transition))
        return _state(db,group_id,fid,scope)
