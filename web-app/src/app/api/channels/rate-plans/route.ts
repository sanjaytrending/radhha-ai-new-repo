import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { isValidProvider } from '@/lib/channel-manager/providers';

/**
 * GET: Lists all rate plan mappings for the authenticated hotel.
 */
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;

    const query = `
      SELECT rp.id, rp.room_type_id, rp.provider, rp.ota_rate_plan_id, rp.ota_room_type_id, 
             rp.rate_override, rp.min_stay, rp.max_stay, rp.stop_sell, rp.closed_to_arrival, 
             rp.closed_to_departure, rp.allotment_override, rp.is_active, rp.created_at, rp.updated_at,
             rt.name AS room_type_name, rt.base_price
      FROM channel_rate_plans rp
      JOIN room_types rt ON rp.room_type_id = rt.id
      WHERE rp.hotel_id = $1
      ORDER BY rp.provider ASC, rt.name ASC
    `;
    const result = await db.tenantQuery(hotelId, query, [hotelId]);

    return NextResponse.json({
      success: true,
      ratePlans: result.rows,
    });
  } catch (error: any) {
    console.error('[GET Rate Plans Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST: Create or Update a rate plan mapping.
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;
    const body = await req.json();

    const { 
      room_type_id, provider, ota_rate_plan_id, ota_room_type_id,
      rate_override, min_stay, max_stay, stop_sell, 
      closed_to_arrival, closed_to_departure, allotment_override, is_active 
    } = body;

    if (!room_type_id) {
      return NextResponse.json({ error: 'Missing room_type_id' }, { status: 400 });
    }
    if (!provider || !isValidProvider(provider)) {
      return NextResponse.json({ error: 'Invalid provider' }, { status: 400 });
    }

    // Verify room type exists in the hotel
    const rtCheck = await db.tenantQuery(
      hotelId,
      'SELECT id FROM room_types WHERE id = $1 AND hotel_id = $2 LIMIT 1',
      [room_type_id, hotelId]
    );
    if (rtCheck.rowCount === 0) {
      return NextResponse.json({ error: 'Room type not found in this hotel' }, { status: 404 });
    }

    const query = `
      INSERT INTO channel_rate_plans (
        hotel_id, room_type_id, provider, ota_rate_plan_id, ota_room_type_id,
        rate_override, min_stay, max_stay, stop_sell, closed_to_arrival, 
        closed_to_departure, allotment_override, is_active, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, CURRENT_TIMESTAMP)
      ON CONFLICT (hotel_id, room_type_id, provider)
      DO UPDATE SET
        ota_rate_plan_id = EXCLUDED.ota_rate_plan_id,
        ota_room_type_id = EXCLUDED.ota_room_type_id,
        rate_override = EXCLUDED.rate_override,
        min_stay = EXCLUDED.min_stay,
        max_stay = EXCLUDED.max_stay,
        stop_sell = EXCLUDED.stop_sell,
        closed_to_arrival = EXCLUDED.closed_to_arrival,
        closed_to_departure = EXCLUDED.closed_to_departure,
        allotment_override = EXCLUDED.allotment_override,
        is_active = EXCLUDED.is_active,
        updated_at = CURRENT_TIMESTAMP
      RETURNING *
    `;

    const result = await db.tenantQuery(hotelId, query, [
      hotelId,
      room_type_id,
      provider,
      ota_rate_plan_id || null,
      ota_room_type_id || null,
      rate_override || null,
      min_stay ?? 1,
      max_stay ?? 365,
      stop_sell ?? false,
      closed_to_arrival ?? false,
      closed_to_departure ?? false,
      allotment_override || null,
      is_active ?? true
    ]);

    return NextResponse.json({
      success: true,
      ratePlan: result.rows[0],
    });
  } catch (error: any) {
    console.error('[POST Rate Plan Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * DELETE: Deletes a rate plan mapping.
 */
export async function DELETE(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Missing mapping ID' }, { status: 400 });
    }

    const query = `
      DELETE FROM channel_rate_plans 
      WHERE id = $1 AND hotel_id = $2
      RETURNING id
    `;
    const result = await db.tenantQuery(hotelId, query, [id, hotelId]);

    if (result.rowCount === 0) {
      return NextResponse.json({ error: 'Rate plan mapping not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      message: 'Successfully deleted rate plan mapping',
    });
  } catch (error: any) {
    console.error('[DELETE Rate Plan Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
