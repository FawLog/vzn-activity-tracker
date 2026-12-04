ALTER TABLE events ADD COLUMN correction_of TEXT REFERENCES events(id) ON DELETE CASCADE;
ALTER TABLE events ADD COLUMN correction_revision_json TEXT;
CREATE UNIQUE INDEX idx_events_one_correction ON events(correction_of) WHERE correction_of IS NOT NULL;
