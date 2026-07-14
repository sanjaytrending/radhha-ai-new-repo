import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { BillingService } from '@/lib/whitelabel';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotelId');
    const agencyId = searchParams.get('agencyId');

    let subscription = null;
    if (hotelId) {
      subscription = await BillingService.getHotelSubscription(hotelId);
    } else if (agencyId) {
      subscription = await BillingService.getAgencySubscription(agencyId);
    }

    return NextResponse.json({ success: true, data: subscription });
  } catch (error) {
    console.error('[Subscription Get Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { hotel_id, agency_id, plan_id, billing_cycle, trial_days } = body;

    if (!plan_id) {
      return NextResponse.json({ error: 'plan_id is required' }, { status: 400 });
    }

    const subscription = await BillingService.createSubscription({ hotel_id, agency_id, plan_id, billing_cycle, trial_days });
    return NextResponse.json({ success: true, data: subscription }, { status: 201 });
  } catch (error: any) {
    console.error('[Subscription Create Error]:', error);
    const message = error.message || 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: message.includes('not found') ? 404 : 500 });
  }
}
