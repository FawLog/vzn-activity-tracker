-- Preserve reviewed Foundry battle report independently of Canyon and personal metrics.
ALTER TABLE foundry_session_details ADD COLUMN foundry_report_json TEXT;
