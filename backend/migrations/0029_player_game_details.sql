-- Provider-only cache. No changes to roster membership or historic observations.
CREATE TABLE player_game_details (
    player_fid TEXT PRIMARY KEY NOT NULL REFERENCES players(fid) ON DELETE CASCADE,
    source_observed_at TEXT,
    details_json TEXT,
    next_attempt_at TEXT NOT NULL,
    CHECK ((source_observed_at IS NULL) = (details_json IS NULL))
);
