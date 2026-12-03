-- Refresh visible gear cached before slot and rarity were stored. Keep the
-- existing snapshot readable and respect any provider follow-up already queued.
UPDATE player_game_details
SET next_attempt_at = '1970-01-01T00:00:00+00:00'
WHERE pending_retry = 0
  AND json_type(details_json, '$.chief_gear.hidden') = 'false'
  AND json_type(details_json, '$.chief_gear.items[0]') = 'object'
  AND json_type(details_json, '$.chief_gear.items[0].slot') IS NULL;
