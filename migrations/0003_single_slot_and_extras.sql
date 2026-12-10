-- Add Extras sign-up queue support and set default capacity to 1 student per time slot
ALTER TABLE bookings ADD COLUMN is_extra INTEGER NOT NULL DEFAULT 0;

DROP INDEX IF EXISTS idx_bookings_station_unique;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_station_unique
  ON bookings (class_id, date, time_slot, station)
  WHERE is_extra = 0;

CREATE INDEX IF NOT EXISTS idx_bookings_student_lookup
  ON bookings (class_id, date, is_extra, status);

INSERT INTO settings (key, value, updated_at)
VALUES ('stations_per_slot', '1', datetime('now'))
ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now');
