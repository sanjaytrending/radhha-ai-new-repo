import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { supabase } from '@/lib/supabase/client';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    const { searchParams } = new URL(req.url);
    const hotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || sessionHotelId)
      : sessionHotelId;

    // 1. Fetch Room Types
    const rtQuery = `
      SELECT id, name, description, capacity, base_price, bed_type, room_size, breakfast_included, amenities, cancellation_policy
      FROM room_types
      WHERE hotel_id = $1
      ORDER BY name ASC
    `;
    const rtResult = await db.tenantQuery(hotelId, rtQuery, [hotelId]);

    // 2. Fetch all images for these room types
    const imgQuery = `
      SELECT id, room_type_id, filename, public_url, storage_path, caption, alt_text, display_order, is_active
      FROM room_images
      WHERE hotel_id = $1
      ORDER BY display_order ASC
    `;
    const imgResult = await db.tenantQuery(hotelId, imgQuery, [hotelId]);

    // Group images by room_type_id
    const imagesByRoomType: Record<string, any[]> = {};
    rtResult.rows.forEach(rt => {
      imagesByRoomType[rt.id] = [];
    });
    imgResult.rows.forEach(img => {
      if (imagesByRoomType[img.room_type_id]) {
        imagesByRoomType[img.room_type_id].push(img);
      }
    });

    // 3. Fetch Supabase storage usage statistics for this hotel
    let totalBytes = 0;
    let fileCount = 0;
    let storageConfigured = false;
    try {
      if (process.env.STORAGE_PROVIDER !== 'local' && process.env.SUPABASE_URL && !process.env.SUPABASE_URL.includes('mock.supabase.co') && !process.env.SUPABASE_URL.includes('real-supabase-project-id.supabase.co')) {
        // List files in hotelId prefix
        const { data: folders, error: foldersError } = await supabase.storage
          .from('room-images')
          .list(hotelId);

        if (!foldersError && folders) {
          storageConfigured = true;
          // Folders represent room_type_ids
          for (const folder of folders) {
            const { data: files, error: filesError } = await supabase.storage
              .from('room-images')
              .list(`${hotelId}/${folder.name}`);

            if (!filesError && files) {
              files.forEach((f: any) => {
                totalBytes += f.metadata?.size || 0;
                fileCount++;
              });
            }
          }
        }
      }
    } catch (storageErr) {
      console.warn('[Supabase Storage List Warning]:', storageErr);
    }

    const roomTypes = rtResult.rows.map(rt => ({
      ...rt,
      base_price: parseFloat(rt.base_price),
      images: imagesByRoomType[rt.id] || []
    }));

    return NextResponse.json({
      success: true,
      room_types: roomTypes,
      storage: {
        configured: storageConfigured,
        total_bytes: storageConfigured ? totalBytes : null,
        file_count: storageConfigured ? fileCount : null,
        max_bytes: storageConfigured ? 100 * 1024 * 1024 : null
      }
    }, {
      headers: {
        // Room types change infrequently — cache at Vercel edge for 60s
        'Cache-Control': 's-maxage=60, stale-while-revalidate=120',
      },
    });
  } catch (error: any) {
    console.error('[GET Room Types Error]:', error);
    return NextResponse.json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: error.message || 'Failed to retrieve room types' }
    }, { status: 500 });
  }
}

// POST: Add or update room type details
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!['Manager', 'Hotel Admin', 'Super Admin'].includes(userRole)) {
      return NextResponse.json({ success: false, error: { code: 'FORBIDDEN', message: 'Access denied.' } }, { status: 403 });
    }

    const body = await req.json();
    const { id, name, description, capacity, base_price, bed_type, room_size, breakfast_included, amenities, cancellation_policy } = body;
    const hotelId = sessionHotelId;

    if (!name || !capacity || base_price === undefined) {
      return NextResponse.json({ success: false, error: { code: 'BAD_REQUEST', message: 'Missing name, capacity, or base_price' } }, { status: 400 });
    }

    if (id) {
      // Update existing
      const updateQuery = `
        UPDATE room_types
        SET name = $1, description = $2, capacity = $3, base_price = $4,
            bed_type = $5, room_size = $6, breakfast_included = $7,
            amenities = $8, cancellation_policy = $9
        WHERE id = $10 AND hotel_id = $11
        RETURNING *
      `;
      const result = await db.tenantQuery(hotelId, updateQuery, [
        name, description, capacity, base_price,
        bed_type, room_size, breakfast_included,
        amenities || [], cancellation_policy,
        id, hotelId
      ]);

      if (result.rowCount === 0) {
        return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message: 'Room type not found.' } }, { status: 404 });
      }

      return NextResponse.json({ success: true, room_type: result.rows[0] });
    } else {
      // Insert new
      const insertQuery = `
        INSERT INTO room_types (
          hotel_id, name, description, capacity, base_price, 
          bed_type, room_size, breakfast_included, amenities, cancellation_policy
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING *
      `;
      const result = await db.tenantQuery(hotelId, insertQuery, [
        hotelId, name, description, capacity, base_price,
        bed_type, room_size, breakfast_included, amenities || [], cancellation_policy
      ]);

      return NextResponse.json({ success: true, room_type: result.rows[0] });
    }
  } catch (error: any) {
    console.error('[POST Room Type Error]:', error);
    return NextResponse.json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: error.message || 'Failed to save room type details' }
    }, { status: 500 });
  }
}
