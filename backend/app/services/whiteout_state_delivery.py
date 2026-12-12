"""Daily pull of public state event windows for the enabled production overlay."""

import asyncio
from datetime import datetime, timezone
import json
import logging
from urllib.request import HTTPRedirectHandler, Request, build_opener

from ..database import connection
from .whiteout_state_calendar import apply_state_snapshot

HOST = "vzn.fawlog.cc"
STATE = 4284
URL = ("https://raw.githubusercontent.com/FawLog/vzn-activity-tracker/"
       "refs/heads/calendar-public-feed/state-calendar/4284.json")
MAX_BYTES = 65536
RETRY_SECONDS = 600
logger = logging.getLogger("vzn.calendar.delivery")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def download_snapshot():
    request = Request(URL, headers={"Accept": "application/json", "Cache-Control": "no-cache",
                                    "User-Agent": "VZN-Calendar/1"})
    with build_opener(NoRedirect()).open(request, timeout=8) as response:
        if response.status != 200:
            raise ValueError("Unexpected calendar transport status")
        if response.headers.get("Content-Encoding", "identity") != "identity":
            raise ValueError("Unexpected calendar transport encoding")
        body = response.read(MAX_BYTES + 1)
    if len(body) > MAX_BYTES:
        raise ValueError("Calendar snapshot exceeded the size limit")
    return json.loads(body)


def active_target(path):
    with connection(path) as db:
        targets = db.execute("""SELECT f.group_id,f.calendar_date,f.enabled FROM whiteout_state_feed f
            JOIN alliances a ON a.group_id=f.group_id AND a.state_id=f.state_id
            JOIN alliance_groups g ON g.id=f.group_id
            WHERE f.state_id=? AND upper(trim(a.tag))='VZN'
            AND a.alliance_type='primary' AND a.status='active' AND g.status='active'""",
            (str(STATE),)).fetchall()
    return targets[0] if len(targets)==1 and targets[0]["enabled"] else None


def public_status(path, day):
    target=active_target(path)
    if target is None:
        return {"status":"not_enabled"}
    date=target["calendar_date"]
    return {"status":"current" if date==day.isoformat() else "stale","source_date":date}


def refresh(path, day, *, download=download_snapshot):
    target=active_target(path)
    if target is None:
        return "disabled_or_missing"
    if target["calendar_date"]>=day.isoformat():
        return "current"
    payload=download()
    result=apply_state_snapshot(path,target["group_id"],state_id=STATE,source_day=day,data=payload,only_if_enabled=True)
    return result.get("status","updated")


async def run_delivery(path, stop):
    while not stop.is_set():
        day=datetime.now(timezone.utc).date()
        try:
            status=await asyncio.to_thread(refresh,path,day)
            if status=="updated":
                logger.info("Public state calendar refreshed: state=%s date=%s",STATE,day)
        except Exception as error:
            logger.warning("Public state calendar not refreshed; kept previous snapshot: %s",type(error).__name__)
        try:
            await asyncio.wait_for(stop.wait(),timeout=RETRY_SECONDS)
        except TimeoutError:
            pass
