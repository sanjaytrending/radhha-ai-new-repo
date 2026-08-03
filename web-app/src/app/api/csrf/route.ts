import { NextRequest, NextResponse } from 'next/server';
import { getApiToken } from '@/lib/auth/get-token';
import { generateCsrfToken } from '@/lib/security/csrf';

export async function GET(req: NextRequest) {
  try {
    const token = await getApiToken(req);
    if (!token || !token.sessionToken) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const csrfToken = await generateCsrfToken(token.sessionToken as string);
    return NextResponse.json({ success: true, csrfToken });
  } catch (error) {
    console.error('[CSRF Get Route Error]:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
export const dynamic = 'force-dynamic';
