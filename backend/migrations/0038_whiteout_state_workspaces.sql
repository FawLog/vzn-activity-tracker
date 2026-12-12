CREATE TABLE whiteout_state_workspaces (
    window_id TEXT PRIMARY KEY REFERENCES whiteout_state_windows(id),
    occurrence_id TEXT UNIQUE REFERENCES calendar_occurrences(id) ON DELETE SET NULL
);
