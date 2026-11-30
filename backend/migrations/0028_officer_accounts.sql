-- Personal credentials are separate from the legacy owner and shared member access.
CREATE TABLE officer_accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  group_id TEXT NOT NULL REFERENCES alliance_groups(id) ON DELETE RESTRICT,
  role TEXT NOT NULL CHECK(role IN ('officer','analyst')),
  password_hash TEXT NOT NULL,
  generation TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE admin_sessions ADD COLUMN account_id TEXT REFERENCES officer_accounts(id) ON DELETE CASCADE
  CHECK(account_id IS NULL OR (is_authenticated=0 AND member_group_id IS NULL));
ALTER TABLE admin_sessions ADD COLUMN account_generation TEXT
  CHECK((account_id IS NULL)=(account_generation IS NULL));
CREATE INDEX idx_sessions_account_id ON admin_sessions(account_id);
