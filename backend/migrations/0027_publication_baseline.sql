-- Preserve the last reviewed roster and publication mode across draft corrections.
ALTER TABLE events ADD COLUMN previous_publication_json TEXT;
