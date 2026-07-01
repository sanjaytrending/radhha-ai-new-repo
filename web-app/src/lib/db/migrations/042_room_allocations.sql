-- Migration 042: Room Allocations Table
-- Phase 23 - Rooms & Gallery Management Upgrade
-- Creates a dedicated room inventory table with all required fields

-- 1. Create room_allocations table
CREATE TABLE IF NOT EXISTS room_allocations (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
  room_number VARCHAR(20) NOT NULL,
  floor INTEGER NOT NULL DEFAULT 1,
  wing VARCHAR(100),
  bed_type VARCHAR(100) NOT NULL DEFAULT 'King Bed',
  capacity INTEGER NOT NULL DEFAULT 2,
  base_price DECIMAL(10, 2) NOT NULL DEFAULT 0,
  price_override DECIMAL(10, 2),
  status VARCHAR(20) NOT NULL DEFAULT 'available'
    CHECK (status IN ('available', 'occupied', 'maintenance', 'cleaning', 'reserved', 'out_of_service')),
  notes TEXT,
  staff_notes TEXT,
  amenities_override TEXT[] DEFAULT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- Ensure unique room numbers per hotel
  UNIQUE(hotel_id, room_number)
);

-- 2. Enable RLS
ALTER TABLE room_allocations ENABLE ROW LEVEL SECURITY;

-- 3. Create tenant isolation policy
DROP POLICY IF EXISTS room_allocations_isolation ON room_allocations;
CREATE POLICY room_allocations_isolation ON room_allocations
  FOR ALL
  USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- 4. Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_room_allocations_hotel ON room_allocations(hotel_id);
CREATE INDEX IF NOT EXISTS idx_room_allocations_room_type ON room_allocations(room_type_id);
CREATE INDEX IF NOT EXISTS idx_room_allocations_status ON room_allocations(status);
CREATE INDEX IF NOT EXISTS idx_room_allocations_floor ON room_allocations(floor);
CREATE INDEX IF NOT EXISTS idx_room_allocations_display_order ON room_allocations(hotel_id, display_order);
CREATE INDEX IF NOT EXISTS idx_room_allocations_active ON room_allocations(hotel_id, is_active) WHERE is_active = TRUE AND is_deleted = FALSE;

-- 5. Function to sync room_allocations to the legacy rooms table
CREATE OR REPLACE FUNCTION sync_room_allocation_to_rooms()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Insert into rooms table if not exists (for backward compatibility with bookings/calendar)
    INSERT INTO rooms (hotel_id, room_number, room_type_id, status)
    VALUES (NEW.hotel_id, NEW.room_number, NEW.room_type_id, NEW.status)
    ON CONFLICT (hotel_id, room_number) DO UPDATE SET
      room_type_id = EXCLUDED.room_type_id,
      status = EXCLUDED.status;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    -- Update rooms table
    UPDATE rooms
    SET room_type_id = NEW.room_type_id,
        status = NEW.status
    WHERE hotel_id = NEW.hotel_id AND room_number = NEW.room_number;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    -- Soft delete - set room as maintenance in rooms table
    UPDATE rooms
    SET status = 'maintenance'
    WHERE hotel_id = OLD.hotel_id AND room_number = OLD.room_number;
    RETURN OLD;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 6. Create trigger to sync room_allocations changes to rooms table
DROP TRIGGER IF EXISTS trigger_sync_room_allocation ON room_allocations;
CREATE TRIGGER trigger_sync_room_allocation
  AFTER INSERT OR UPDATE OR DELETE ON room_allocations
  FOR EACH ROW
  EXECUTE FUNCTION sync_room_allocation_to_rooms();

-- 7. Add unique constraint to rooms table for upsert
-- First clean up any duplicate room numbers if they exist (keep one)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'rooms_hotel_room_unique'
  ) THEN
    -- Delete duplicates keeping the first one
    DELETE FROM rooms r1 USING (
      SELECT MIN(id::text)::uuid as id, hotel_id, room_number
      FROM rooms
      GROUP BY hotel_id, room_number
      HAVING COUNT(*) > 1
    ) r2
    WHERE r1.hotel_id = r2.hotel_id
      AND r1.room_number = r2.room_number
      AND r1.id <> r2.id;

    ALTER TABLE rooms ADD CONSTRAINT rooms_hotel_room_unique UNIQUE (hotel_id, room_number);
  END IF;
END
$$;

-- 8. Grant permissions to radha_app role
GRANT SELECT, INSERT, UPDATE, DELETE ON room_allocations TO radha_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO radha_app;
