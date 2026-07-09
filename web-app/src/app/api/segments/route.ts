import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { z } from 'zod';
import {
  createSegment, updateSegment, evaluateSegment,
  getSegmentGuests, getSegmentsWithCount, deleteSegment
} from '@/lib/segments';

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const createSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  criteria: z.record(z.string(), z.unknown()),
  is_dynamic: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id');
    const segmentId = searchParams.get('segment_id');

    if (!hotelId) return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    if ((token.role as string) !== 'Super Admin' && token.hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (segmentId) {
      const guests = await getSegmentGuests(segmentId);
      return NextResponse.json({ success: true, guests });
    }

    const segments = await getSegmentsWithCount(hotelId);
    return NextResponse.json({ success: true, segments });
  } catch (err: any) {
    console.error('[API /segments] Error:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { hotel_id: hotelId, role: userRole, id: userId } = token as any;
    const body = await req.json();
    const action = body.action || 'create';

    if (!hotelId) return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    if (userRole !== 'Super Admin' && token.hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (action === 'create') {
      const data = createSchema.parse(body);
      const segment = await createSegment(hotelId, { ...data, created_by: userId });
      return NextResponse.json({ success: true, segment }, { status: 201 });
    }

    if (action === 'update') {
      const { id, ...data } = body;
      if (!id || !uuidRegex.test(id)) {
        return NextResponse.json({ error: 'Valid segment id is required' }, { status: 400 });
      }
      const segment = await updateSegment(id, data);
      return NextResponse.json({ success: true, segment });
    }

    if (action === 'evaluate') {
      const { id } = body;
      if (!id || !uuidRegex.test(id)) {
        return NextResponse.json({ error: 'Valid segment id is required' }, { status: 400 });
      }
      const matched = await evaluateSegment(hotelId, id);
      return NextResponse.json({ success: true, matched });
    }

    if (action === 'delete') {
      const { id } = body;
      if (!id || !uuidRegex.test(id)) {
        return NextResponse.json({ error: 'Valid segment id is required' }, { status: 400 });
      }
      const deleted = await deleteSegment(id);
      if (!deleted) return NextResponse.json({ error: 'Segment not found' }, { status: 404 });
      return NextResponse.json({ success: true });
    }

    if (action === 'get_guests') {
      const { id } = body;
      if (!id || !uuidRegex.test(id)) {
        return NextResponse.json({ error: 'Valid segment id is required' }, { status: 400 });
      }
      const guests = await getSegmentGuests(id);
      return NextResponse.json({ success: true, guests });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: 'Validation failed', details: err.flatten().fieldErrors }, { status: 400 });
    }
    console.error('[API /segments POST] Error:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
