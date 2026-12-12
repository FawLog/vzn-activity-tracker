"""Load a verified Foundry snapshot into an explicitly selected VZN database."""
import argparse
import json
from pathlib import Path
import sys

from .services.whiteout_calendar import apply_foundry_snapshot


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", required=True, type=Path)
    parser.add_argument("--group", required=True)
    parser.add_argument("--snapshot", required=True, type=Path)
    args = parser.parse_args()
    if not args.database.is_file():
        parser.error("Select an existing, migrated VZN database")
    try:
        with args.snapshot.open("rb") as source:
            raw = source.read(64 * 1024 + 1)
        if len(raw) > 64 * 1024:
            raise ValueError("Source snapshot is too large")
        result = apply_foundry_snapshot(str(args.database.resolve()),args.group,json.loads(raw))
    except (ValueError,LookupError,OSError) as exc:
        print(f"Import rejected: {exc}",file=sys.stderr)
        return 1
    print(json.dumps(result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
