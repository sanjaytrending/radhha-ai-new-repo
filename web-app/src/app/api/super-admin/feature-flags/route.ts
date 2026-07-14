import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { db } from '@/lib/db/client';

export async function GET(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET, cookieName: 'sa.session-token' });
    if (!token || (token as any).role !== 'Super Admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const category = searchParams.get('category') || '';
    const hotelId = searchParams.get('hotel_id') || '';

    let where = '';
    const params: any[] = [];
    if (category) { where = 'WHERE f.category = $1'; params.push(category); }

    const res = await db.query(
      `SELECT f.*,
        (SELECT COUNT(*) FROM hotel_feature_overrides WHERE feature_key = f.key)::integer as override_count
       FROM feature_flags f ${where}
       ORDER BY f.category, f.key`,
      params
    );

    let overrides: any[] = [];
    if (hotelId) {
      overrides = (await db.query(
        `SELECT * FROM hotel_feature_overrides WHERE hotel_id = $1`,
        [hotelId]
      )).rows;
    }

    return NextResponse.json({ success: true, flags: res.rows, overrides });
  } catch (err: any) {
    console.error('[Feature Flags GET]', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET, cookieName: 'sa.session-token' });
    if (!token || (token as any).role !== 'Super Admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { action } = body;

    if (action === 'create') {
      const { key, name, description, category, default_enabled, is_global, requires_plan } = body;
      const res = await db.query(
        `INSERT INTO feature_flags (key, name, description, category, default_enabled, is_global, requires_plan)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (key) DO UPDATE SET name=EXCLUDED.name, updated_at=CURRENT_TIMESTAMP RETURNING *`,
        [key, name, description, category || 'general', default_enabled || false, is_global !== false, requires_plan || null]
      );
      return NextResponse.json({ success: true, flag: res.rows[0] });
    }

    if (action === 'toggle-global') {
      const { key, enabled } = body;
      const res = await db.query(
        `UPDATE feature_flags SET default_enabled = $1, updated_at = CURRENT_TIMESTAMP WHERE key = $2 RETURNING *`,
        [enabled, key]
      );
      return NextResponse.json({ success: true, flag: res.rows[0] });
    }

    if (action === 'set-override') {
      const { hotel_id, feature_key, enabled } = body;
      const res = await db.query(
        `INSERT INTO hotel_feature_overrides (hotel_id, feature_key, enabled, created_by)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (hotel_id, feature_key) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = CURRENT_TIMESTAMP
         RETURNING *`,
        [hotel_id, feature_key, enabled, (token as any).id]
      );
      return NextResponse.json({ success: true, override: res.rows[0] });
    }

    if (action === 'remove-override') {
      const { hotel_id, feature_key } = body;
      await db.query(
        `DELETE FROM hotel_feature_overrides WHERE hotel_id = $1 AND feature_key = $2`,
        [hotel_id, feature_key]
      );
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Feature Flags POST]', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
