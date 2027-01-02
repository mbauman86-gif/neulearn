-- NL-11 step 2: per-child kid sessions (KR5). Additive only: one new table and one index.
-- Apply at deploy time, before the new server starts. Safe to run more than once.
-- Undo (only if ever needed, after a backup): DROP TABLE IF EXISTS child_sessions;

CREATE TABLE IF NOT EXISTS child_sessions (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id varchar NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  activity_count integer NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS child_sessions_child_idx ON child_sessions (child_id, last_activity_at);
