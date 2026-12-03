ALTER TABLE player_game_details
ADD COLUMN pending_retry INTEGER NOT NULL DEFAULT 0 CHECK (pending_retry IN (0, 1));

-- A v29 row without details could have been deferred for 12 hours while the
-- provider was still building the initial snapshot. Requeue it once, under
-- the usual account quota guard; leave valid snapshots and their cadence alone.
UPDATE player_game_details
SET next_attempt_at = '1970-01-01T00:00:00+00:00'
WHERE details_json IS NULL;
