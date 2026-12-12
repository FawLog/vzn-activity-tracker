CREATE TABLE whiteout_state_feed (
    group_id TEXT NOT NULL REFERENCES alliance_groups(id),
    state_id TEXT NOT NULL,
    calendar_date TEXT NOT NULL,
    refreshed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0, 1)),
    PRIMARY KEY (group_id, state_id)
);
CREATE TABLE whiteout_state_windows (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL,
    state_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    name TEXT NOT NULL,
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL CHECK(ends_at > starts_at),
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
    cycle_id TEXT UNIQUE REFERENCES calendar_cycles(id) ON DELETE SET NULL,
    source_changed INTEGER NOT NULL DEFAULT 0 CHECK(source_changed IN (0,1)),
    UNIQUE (group_id, state_id, event_type, starts_at),
    FOREIGN KEY (group_id, state_id) REFERENCES whiteout_state_feed(group_id, state_id)
);
