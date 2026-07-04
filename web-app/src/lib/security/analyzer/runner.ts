/**
 * Security Analyzer — Database-Integrated Scan Runner
 * 
 * Creates scan records, delegates to the engine, and persists findings to PostgreSQL.
 */

import { db } from '../../db/client';
import { runScan, SCANNER_VERSION, RULES_VERSION } from './engine';
import type { ScanConfig, ScanResult, ScanProgress } from './types';
import { getChildLogger } from '../../logger';

const logger = getChildLogger('security-analyzer');

export interface PersistentScanResult extends ScanResult {
  scanId: string;
}

/**
 * Execute a full scan and persist results to the database.
 * 
 * @param config Scan configuration
 * @param onProgress Optional progress callback for UI streaming
 * @returns Scan result with database-assigned scan ID
 */
export async function executeAndPersistScan(
  config: ScanConfig,
  onProgress?: (progress: ScanProgress) => void
): Promise<PersistentScanResult> {
  // 1. Create scan record with status 'running'
  const createResult = await db.query(
    `INSERT INTO code_scans (status, scanner_version, rules_version, triggered_by, started_at)
     VALUES ('running', $1, $2, $3, NOW())
     RETURNING id`,
    [SCANNER_VERSION, RULES_VERSION, config.triggeredBy || 'system']
  );
  const scanId = createResult.rows[0].id;

  logger.info({ scanId, mode: config.mode }, '[Security Analyzer] Scan started');

  try {
    // 2. Run the scan engine
    const result = await runScan(config, onProgress);

    // 3. Update scan record with results
    await db.query(
      `UPDATE code_scans SET
        status = 'completed',
        completed_at = NOW(),
        branch = $2,
        git_commit = $3,
        total_files = $4,
        total_findings = $5,
        critical_count = $6,
        high_count = $7,
        medium_count = $8,
        low_count = $9,
        duration_ms = $10
      WHERE id = $1`,
      [
        scanId,
        result.branch || null,
        result.gitCommit || null,
        result.totalFiles,
        result.summary.total,
        result.summary.critical,
        result.summary.high,
        result.summary.medium,
        result.summary.low,
        result.durationMs,
      ]
    );

    // 4. Bulk insert findings (batched in groups of 50 for performance)
    if (result.findings.length > 0) {
      const BATCH_SIZE = 50;
      for (let i = 0; i < result.findings.length; i += BATCH_SIZE) {
        const batch = result.findings.slice(i, i + BATCH_SIZE);
        const values: any[] = [];
        const placeholders: string[] = [];

        batch.forEach((finding, idx) => {
          const offset = idx * 13;
          placeholders.push(`($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, $${offset + 8}, $${offset + 9}, $${offset + 10}, $${offset + 11}, $${offset + 12}, $${offset + 13})`);
          values.push(
            scanId,
            finding.file,
            finding.line,
            finding.ruleId,
            finding.category,
            finding.severity,
            finding.confidence,
            finding.message,
            finding.snippet || null,
            finding.recommendation || null,
            finding.cwe || null,
            finding.owasp || null,
            'open'
          );
        });

        await db.query(
          `INSERT INTO code_scan_findings
            (scan_id, file_path, line_number, rule_id, category, severity, confidence, message, snippet, recommendation, cwe, owasp, status)
           VALUES ${placeholders.join(', ')}`,
          values
        );
      }
    }

    logger.info({
      scanId,
      duration: result.durationMs,
      total: result.summary.total,
      critical: result.summary.critical,
      high: result.summary.high,
    }, '[Security Analyzer] Scan completed');

    return { ...result, scanId };
  } catch (err) {
    // Mark scan as failed
    await db.query(
      `UPDATE code_scans SET status = 'failed', completed_at = NOW() WHERE id = $1`,
      [scanId]
    );
    logger.error({ scanId, error: err instanceof Error ? err.message : String(err) }, '[Security Analyzer] Scan failed');
    throw err;
  }
}

/**
 * Fetch scan history (most recent first).
 */
export async function getScanHistory(limit: number = 20) {
  const result = await db.query(
    `SELECT id, started_at, completed_at, status, scanner_version, rules_version,
            triggered_by, branch, git_commit, total_files, total_findings,
            critical_count, high_count, medium_count, low_count, duration_ms
     FROM code_scans
     ORDER BY started_at DESC
     LIMIT $1`,
    [limit]
  );
  return result.rows;
}

/**
 * Fetch full scan detail with findings.
 */
export async function getScanDetail(
  scanId: string,
  filters?: { severity?: string; ruleId?: string; status?: string }
) {
  // Get scan metadata
  const scanResult = await db.query(
    `SELECT * FROM code_scans WHERE id = $1`,
    [scanId]
  );
  if (scanResult.rows.length === 0) return null;

  // Build findings query with optional filters
  const conditions = ['scan_id = $1'];
  const params: any[] = [scanId];
  let paramIdx = 2;

  if (filters?.severity) {
    conditions.push(`severity = $${paramIdx++}`);
    params.push(filters.severity);
  }
  if (filters?.ruleId) {
    conditions.push(`rule_id = $${paramIdx++}`);
    params.push(filters.ruleId);
  }
  if (filters?.status) {
    conditions.push(`status = $${paramIdx++}`);
    params.push(filters.status);
  }

  const findingsResult = await db.query(
    `SELECT * FROM code_scan_findings
     WHERE ${conditions.join(' AND ')}
     ORDER BY
       CASE severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 END,
       file_path, line_number`,
    params
  );

  return {
    scan: scanResult.rows[0],
    findings: findingsResult.rows,
  };
}

/**
 * Update finding status (dismiss, false positive).
 */
export async function updateFindingStatus(findingId: string, status: 'open' | 'dismissed' | 'false_positive') {
  await db.query(
    `UPDATE code_scan_findings SET status = $2 WHERE id = $1`,
    [findingId, status]
  );
}
