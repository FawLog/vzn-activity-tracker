-- Members deliberately keep the legacy admin authentication flag false.
ALTER TABLE admin_sessions ADD COLUMN member_group_id TEXT CHECK (member_group_id IS NULL OR is_authenticated = 0);
ALTER TABLE admin_sessions ADD COLUMN member_generation TEXT CHECK ((member_group_id IS NULL) = (member_generation IS NULL));
CREATE TABLE member_access (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  group_id TEXT NOT NULL REFERENCES alliance_groups(id) ON DELETE CASCADE,
  password_hash TEXT NOT NULL,
  generation TEXT NOT NULL
);
