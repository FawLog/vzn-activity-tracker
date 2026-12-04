-- Preserve the existing password hash/generation and its sessions.
CREATE TABLE group_member_access_new (
    group_id TEXT PRIMARY KEY NOT NULL REFERENCES alliance_groups(id) ON DELETE CASCADE,
    password_hash TEXT NOT NULL,
    generation TEXT NOT NULL
);
INSERT INTO group_member_access_new (group_id, password_hash, generation)
SELECT group_id, password_hash, generation FROM member_access;
DROP TABLE member_access;
ALTER TABLE group_member_access_new RENAME TO member_access;
