import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { superAdminAuthOptions } from '@/lib/auth-super-admin';
import { db } from '@/lib/db/client';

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
    const periodStart = searchParams.get('period_start') || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
    const periodEnd = searchParams.get('period_end') || new Date().toISOString().slice(0, 10);
    const hotelId = searchParams.get('hotel_id') || '';

    const summaryRes = await db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN category = 'ai_tokens' THEN total_cost ELSE 0 END), 0) AS ai_tokens_cost,
        COALESCE(SUM(CASE WHEN category = 'whatsapp' THEN total_cost ELSE 0 END), 0) AS whatsapp_cost,
        COALESCE(SUM(CASE WHEN category = 'storage' THEN total_cost ELSE 0 END), 0) AS storage_cost,
        COALESCE(SUM(CASE WHEN category = 'api_calls' THEN total_cost ELSE 0 END), 0) AS api_calls_cost,
        COALESCE(SUM(CASE WHEN category = 'ota' THEN total_cost ELSE 0 END), 0) AS ota_cost,
        COALESCE(SUM(CASE WHEN category = 'sms' THEN total_cost ELSE 0 END), 0) AS sms_cost,
        COALESCE(SUM(CASE WHEN category = 'email' THEN total_cost ELSE 0 END), 0) AS email_cost,
        COALESCE(SUM(total_cost), 0) AS grand_total
      FROM usage_records
      WHERE billing_period_start >= $1 AND billing_period_end <= $2
    `, [periodStart, periodEnd]);

    let perHotelQuery = `
      SELECT
        ur.hotel_id,
        h.name AS hotel_name,
        COALESCE(SUM(CASE WHEN ur.category = 'ai_tokens' THEN ur.total_cost ELSE 0 END), 0) AS ai_tokens_cost,
        COALESCE(SUM(CASE WHEN ur.category = 'whatsapp' THEN ur.total_cost ELSE 0 END), 0) AS whatsapp_cost,
        COALESCE(SUM(CASE WHEN ur.category = 'storage' THEN ur.total_cost ELSE 0 END), 0) AS storage_cost,
        COALESCE(SUM(CASE WHEN ur.category = 'api_calls' THEN ur.total_cost ELSE 0 END), 0) AS api_calls_cost,
        COALESCE(SUM(CASE WHEN ur.category = 'ota' THEN ur.total_cost ELSE 0 END), 0) AS ota_cost,
        COALESCE(SUM(ur.total_cost), 0) AS total_cost
      FROM usage_records ur
      LEFT JOIN hotels h ON ur.hotel_id = h.id
      WHERE ur.billing_period_start >= $1 AND ur.billing_period_end <= $2
    `;
    const params: any[] = [periodStart, periodEnd];

    if (hotelId) {
      perHotelQuery += ` AND ur.hotel_id = $3`;
      params.push(hotelId);
    }

    perHotelQuery += ` GROUP BY ur.hotel_id, h.name ORDER BY total_cost DESC LIMIT 50`;

    const perHotelRes = await db.query(perHotelQuery, params);

    const breakdownRes = await db.query(`
      SELECT category,
             COALESCE(SUM(usage_amount), 0) AS total_usage,
             COALESCE(SUM(total_cost), 0) AS total_cost,
             COUNT(DISTINCT hotel_id) AS hotel_count
      FROM usage_records
      WHERE billing_period_start >= $1 AND billing_period_end <= $2
      GROUP BY category
      ORDER BY total_cost DESC
    `, [periodStart, periodEnd]);

    return NextResponse.json({
      success: true,
      period: { start: periodStart, end: periodEnd },
      summary: summaryRes.rows[0],
      perHotel: perHotelRes.rows,
      breakdown: breakdownRes.rows,
    });
  } catch (error: any) {
    console.error('[GET Super Admin Usage Billing Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
