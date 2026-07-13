import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { createApprovalRequest, getApprovalRequests, getApprovalById, approveOrReject, cancelApproval } from '@/lib/automation';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id } = session.user as any;
  const hotelId = role === 'Super Admin' ? req.nextUrl.searchParams.get('hotel_id') || hotel_id : hotel_id;
  const status = req.nextUrl.searchParams.get('status') || undefined;
  const entityType = req.nextUrl.searchParams.get('entity_type') || undefined;
  const limit = Number(req.nextUrl.searchParams.get('limit')) || 50;
  const id = req.nextUrl.searchParams.get('id');
  try {
    if (id) { const approval = await getApprovalById(hotelId, id); return NextResponse.json({ success: true, ...approval }); }
    const approvals = await getApprovalRequests(hotelId, { status, entityType, limit });
    return NextResponse.json({ success: true, approvals });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id, id: userId } = session.user as any;
  const body = await req.json();
  const hotelId = role === 'Super Admin' ? body.hotel_id || hotel_id : hotel_id;

  // Handle approve/reject action
  if (body.action === 'approve' || body.action === 'reject') {
    if (!body.approval_id) return NextResponse.json({ error: 'approval_id required' }, { status: 400 });
    try {
      const result = await approveOrReject({ hotelId, approvalId: body.approval_id, userId, decision: body.action, comment: body.comment });
      return NextResponse.json({ success: true, ...result });
    } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
  }

  // Handle cancel action
  if (body.action === 'cancel') {
    if (!body.approval_id) return NextResponse.json({ error: 'approval_id required' }, { status: 400 });
    try { await cancelApproval(hotelId, body.approval_id); return NextResponse.json({ success: true }); }
    catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
  }

  // Create new approval request
  if (!body.title || !body.entity_type || !body.request_type) return NextResponse.json({ error: 'title, entity_type, request_type required' }, { status: 400 });
  try {
    const approval = await createApprovalRequest({
      hotelId, title: body.title, description: body.description,
      entityType: body.entity_type, entityId: body.entity_id, requestType: body.request_type,
      config: body.config, strategy: body.approval_strategy,
      escalationMinutes: body.escalation_minutes, expiresInMinutes: body.expires_in_minutes,
      assignees: body.assignees || [], requestedBy: userId, correlationId: body.correlation_id,
    });
    return NextResponse.json({ success: true, approval }, { status: 201 });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}
