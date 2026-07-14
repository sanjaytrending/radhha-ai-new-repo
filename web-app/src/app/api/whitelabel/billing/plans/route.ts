import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { BillingService } from '@/lib/whitelabel';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const category = searchParams.get('category') || undefined;

    const plans = await BillingService.getPlans(category);
    return NextResponse.json({ success: true, data: plans });
  } catch (error) {
    console.error('[Plans List Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { plan_code, name, description, category, billing_cycle, base_price, currency, features, limits } = body;

    if (!plan_code || !name || !category || !billing_cycle || base_price === undefined) {
      return NextResponse.json({ error: 'plan_code, name, category, billing_cycle, and base_price are required' }, { status: 400 });
    }

    const plan = await BillingService.createPlan({ plan_code, name, description, category, billing_cycle, base_price, currency, features, limits });
    return NextResponse.json({ success: true, data: plan }, { status: 201 });
  } catch (error) {
    console.error('[Plan Create Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
