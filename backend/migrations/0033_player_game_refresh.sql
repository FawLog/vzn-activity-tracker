ALTER TABLE player_game_details ADD COLUMN manual_requested_at TEXT;
ALTER TABLE player_game_details ADD COLUMN manual_status TEXT
    CHECK (manual_status IN ('queued', 'updated', 'unchanged', 'unavailable'));
ALTER TABLE player_game_details ADD COLUMN provider_retry_at TEXT;
