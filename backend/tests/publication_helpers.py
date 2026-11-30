"""Test helpers for explicit publication of previously saved evidence."""
def publish_saved(c,root,*,mode="partial",roster=None,expected_registered=None,homes=None,allow_downgrade=False):
    editor=c.get(root+"/editor").json()
    kind=editor["event_type"]
    revisions={s["id"]:s["revision"] for s in editor["sessions"]}
    if kind in ("foundry","canyon"):
        return c.post(root+"/publish-legions",json={"mode":mode,"revisions":revisions,**({"roster":roster} if roster is not None else {}),"allow_downgrade":allow_downgrade})
    if kind=="bear_trap":
        present={r["fid"] for s in editor["sessions"] for r in s["rows"] if r["attendance"]=="confirmed_present" or r["metrics"].get("damage",0)>0}
        data={"mode":mode,"revisions":revisions,"plan_revisions":editor["bear_plan"]["revisions"],"home_alliances":{f:h for f,h in (homes or {}).items() if mode=="complete" or f in present},"allow_downgrade":allow_downgrade}
        if mode=="complete":
            data.update(roster=roster,expected_keys=[s["session_key"] for s in editor["sessions"]])
        return c.post(root+"/publish-bear",json=data)
    s=editor["sessions"][0]
    data={"mode":mode,"revision":s["revision"],"session_id":s["id"],"rows":s["rows"],"allow_downgrade":allow_downgrade}
    if mode=="complete":
        data["roster"]=roster
        if expected_registered is not None:
            data["expected_registered"]=expected_registered
    return c.post(root+"/publish-single",json=data)


def complete_cycle(c,root,review):
    """Translate older test fixture arguments into the explicit review contract."""
    state=c.get(root+"/editor").json()
    mode={"mode":"complete","revisions":review["revisions"],"roster":review["roster"],"excused":review.get("excused",[]),"no_duty":review.get("no_duty",[])}
    if state["event_type"]=="bear_trap":
        keys=[s["session_key"] for s in state["sessions"]]
        if review["expected_sessions"]!=len(keys):
            keys.append("trap_30")
        return c.post(root+"/publish-bear",json={**mode,"plan_revisions":state["bear_plan"]["revisions"],"expected_keys":keys,"home_alliances":review.get("home_alliances",{})})
    return c.post(root+"/publish-legions",json=mode)
