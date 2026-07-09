import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { createCampaign, listCampaigns } from '@/lib/campaigns';

const createSchema = z.object({
  name: z.string().min(1).max(255),
  type: z.enum(['template', 'text']),
  template_name: z.string().optional(),
  template_language: z.string().optional(),
  template_components: z.any().optional(),
  message_text: z.string().optional(),
  target_filter: z.record(z.string(), z.any()).optional(),
  scheduled_at: z.string().optional(),
});

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;
    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status') || undefined;
    const type = searchParams.get('type') || undefined;

    const campaigns = await listCampaigns(hotelId, { status, type });

    return NextResponse.json({ success: true, campaigns });
  } catch (error: any) {
    console.error('[GET Campaigns Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;
    const body = await req.json();

    const validation = createSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const campaign = await createCampaign(hotelId, validation.data);

    return NextResponse.json({ success: true, campaign }, { status: 201 });
  } catch (error: any) {
    console.error('[POST Campaign Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
