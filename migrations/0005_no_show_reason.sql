-- Migration 0005: Record instructor-typed reason when a booking is marked No-Show / procedure not completed.

ALTER TABLE bookings ADD COLUMN no_show_reason TEXT NOT NULL DEFAULT '';
