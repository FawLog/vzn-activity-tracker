-- State-wide leaderboard cache. No changes to activity, membership or history.
CREATE TABLE state_player_board_cache (
    state_id TEXT PRIMARY KEY NOT NULL,
    checked_at TEXT,
    next_attempt_at TEXT NOT NULL
);
CREATE TABLE state_player_board_rows (
    state_id TEXT NOT NULL REFERENCES state_player_board_cache(state_id) ON DELETE CASCADE,
    player_fid TEXT NOT NULL,
    board TEXT NOT NULL,
    value_json TEXT NOT NULL,
    standing INTEGER CHECK (standing > 0),
    PRIMARY KEY (state_id, player_fid, board)
);

-- Get the new data on the next background pass, but keep the old snapshot
-- visible and don't bring forward a retry requested by the provider.
UPDATE player_game_details
SET next_attempt_at = '1970-01-01T00:00:00+00:00'
WHERE pending_retry = 0 AND details_json IS NOT NULL
  AND json_type(details_json, '$.arena_heroes') IS NULL;
