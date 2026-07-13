import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getExecutionSteps } from '@/lib/automation';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const executionId = req.nextUrl.searchParams.get('execution_id');
  if (!executionId) return NextResponse.json({ error: 'execution_id is required' }, { status: 400 });
  try {
    const steps = await getExecutionSteps(executionId);
    return NextResponse.json({ success: true, steps });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}
