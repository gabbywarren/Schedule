-- Migration 0008: Add student Practice sign-up option (General Practice + all procedures)
-- and per-instructor customizable Practice durations (10, 15, or 20 minutes).

ALTER TABLE bookings ADD COLUMN is_practice INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_bookings_practice_lookup
  ON bookings (class_id, date, is_practice, status);

CREATE TABLE IF NOT EXISTS instructor_practice_durations (
  instructor_id TEXT NOT NULL,
  visit_reason TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes IN (10, 15, 20)),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (instructor_id, visit_reason)
);

CREATE INDEX IF NOT EXISTS idx_inst_prac_dur_instructor
  ON instructor_practice_durations (instructor_id);
