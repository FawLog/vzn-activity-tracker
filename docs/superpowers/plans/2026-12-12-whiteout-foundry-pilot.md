# WhiteoutStats Foundry pilot

1. Test an imported state window in a disposable group/DB. Verify one upcoming
   calendar item replaces local Foundry projections only after a valid snapshot.
2. Persist group/state-scoped window identity and local-cycle association.
   Ingest verified collector JSON through an explicit local CLI; no remote
   ingestion API, schedule, or production switch in this pilot.
3. Reuse an unambiguous existing native cycle, or let an officer enter the
   actual battle day and times on the imported card. Never invent game phases.
4. Red/green the exact repeat, shifted window, missing snapshot and manual data
   cases. Run backend/TS/browser tests off production. Use a disposable staging
   DB; document that production runner selection and daily activation are separate.

## Local staging handoff

The snapshot must come from the public calendar collector and must be applied
only after successful collection. No job should submit a partial or failed fetch.
For an isolated VZN database that has already started and migrated, import with:

    PYTHONPATH=backend python -m app.whiteout_foundry_import \
      --database /absolute/path/to/staging.sqlite3 --group <staging-group-id> \
      --snapshot /absolute/path/to/validated-foundry.json

The first valid snapshot with a Foundry window activates the rule for that
group/state. An empty first snapshot does not take over the schedule. A later
valid populated-calendar snapshot with no Foundry hides current Foundry cards;
it never deletes or changes officers’ records. Keep the calendar browser off the
production VPS under the project's environment policy; routine deployment and
the recurring runner/transport are intentionally not activated by this pilot.
