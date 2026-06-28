import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { db } from '@/lib/db/client';

export async function GET(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id');

    if (!hotelId) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    // Tenant check
    if ((token.role as string) !== 'Super Admin' && token.hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const result = await db.tenantQuery(
      hotelId,
      'SELECT name, address, settings, model_config FROM hotels WHERE id = $1',
      [hotelId]
    );

    if (result.rows.length === 0) {
      return NextResponse.json({ error: 'Hotel not found' }, { status: 404 });
    }

    const hotel = result.rows[0];

    return NextResponse.json({
      success: true,
      hotel: {
        name: hotel.name,
        address: hotel.address || '',
        settings: typeof hotel.settings === 'string' ? JSON.parse(hotel.settings) : hotel.settings,
        model_config: typeof hotel.model_config === 'string' ? JSON.parse(hotel.model_config) : hotel.model_config,
      }
    });

  } catch (error) {
    console.error('[GET Hotel Settings Route Error]:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { hotel_id, name, address, settings, model_config } = body;

    if (!hotel_id) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    // Role check: Only Admins/Managers (or Super Admins) can update settings
    if (!['Hotel Admin', 'Manager', 'Super Admin'].includes(token.role as string)) {
      return NextResponse.json({ error: 'Forbidden: Insufficient privileges' }, { status: 403 });
    }

    // Tenant check
    if ((token.role as string) !== 'Super Admin' && token.hotel_id !== hotel_id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (!name?.trim()) {
      return NextResponse.json({ error: 'Hotel name is required' }, { status: 400 });
    }

    // Fetch existing settings to merge them
    const existingRes = await db.tenantQuery(hotel_id, 'SELECT settings, model_config FROM hotels WHERE id = $1', [hotel_id]);
    if (existingRes.rows.length === 0) {
      return NextResponse.json({ error: 'Hotel not found' }, { status: 404 });
    }

    const currentHotel = existingRes.rows[0];
    const mergedSettings = {
      ...(typeof currentHotel.settings === 'string' ? JSON.parse(currentHotel.settings) : currentHotel.settings || {}),
      ...(settings || {})
    };

    const mergedModelConfig = {
      ...(typeof currentHotel.model_config === 'string' ? JSON.parse(currentHotel.model_config) : currentHotel.model_config || {}),
      ...(model_config || {})
    };

    await db.tenantQuery(
      hotel_id,
      `UPDATE hotels 
       SET name = $1, address = $2, settings = $3, model_config = $4 
       WHERE id = $5`,
      [
        name.trim(),
        address?.trim() || null,
        JSON.stringify(mergedSettings),
        JSON.stringify(mergedModelConfig),
        hotel_id
      ]
    );

    return NextResponse.json({
      success: true,
      message: 'Settings updated successfully'
    });

  } catch (error) {
    console.error('[POST Hotel Settings Route Error]:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
