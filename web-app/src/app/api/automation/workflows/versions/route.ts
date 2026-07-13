import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getWorkflowVersion } from '@/lib/automation';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const workflowId = req.nextUrl.searchParams.get('workflow_id');
  const version = req.nextUrl.searchParams.get('version') ? Number(req.nextUrl.searchParams.get('version')) : undefined;
  if (!workflowId) return NextResponse.json({ error: 'workflow_id is required' }, { status: 400 });
  try {
    const wv = await getWorkflowVersion(workflowId, version);
    return NextResponse.json({ success: true, version: wv });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}
