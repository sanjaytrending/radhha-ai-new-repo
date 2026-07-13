import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { createWorkflow, getWorkflows, getWorkflowById, updateWorkflowStatus, deleteWorkflow } from '@/lib/automation';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id } = session.user as any;
  const hotelId = role === 'Super Admin' ? req.nextUrl.searchParams.get('hotel_id') || hotel_id : hotel_id;
  const status = req.nextUrl.searchParams.get('status') || undefined;
  const category = req.nextUrl.searchParams.get('category') || undefined;
  try {
    const workflows = await getWorkflows(hotelId, { status, category });
    return NextResponse.json({ success: true, workflows });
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
  try {
    const workflow = await createWorkflow({
      hotelId, name: body.name, description: body.description,
      category: body.category, steps: body.steps, edges: body.edges,
      variables: body.variables, config: body.config, createdBy: userId,
    });
    return NextResponse.json({ success: true, workflow }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
