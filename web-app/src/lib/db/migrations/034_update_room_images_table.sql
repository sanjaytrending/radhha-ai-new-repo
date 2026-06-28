-- Migration 034: Update room_images table for advanced media gallery features
-- Add new columns required for Feature 3

ALTER TABLE room_images ADD COLUMN IF NOT EXISTS filename VARCHAR(255);
ALTER TABLE room_images ADD COLUMN IF NOT EXISTS public_url TEXT;
ALTER TABLE room_images ADD COLUMN IF NOT EXISTS storage_path TEXT;
ALTER TABLE room_images ADD COLUMN IF NOT EXISTS alt_text TEXT;
ALTER TABLE room_images ADD COLUMN IF NOT EXISTS uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE room_images ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL;
ALTER TABLE room_images ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

-- Populate public_url from image_url for existing rows if any
UPDATE room_images SET public_url = image_url WHERE public_url IS NULL;

-- For existing rows, fill filename if NULL
UPDATE room_images SET filename = substring(image_url from '[^/]+$') WHERE filename IS NULL;
