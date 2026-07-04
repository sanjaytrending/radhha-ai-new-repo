/**
 * POST /api/security/analyze — Trigger a new code scan
 * GET  /api/security/analyze — List scan history
 * 
 * Admin-only. CSRF-protected via middleware proxy.
 */
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { executeAndPersistScan, getScanHistory } from '@/lib/security/analyzer/runner';
import { generateSecurityReview } from '@/lib/security/analyzer/ai-review';
import { logSecurityEvent } from '@/lib/security/audit';
import * as path from 'path';

/**
 * POST /api/security/analyze
 * Runs a new security scan. Admin only.
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role, hotel_id: hotelId, id: userId, email } = session.user as any;

    if (role !== 'Hotel Admin' && role !== 'Super Admin') {
      const ipAddress = req.headers.get('x-forwarded-for') || '127.0.0.1';
      logSecurityEvent(
        hotelId || null,
        userId || null,
        'permission_denial',
        'high',
        ipAddress,
        {
          action: 'RUN_CODE_SCAN',
          reason: 'Insufficient permissions (Role is not Admin/Super Admin)',
          attempted_role: role,
        }
      );
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Parse scan configuration
    let body: { mode?: string; targetPath?: string } = {};
    try {
      body = await req.json();
    } catch {
      // Default to full scan
    }

    const mode = (['full', 'incremental', 'git-diff', 'folder'] as const).includes(body.mode as any)
      ? (body.mode as 'full' | 'incremental' | 'git-diff' | 'folder')
      : 'full';

    // Resolve the src directory
    const srcRoot = path.resolve(process.cwd(), 'src');

    const result = await executeAndPersistScan({
      mode,
      targetPath: body.targetPath || srcRoot,
      triggeredBy: email || 'admin',
    });

    return NextResponse.json({
      success: true,
      scan_id: result.scanId,
      duration_ms: result.durationMs,
      total_files: result.totalFiles,
      summary: result.summary,
    });
  } catch (err) {
    console.error('[Security Analyze API] Error:', err);
    return NextResponse.json(
      { error: 'Scan failed', details: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

/**
 * GET /api/security/analyze
 * Returns scan history.
 */
export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role } = session.user as any;
    if (role !== 'Hotel Admin' && role !== 'Super Admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const limitVal = parseInt(searchParams.get('limit') || '20', 10);
    const limit = isNaN(limitVal) ? 20 : Math.min(50, Math.max(1, limitVal));

    // Check for AI review request
    const findingId = searchParams.get('ai_review');
    if (findingId) {
      // Fetch the finding
      const { db } = await import('@/lib/db/client');
      const findingResult = await db.query(
        `SELECT * FROM code_scan_findings WHERE id = $1`,
        [findingId]
      );
      if (findingResult.rows.length === 0) {
        return NextResponse.json({ error: 'Finding not found' }, { status: 404 });
      }

      const finding = findingResult.rows[0];
      const review = await generateSecurityReview({
        ruleId: finding.rule_id,
        category: finding.category,
        severity: finding.severity,
        confidence: finding.confidence,
        message: finding.message,
        snippet: finding.snippet || '',
        file: finding.file_path,
        line: finding.line_number,
        cwe: finding.cwe || '',
        owasp: finding.owasp || '',
        recommendation: finding.recommendation || '',
      });

      return NextResponse.json({ success: true, review });
    }

    const scans = await getScanHistory(limit);
    return NextResponse.json({ success: true, scans });
  } catch (err) {
    console.error('[Security Analyze API] Error:', err);
    return NextResponse.json(
      { error: 'Failed to fetch scan history' },
      { status: 500 }
    );
  }
}
