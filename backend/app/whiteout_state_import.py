"""Load a validated public state calendar from stdin into a designated database."""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import sys

from .services.whiteout_state_calendar import apply_state_snapshot, set_state_overlay


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", required=True, type=Path)
    parser.add_argument("--group", required=True)
    parser.add_argument("--state", required=True, type=int)
    parser.add_argument("action", choices=("ingest", "enable", "disable"))
    args = parser.parse_args()
    if args.database.is_symlink() or not args.database.is_file():
        parser.error("Select an existing, migrated VZN database")
    try:
        if args.action == "ingest":
            raw = sys.stdin.buffer.read(64 * 1024 + 1)
            if len(raw) > 64 * 1024:
                raise ValueError("Source snapshot is too large")
            result = apply_state_snapshot(
                str(args.database), args.group, state_id=args.state,
                source_day=datetime.now(timezone.utc).date(), data=json.loads(raw)
            )
        else:
            set_state_overlay(str(args.database), args.group, state_id=args.state, enabled=args.action=="enable")
            result = {"enabled": args.action=="enable", "state_id": args.state}
    except (ValueError, LookupError, OSError) as exc:
        print(f"Calendar operation rejected: {exc}", file=sys.stderr)
        return 1
    print(json.dumps(result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
