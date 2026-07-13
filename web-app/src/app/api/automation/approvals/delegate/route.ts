import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { delegateApproval } from '@/lib/automation';

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id, id: userId } = session.user as any;
  const body = await req.json();
  const hotelId = role === 'Super Admin' ? body.hotel_id || hotel_id : hotel_id;
  if (!body.approval_id || !body.to_user_id) return NextResponse.json({ error: 'approval_id and to_user_id required' }, { status: 400 });
  try {
    await delegateApproval({ hotelId, approvalId: body.approval_id, fromUserId: userId, toUserId: body.to_user_id, reason: body.reason });
    return NextResponse.json({ success: true });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}
