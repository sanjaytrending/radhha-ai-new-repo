import { NextResponse } from 'next/server';
import { WhiteLabelOrchestrator } from '@/lib/whitelabel';

export async function GET() {
  try {
    const health = await WhiteLabelOrchestrator.healthCheck();
    const statusCode = health.status === 'healthy' ? 200 : 503;
    return NextResponse.json({ success: true, data: health }, { status: statusCode });
  } catch (error) {
    console.error('[Platform Health Error]:', error);
    return NextResponse.json(
      { success: false, error: 'Health check failed', data: { status: 'down', timestamp: new Date().toISOString(), issues: ['Health check error'] } },
      { status: 503 }
    );
  }
}
