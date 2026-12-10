-- Migration 0004: Role scoping, private instructor links, student class links & codes,
-- and index for Program Coordinator 3-month (90-day) all-sign-ups reporting.

ALTER TABLE instructors ADD COLUMN access_token TEXT NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_instructors_access_token
  ON instructors (access_token)
  WHERE access_token != '';

CREATE TABLE IF NOT EXISTS class_access (
  class_id TEXT PRIMARY KEY,
  instructor_id TEXT NOT NULL,
  campus_id TEXT NOT NULL,
  student_token TEXT NOT NULL UNIQUE,
  class_code TEXT NOT NULL UNIQUE,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (instructor_id) REFERENCES instructors(id)
);

CREATE INDEX IF NOT EXISTS idx_class_access_instructor
  ON class_access (instructor_id);

CREATE INDEX IF NOT EXISTS idx_bookings_date_campus
  ON bookings (date, campus_id, instructor_id, class_id);
