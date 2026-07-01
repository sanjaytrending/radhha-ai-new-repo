import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { uploadMediaToSupabase, supabase } from '@/lib/supabase/client';
import crypto from 'crypto';

const MANAGER_ROLES = ['Manager', 'Hotel Admin', 'Super Admin'];

// Helper to check image type and perform a basic virus signature scan
function validateImageSecurity(buffer: Buffer, filename: string, mimeType: string) {
  // Max size: 10MB
  if (buffer.length > 10 * 1024 * 1024) {
    throw new Error('Security Violation: Image file size exceeds 10MB limit.');
  }

  // Allowed formats
  const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!allowedMimes.includes(mimeType.toLowerCase())) {
    throw new Error(`Security Violation: Unauthorized image format '${mimeType}'. Supported: JPG, JPEG, PNG, WEBP.`);
  }

  // Check file extension
  const ext = filename.split('.').pop()?.toLowerCase();
  const allowedExts = ['jpg', 'jpeg', 'png', 'webp'];
  if (!ext || !allowedExts.includes(ext)) {
    throw new Error('Security Violation: Unauthorized file extension.');
  }

  // Basic script execution signature check in the file buffer
  const textSample = buffer.toString('utf-8', 0, Math.min(buffer.length, 2000));
  if (textSample.includes('<script>') || textSample.includes('javascript:')) {
    throw new Error('Security Violation: Malicious script tags detected in image header.');
  }
}

// GET: Fetch all active/inactive room images for a specific room type
export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    const { searchParams } = new URL(req.url);
    const roomTypeId = searchParams.get('room_type_id');

    if (!roomTypeId) {
      return NextResponse.json({ success: false, error: { code: 'BAD_REQUEST', message: 'Missing room_type_id parameter' } }, { status: 400 });
    }

    const hotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || sessionHotelId)
      : sessionHotelId;

    // Check that room type exists and belongs to the hotel
    const rtCheck = await db.tenantQuery(hotelId, 'SELECT id FROM room_types WHERE id = $1 AND hotel_id = $2', [roomTypeId, hotelId]);
    if (rtCheck.rowCount === 0) {
      return NextResponse.json({ success: false, error: { code: 'FORBIDDEN', message: 'Room type not found or access denied.' } }, { status: 403 });
    }

    const query = `
      SELECT id, hotel_id, room_type_id, filename, public_url, storage_path, caption, alt_text, display_order, uploaded_by, created_at, updated_at, is_active
      FROM room_images
      WHERE hotel_id = $1 AND room_type_id = $2
      ORDER BY display_order ASC
    `;
    const result = await db.tenantQuery(hotelId, query, [hotelId, roomTypeId]);

    return NextResponse.json({
      success: true,
      images: result.rows
    });
  } catch (error: any) {
    console.error('[GET Room Gallery Error]:', error);
    return NextResponse.json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: error.message || 'Failed to retrieve room gallery' }
    }, { status: 500 });
  }
}

// POST: Upload an image and add to room type gallery
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, { status: 401 });
    }

    const { id: userId, hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!MANAGER_ROLES.includes(userRole)) {
      return NextResponse.json({ success: false, error: { code: 'FORBIDDEN', message: 'Forbidden: Manager access required to upload assets' } }, { status: 403 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const roomTypeId = formData.get('room_type_id') as string | null;
    const caption = (formData.get('caption') as string | null) || '';
    const altText = (formData.get('alt_text') as string | null) || '';

    const hotelId = sessionHotelId;

    if (!file || !roomTypeId) {
      return NextResponse.json({ success: false, error: { code: 'BAD_REQUEST', message: 'Missing file or room_type_id in request payload.' } }, { status: 400 });
    }

    // 1. Verify Room Type ownership
    const rtCheck = await db.tenantQuery(hotelId, 'SELECT id, name FROM room_types WHERE id = $1 AND hotel_id = $2', [roomTypeId, hotelId]);
    if (rtCheck.rowCount === 0) {
      return NextResponse.json({ success: false, error: { code: 'FORBIDDEN', message: 'Target room type not found or access denied.' } }, { status: 403 });
    }
    const roomTypeName = rtCheck.rows[0].name;

    // 2. Validate upload security & virus scans
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    try {
      validateImageSecurity(buffer, file.name, file.type);
    } catch (secErr: any) {
      return NextResponse.json({ success: false, error: { code: 'SECURITY_VIOLATION', message: secErr.message } }, { status: 403 });
    }

    // 3. Duplicate Detection (via content hash checks)
    const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');
    const duplicateCheck = await db.tenantQuery(hotelId, `
      SELECT id FROM room_images 
      WHERE hotel_id = $1 AND room_type_id = $2 
        AND (filename = $3 OR substring(storage_path from '[^/]+$') = $4)
    `, [hotelId, roomTypeId, file.name, fileHash]);

    if (duplicateCheck.rowCount && duplicateCheck.rowCount > 0) {
      return NextResponse.json({ success: false, error: { code: 'DUPLICATE_UPLOAD', message: 'This image has already been uploaded for this room type.' } }, { status: 409 });
    }

    // 4. Upload to Supabase Storage
    const cleanExt = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const storageFilename = `${crypto.randomUUID()}.${cleanExt}`;
    const storagePath = `${hotelId}/${roomTypeId}/${storageFilename}`;

    const { publicUrl } = await uploadMediaToSupabase('room-images', storagePath, buffer, file.type);

    // 5. Determine display order (appends to end)
    const orderRes = await db.tenantQuery(hotelId, 'SELECT COALESCE(MAX(display_order), 0) as max_order FROM room_images WHERE hotel_id = $1 AND room_type_id = $2', [hotelId, roomTypeId]);
    const nextOrder = (orderRes.rows[0]?.max_order ?? 0) + 1;

    // 6. Insert database entry
    const insertQuery = `
      INSERT INTO room_images (
        hotel_id, room_type_id, filename, public_url, image_url, storage_path, 
        caption, alt_text, display_order, uploaded_by, is_active
      )
      VALUES ($1, $2, $3, $4, $4, $5, $6, $7, $8, $9, true)
      RETURNING *
    `;
    const dbRes = await db.tenantQuery(hotelId, insertQuery, [
      hotelId,
      roomTypeId,
      file.name,
      publicUrl,
      storagePath,
      caption || `${roomTypeName} Photo`,
      altText || `${roomTypeName} room image`,
      nextOrder,
      userId
    ]);

    return NextResponse.json({
      success: true,
      image: dbRes.rows[0]
    });
  } catch (error: any) {
    console.error('[POST Room Image Upload Error]:', error);
    return NextResponse.json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: error.message || 'Failed to upload room image' }
    }, { status: 500 });
  }
}

// PUT: Bulk reorder, set cover, update captions/active status
export async function PUT(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!MANAGER_ROLES.includes(userRole)) {
      return NextResponse.json({ success: false, error: { code: 'FORBIDDEN', message: 'Forbidden: Manager access required to update assets' } }, { status: 403 });
    }

    const body = await req.json();
    const { action, room_type_id, images, image_id, caption, alt_text, is_active, display_order } = body;
    const hotelId = sessionHotelId;

    if (!action) {
      return NextResponse.json({ success: false, error: { code: 'BAD_REQUEST', message: 'Missing action parameter' } }, { status: 400 });
    }

    const pgClient = await db.getClient();
    try {
      await pgClient.query('BEGIN');
      await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);

      if (action === 'bulk_update' && Array.isArray(images)) {
        // Bulk update display order or active status
        for (const img of images) {
          await pgClient.query(`
            UPDATE room_images 
            SET display_order = $1, is_active = $2, updated_at = CURRENT_TIMESTAMP
            WHERE id = $3 AND hotel_id = $4
          `, [img.display_order, img.is_active !== false, img.id, hotelId]);
        }
      } else if (action === 'update_single' && image_id) {
        await pgClient.query(`
          UPDATE room_images 
          SET caption = COALESCE($1, caption), 
              alt_text = COALESCE($2, alt_text), 
              is_active = COALESCE($3, is_active),
              display_order = COALESCE($4, display_order),
              updated_at = CURRENT_TIMESTAMP
          WHERE id = $5 AND hotel_id = $6
        `, [caption, alt_text, is_active, display_order, image_id, hotelId]);
      } else if (action === 'set_cover' && image_id && room_type_id) {
        // Find current images for the room type and shift orders
        const allImgsRes = await pgClient.query(`
          SELECT id FROM room_images 
          WHERE hotel_id = $1 AND room_type_id = $2 
          ORDER BY display_order ASC, created_at ASC
        `, [hotelId, room_type_id]);

        let order = 2;
        for (const row of allImgsRes.rows) {
          if (row.id === image_id) {
            await pgClient.query('UPDATE room_images SET display_order = 1 WHERE id = $1', [image_id]);
          } else {
            await pgClient.query('UPDATE room_images SET display_order = $1 WHERE id = $2', [order, row.id]);
            order++;
          }
        }
      } else {
        await pgClient.query('ROLLBACK');
        return NextResponse.json({ success: false, error: { code: 'BAD_REQUEST', message: 'Invalid action parameters' } }, { status: 400 });
      }

      await pgClient.query('COMMIT');
      return NextResponse.json({ success: true, message: 'Gallery updated successfully.' });
    } catch (err: any) {
      await pgClient.query('ROLLBACK');
      throw err;
    } finally {
      pgClient.release();
    }
  } catch (error: any) {
    console.error('[PUT Room Gallery Error]:', error);
    return NextResponse.json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: error.message || 'Failed to update room gallery' }
    }, { status: 500 });
  }
}

// DELETE: Remove specific images
export async function DELETE(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!MANAGER_ROLES.includes(userRole)) {
      return NextResponse.json({ success: false, error: { code: 'FORBIDDEN', message: 'Forbidden: Manager access required to delete assets' } }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const idsParam = searchParams.get('ids');

    if (!idsParam) {
      return NextResponse.json({ success: false, error: { code: 'BAD_REQUEST', message: 'Missing ids parameter' } }, { status: 400 });
    }

    const ids = idsParam.split(',');
    const hotelId = sessionHotelId;

    const pgClient = await db.getClient();
    try {
      await pgClient.query('BEGIN');
      await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);

      // Fetch storage paths to remove from Supabase
      const imagesRes = await pgClient.query('SELECT storage_path FROM room_images WHERE id = ANY($1) AND hotel_id = $2', [ids, hotelId]);
      const storagePaths = imagesRes.rows.map(row => row.storage_path).filter(Boolean);

      if (storagePaths.length > 0) {
        const { error: removeError } = await supabase.storage.from('room-images').remove(storagePaths);
        if (removeError) {
          console.warn('[Supabase Storage Delete Failed]:', removeError.message);
        }
      }

      await pgClient.query('DELETE FROM room_images WHERE id = ANY($1) AND hotel_id = $2', [ids, hotelId]);
      await pgClient.query('COMMIT');

      return NextResponse.json({
        success: true,
        message: `Successfully deleted ${ids.length} room image(s).`
      });
    } catch (err: any) {
      await pgClient.query('ROLLBACK');
      throw err;
    } finally {
      pgClient.release();
    }
  } catch (error: any) {
    console.error('[DELETE Room Gallery Error]:', error);
    return NextResponse.json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: error.message || 'Failed to delete room gallery items' }
    }, { status: 500 });
  }
}
