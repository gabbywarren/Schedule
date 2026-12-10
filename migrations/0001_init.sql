-- MTECH MA Clinical Lab Scheduler — Initial D1 Schema & Seed Data
-- All instructor/class IDs are immutable so renaming an instructor never loses bookings.

CREATE TABLE IF NOT EXISTS instructors (
  id TEXT PRIMARY KEY,
  campus_id TEXT NOT NULL,
  name TEXT NOT NULL,
  default_name TEXT NOT NULL,
  shift_label TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  campus_id TEXT NOT NULL,
  instructor_id TEXT NOT NULL,
  class_id TEXT NOT NULL,
  date TEXT NOT NULL,
  time_slot TEXT NOT NULL,
  student_name TEXT NOT NULL,
  visit_reason TEXT NOT NULL,
  custom_reason TEXT NOT NULL DEFAULT '',
  station TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Scheduled',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (instructor_id) REFERENCES instructors(id)
);

CREATE INDEX IF NOT EXISTS idx_bookings_class_date
  ON bookings (class_id, date);

CREATE INDEX IF NOT EXISTS idx_bookings_date
  ON bookings (date);

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_station_unique
  ON bookings (class_id, date, time_slot, station);

CREATE TABLE IF NOT EXISTS blocked_times (
  id TEXT PRIMARY KEY,
  campus_id TEXT NOT NULL,
  instructor_id TEXT NOT NULL,
  class_id TEXT NOT NULL,
  date TEXT NOT NULL,
  time_slot TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (instructor_id) REFERENCES instructors(id)
);

CREATE INDEX IF NOT EXISTS idx_blocked_class_date
  ON blocked_times (class_id, date);

CREATE INDEX IF NOT EXISTS idx_blocked_date
  ON blocked_times (date);

CREATE UNIQUE INDEX IF NOT EXISTS idx_blocked_unique
  ON blocked_times (class_id, date, time_slot);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Seed all 9 instructors across the 5 campuses (idempotent)
INSERT OR IGNORE INTO instructors (id, campus_id, name, default_name, shift_label, sort_order) VALUES
  ('lehi-inst-1',   'lehi',   'Lehi Instructor 1',            'Lehi Instructor 1',            'Morning',             1),
  ('lehi-inst-2',   'lehi',   'Lehi Instructor 2',            'Lehi Instructor 2',            'Midday',              2),
  ('lehi-inst-3',   'lehi',   'Lehi Instructor 3',            'Lehi Instructor 3',            'Afternoon / Evening', 3),
  ('orem-inst-1',   'orem',   'Orem Instructor 1',            'Orem Instructor 1',            'Day',                 1),
  ('provo-inst-1',  'provo',  'Provo Instructor 1 (Day)',     'Provo Instructor 1 (Day)',     'Day',                 1),
  ('provo-inst-2',  'provo',  'Provo Instructor 2 (Evening)', 'Provo Instructor 2 (Evening)', 'Evening',             2),
  ('payson-inst-1', 'payson', 'Payson Instructor 1 (Day)',    'Payson Instructor 1 (Day)',    'Day',                 1),
  ('payson-inst-2', 'payson', 'Payson Instructor 2 (Evening)','Payson Instructor 2 (Evening)','Evening',             2),
  ('heber-inst-1',  'heber',  'Heber Instructor 1',           'Heber Instructor 1',           'Day',                 1);

-- Seed default settings (idempotent)
INSERT OR IGNORE INTO settings (key, value) VALUES
  ('slot_duration_minutes', '30'),
  ('stations_per_slot', '2'),
  ('pin_configured', 'false');
