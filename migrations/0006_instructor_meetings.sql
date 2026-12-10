-- Add dedicated Meet with Instructor (1-on-1) sign-up support separate from clinical lab procedure slots
ALTER TABLE bookings ADD COLUMN is_meeting INTEGER NOT NULL DEFAULT 0;

DROP INDEX IF EXISTS idx_bookings_station_unique;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_station_unique
  ON bookings (class_id, date, time_slot, station)
  WHERE is_extra = 0 AND is_meeting = 0;

CREATE INDEX IF NOT EXISTS idx_bookings_meeting_lookup
  ON bookings (class_id, date, is_meeting, status);
