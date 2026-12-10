-- Add appointment duration (10 or 20 minutes) and set 10-minute base grid
ALTER TABLE bookings ADD COLUMN duration_minutes INTEGER NOT NULL DEFAULT 10;

UPDATE settings
SET value = '10', updated_at = datetime('now')
WHERE key = 'slot_duration_minutes';
