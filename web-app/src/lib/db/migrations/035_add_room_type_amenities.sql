-- Migration 035: Add advanced metadata columns to room_types table for Feature 5 & 11 comparisons

ALTER TABLE room_types ADD COLUMN IF NOT EXISTS bed_type VARCHAR(100) DEFAULT 'King Bed';
ALTER TABLE room_types ADD COLUMN IF NOT EXISTS room_size VARCHAR(100) DEFAULT '300 sq ft';
ALTER TABLE room_types ADD COLUMN IF NOT EXISTS breakfast_included BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE room_types ADD COLUMN IF NOT EXISTS amenities TEXT[] DEFAULT '{}'::TEXT[];
ALTER TABLE room_types ADD COLUMN IF NOT EXISTS cancellation_policy TEXT DEFAULT 'Free cancellation up to 24 hours before check-in.';
