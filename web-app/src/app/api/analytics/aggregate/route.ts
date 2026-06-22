import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { calculateDailyPMSMetrics } from '@/lib/analytics';

const INTERNAL_SECRET = process.env.INTERNAL_API_SECRET;
const ADMIN_ROLES = ['Hotel Admin', 'Super Admin'];

export async function POST(req: Request) {
  try {
    // Allow internal calls (cron jobs, workers) via shared secret header
    const internalHeader = req.headers.get('x-internal-secret');
    const isInternalCall = INTERNAL_SECRET && internalHeader === INTERNAL_SECRET;

    if (!isInternalCall) {
      const session = await getServerSession(authOptions);
      if (!session || !session.user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const { role: userRole } = session.user as any;
      if (!ADMIN_ROLES.includes(userRole)) {
        return NextResponse.json({ error: 'Forbidden: Admin access required.' }, { status: 403 });
      }
    }

    const body = await req.json();
    const { hotel_id, date } = body;

    if (!hotel_id) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    // Resolve target aggregation date (defaulting to yesterday)
    let targetDateStr = date;
    if (!targetDateStr) {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const y = yesterday.getFullYear();
      const m = String(yesterday.getMonth() + 1).padStart(2, '0');
      const d = String(yesterday.getDate()).padStart(2, '0');
      targetDateStr = `${y}-${m}-${d}`;
    }

    const result = await calculateDailyPMSMetrics(hotel_id, targetDateStr);

    return NextResponse.json({
      success: true,
      message: `Successfully aggregated daily metrics for property.`,
      date: targetDateStr,
      data: result,
    });

  } catch (error: any) {
    console.error('[POST Analytics Aggregate Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
