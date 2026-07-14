import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { DomainService } from '@/lib/whitelabel';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const result = await DomainService.provisionSSL(params.id);
    return NextResponse.json({ success: true, data: result });
  } catch (error: any) {
    console.error('[Domain SSL Error]:', error);
    const message = error.message || 'Internal Server Error';
    const status = message.includes('not found') ? 404 : message.includes('verified') ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
