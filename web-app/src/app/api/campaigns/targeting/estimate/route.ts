import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { estimateCampaignReach } from '@/lib/campaigns/targeting';

const estimateSchema = z.object({
  target_filter: z.record(z.string(), z.any()),
});

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;
    const body = await req.json();

    const validation = estimateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { estimated_reach } = await estimateCampaignReach(hotelId, validation.data.target_filter);

    return NextResponse.json({ success: true, estimated_reach });
  } catch (error: any) {
    console.error('[POST Estimate Reach Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
