import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const report = await req.json();

    const cspReport = report['csp-report'] || report;
    const blockedUri = cspReport['blocked-uri'] || 'unknown';
    const violatedDirective = cspReport['violated-directive'] || 'unknown';
    const sourceFile = cspReport['source-file'] || 'unknown';
    const documentUri = cspReport['document-uri'] || 'unknown';
    const effectiveDirective = cspReport['effective-directive'] || 'unknown';
    const originalPolicy = cspReport['original-policy'] || '';

    const severity = effectiveDirective === 'script-src' ? 'high' :
      effectiveDirective === 'frame-src' || effectiveDirective === 'frame-ancestors' ? 'critical' : 'medium';

    console.warn(`[CSP Violation] Directive: ${violatedDirective}, Blocked: ${blockedUri}, Source: ${sourceFile}, Doc: ${documentUri}`);

    if (severity === 'critical' || severity === 'high') {
      const hotelId = extractHotelId(documentUri);
      try {
        const { db } = await import('@/lib/db/client');
        await db.query(
          `INSERT INTO security_events (hotel_id, event_type, severity, ip_address, details)
           VALUES ($1, 'csp_violation', $2, $3, $4)`,
          [
            hotelId,
            severity,
            req.headers.get('x-forwarded-for') || '0.0.0.0',
            JSON.stringify({
              blockedUri,
              violatedDirective,
              sourceFile,
              documentUri,
              effectiveDirective,
            }),
          ]
        );
      } catch {
        // Non-critical: CSP reporting failure should not block
      }
    }

    return NextResponse.json({ received: true });
  } catch {
    return NextResponse.json({ received: true });
  }
}

function extractHotelId(documentUri: string): string | null {
  try {
    const url = new URL(documentUri);
    const pathParts = url.pathname.split('/');
    const dashboardIdx = pathParts.indexOf('dashboard');
    if (dashboardIdx >= 0 && pathParts[dashboardIdx + 1]) {
      return pathParts[dashboardIdx + 1];
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}
