-- Migration 070: Backfill Room Allocations
-- Fixes Blocker 2 for existing hotels that were onboarded without room_allocations.
-- For every room_type that doesn't have an associated room_allocation, create a default one.

DO $$
DECLARE
    rt RECORD;
    hotel RECORD;
    counter INTEGER;
BEGIN
    FOR hotel IN SELECT id FROM hotels LOOP
        counter := 101;
        FOR rt IN SELECT id, capacity, base_price FROM room_types WHERE hotel_id = hotel.id LOOP
            -- Check if an allocation already exists for this room type
            IF NOT EXISTS (SELECT 1 FROM room_allocations WHERE hotel_id = hotel.id AND room_type_id = rt.id) THEN
                -- Insert a default allocation
                INSERT INTO room_allocations (
                    hotel_id, 
                    room_type_id, 
                    room_number, 
                    floor, 
                    bed_type, 
                    capacity, 
                    base_price, 
                    status,
                    is_active,
                    is_deleted
                ) VALUES (
                    hotel.id, 
                    rt.id, 
                    counter::TEXT, 
                    (counter / 100), 
                    'King Bed', 
                    COALESCE(rt.capacity, 2), 
                    COALESCE(rt.base_price, 2000), 
                    'available',
                    true,
                    false
                );
                counter := counter + 1;
            END IF;
        END LOOP;
    END LOOP;
END;
$$ LANGUAGE plpgsql;
