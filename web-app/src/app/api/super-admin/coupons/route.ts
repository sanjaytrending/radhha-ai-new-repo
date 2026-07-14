import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { superAdminAuthOptions } from '@/lib/auth-super-admin';
import { db } from '@/lib/db/client';
import { writeAuditLog } from '@/lib/security/audit';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(superAdminAuthOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { role } = session.user as any;
    if (role !== 'Super Admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search') || '';
    const activeOnly = searchParams.get('active') !== 'false';
    const limit = parseInt(searchParams.get('limit') || '50', 10);
    const offset = parseInt(searchParams.get('offset') || '0', 10);

    let query = 'SELECT * FROM coupon_definitions WHERE 1=1';
    const params: any[] = [];
    let idx = 1;

    if (activeOnly) {
      query += ' AND is_active = true';
    }
    if (search) {
      query += ` AND (code ILIKE $${idx} OR description ILIKE $${idx})`;
      params.push(`%${search}%`);
      idx++;
    }

    const countRes = await db.query(`SELECT COUNT(*) AS count FROM coupon_definitions`);
    query += ` ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`;
    params.push(limit, offset);

    const itemsRes = await db.query(query, params);

    return NextResponse.json({
      success: true,
      coupons: itemsRes.rows,
      total: parseInt(countRes.rows[0].count, 10),
      pagination: { limit, offset },
    });
  } catch (error: any) {
    console.error('[GET Super Admin Coupons Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(superAdminAuthOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { role, id: userId } = session.user as any;
    if (role !== 'Super Admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { action, couponId, code, description, discountType, discountValue, maxUses, maxUsesPerHotel, applicablePlans, validFrom, validUntil } = body;
    const ipAddress = req.headers.get('x-forwarded-for') || '127.0.0.1';
    const userAgent = req.headers.get('user-agent') || 'Unknown';

    if (action === 'create-coupon') {
      if (!code || !discountType || discountValue === undefined || !validFrom || !validUntil) {
        return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
      }
      const res = await db.query(
        `INSERT INTO coupon_definitions (code, description, discount_type, discount_value, max_uses, max_uses_per_hotel, applicable_plans, valid_from, valid_until, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
        [
          code.toUpperCase(),
          description || '',
          discountType,
          discountValue,
          maxUses || 0,
          maxUsesPerHotel || 1,
          JSON.stringify(applicablePlans || []),
          validFrom,
          validUntil,
          userId,
        ]
      );
      writeAuditLog(userId, userId, 'create_coupon', 'coupon_definitions', res.rows[0].id, null, ipAddress, userAgent, { code, discountType, discountValue });
      return NextResponse.json({ success: true, coupon: res.rows[0] }, { status: 201 });
    }

    if (action === 'update-coupon') {
      if (!couponId) return NextResponse.json({ error: 'Missing couponId' }, { status: 400 });
      const res = await db.query(
        `UPDATE coupon_definitions SET description = $1, discount_type = $2, discount_value = $3, max_uses = $4,
         max_uses_per_hotel = $5, applicable_plans = $6, valid_from = $7, valid_until = $8, updated_at = CURRENT_TIMESTAMP
         WHERE id = $9 RETURNING *`,
        [description, discountType, discountValue, maxUses, maxUsesPerHotel, JSON.stringify(applicablePlans || []), validFrom, validUntil, couponId]
      );
      if (!res.rowCount) return NextResponse.json({ error: 'Coupon not found' }, { status: 404 });
      writeAuditLog(userId, userId, 'update_coupon', 'coupon_definitions', couponId, null, ipAddress, userAgent, { action: 'update-coupon' });
      return NextResponse.json({ success: true, coupon: res.rows[0] });
    }

    if (action === 'toggle-active') {
      if (!couponId) return NextResponse.json({ error: 'Missing couponId' }, { status: 400 });
      const curr = await db.query('SELECT is_active FROM coupon_definitions WHERE id = $1', [couponId]);
      if (!curr.rowCount) return NextResponse.json({ error: 'Coupon not found' }, { status: 404 });
      const newActive = !curr.rows[0].is_active;
      const res = await db.query(
        'UPDATE coupon_definitions SET is_active = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *',
        [newActive, couponId]
      );
      writeAuditLog(userId, userId, 'toggle_coupon', 'coupon_definitions', couponId, null, ipAddress, userAgent, { was_active: curr.rows[0].is_active, now_active: newActive });
      return NextResponse.json({ success: true, coupon: res.rows[0] });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (error: any) {
    console.error('[POST Super Admin Coupons Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
