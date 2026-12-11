-- Per-instructor customizable procedure durations (10, 15, or 20 minutes)
-- Strictly enforced when students book lab procedures on that instructor's schedule.
CREATE TABLE IF NOT EXISTS instructor_procedure_durations (
  instructor_id TEXT NOT NULL,
  visit_reason TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes IN (10, 15, 20)),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (instructor_id, visit_reason)
);

CREATE INDEX IF NOT EXISTS idx_inst_proc_dur_instructor
  ON instructor_procedure_durations (instructor_id);
