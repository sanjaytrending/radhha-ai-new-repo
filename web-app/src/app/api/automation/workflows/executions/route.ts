import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { executeWorkflow, getExecutions, cancelExecution } from '@/lib/automation';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id } = session.user as any;
  const hotelId = role === 'Super Admin' ? req.nextUrl.searchParams.get('hotel_id') || hotel_id : hotel_id;
  const workflowId = req.nextUrl.searchParams.get('workflow_id') || undefined;
  const limit = Number(req.nextUrl.searchParams.get('limit')) || 50;
  try {
    const executions = await getExecutions(hotelId, workflowId, limit);
    return NextResponse.json({ success: true, executions });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id, id: userId } = session.user as any;
  const body = await req.json();
  const hotelId = role === 'Super Admin' ? body.hotel_id || hotel_id : hotel_id;
  if (!body.workflow_id) return NextResponse.json({ error: 'workflow_id is required' }, { status: 400 });
  try {
    const executionId = await executeWorkflow({
      hotelId, workflowId: body.workflow_id, triggerType: body.trigger_type || 'manual',
      triggerData: body.trigger_data, variables: body.variables,
      correlationId: body.correlation_id, createdBy: userId,
    });
    return NextResponse.json({ success: true, execution_id: executionId }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
