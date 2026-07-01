-- Migration 040: Alter room_images image_url to be nullable
ALTER TABLE room_images ALTER COLUMN image_url DROP NOT NULL;
