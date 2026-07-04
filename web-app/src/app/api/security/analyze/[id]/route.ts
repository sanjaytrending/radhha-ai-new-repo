/**
 * GET /api/security/analyze/[id] — Get scan detail with findings
 * 
 * Admin-only. Returns full scan metadata and filtered findings.
 */
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getScanDetail, updateFindingStatus } from '@/lib/security/analyzer/runner';

/**
 * GET /api/security/analyze/{scan_id}
 * Returns scan metadata + findings with optional filters.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role } = session.user as any;
    if (role !== 'Hotel Admin' && role !== 'Super Admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { id: scanId } = await params;

    // Validate UUID format
    if (!/^[0-9a-fA-F-]{36}$/.test(scanId)) {
      return NextResponse.json({ error: 'Invalid scan ID format' }, { status: 400 });
    }

    // Parse optional filters
    const { searchParams } = new URL(req.url);
    const filters = {
      severity: searchParams.get('severity') || undefined,
      ruleId: searchParams.get('rule_id') || undefined,
      status: searchParams.get('status') || undefined,
    };

    const detail = await getScanDetail(scanId, filters);

    if (!detail) {
      return NextResponse.json({ error: 'Scan not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      scan: detail.scan,
      findings: detail.findings,
      total_findings: detail.findings.length,
    });
  } catch (err) {
    console.error('[Security Analyze Detail API] Error:', err);
    return NextResponse.json(
      { error: 'Failed to fetch scan detail' },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/security/analyze/{scan_id}
 * Update finding status (dismiss, false_positive).
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role } = session.user as any;
    if (role !== 'Hotel Admin' && role !== 'Super Admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const { finding_id, status } = body;

    if (!finding_id || !['open', 'dismissed', 'false_positive'].includes(status)) {
      return NextResponse.json(
        { error: 'Invalid request. Provide finding_id and status (open|dismissed|false_positive).' },
        { status: 400 }
      );
    }

    await updateFindingStatus(finding_id, status);

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[Security Analyze Update API] Error:', err);
    return NextResponse.json(
      { error: 'Failed to update finding' },
      { status: 500 }
    );
  }
}
