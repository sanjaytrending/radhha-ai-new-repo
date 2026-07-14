import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getPricingRules, createPricingRule, updatePricingRule, deletePricingRule, togglePricingRule, evaluatePricingRules, applyRulesToRate } from '@/lib/revenue';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    const hotelId = (session.user as any).hotel_id;
    if (!hotelId) return NextResponse.json({ success: false, error: 'No hotel' }, { status: 400 });

    const evaluate = req.nextUrl.searchParams.get('evaluate');
    if (evaluate === 'true') {
      const dateStr = req.nextUrl.searchParams.get('date') || new Date().toISOString().slice(0, 10);
      const roomTypeId = req.nextUrl.searchParams.get('roomTypeId') || undefined;
      const result = await evaluatePricingRules(hotelId, dateStr, roomTypeId);
      return NextResponse.json({ success: true, data: result });
    }

    const apply = req.nextUrl.searchParams.get('apply');
    if (apply === 'true') {
      const dateStr = req.nextUrl.searchParams.get('date') || new Date().toISOString().slice(0, 10);
      const roomTypeId = req.nextUrl.searchParams.get('roomTypeId') || '';
      const basePrice = parseFloat(req.nextUrl.searchParams.get('basePrice') || '0');
      const result = await applyRulesToRate(hotelId, basePrice, dateStr, roomTypeId);
      return NextResponse.json({ success: true, data: result });
    }

    const rules = await getPricingRules(hotelId);
    return NextResponse.json({ success: true, data: rules });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    const hotelId = (session.user as any).hotel_id;
    if (!hotelId) return NextResponse.json({ success: false, error: 'No hotel' }, { status: 400 });

    const body = await req.json();
    const userId = (session.user as any).id;

    if (body.action === 'create') {
      const rule = await createPricingRule(hotelId, userId, body);
      return NextResponse.json({ success: true, data: rule });
    }

    if (body.action === 'update' && body.ruleId) {
      const result = await updatePricingRule(body.ruleId, hotelId, body);
      return NextResponse.json({ success: true, data: result });
    }

    if (body.action === 'delete' && body.ruleId) {
      const result = await deletePricingRule(body.ruleId, hotelId);
      return NextResponse.json({ success: true, data: result });
    }

    if (body.action === 'toggle' && body.ruleId) {
      const result = await togglePricingRule(body.ruleId, hotelId, body.isActive);
      return NextResponse.json({ success: true, data: result });
    }

    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
