/**
 * KnowledgeCleanupService — Periodic cleanup and recovery for knowledge documents.
 *
 * Handles:
 *   - Stuck document detection and automatic failure marking
 *   - Orphaned embedding cleanup
 *   - Duplicate embedding prevention verification
 *
 * Can be called from:
 *   - Application startup (instrumentation.ts)
 *   - Health API endpoint
 *   - Trigger.dev cron task
 *   - Manual API trigger
 */

import { db } from '@/lib/db/client';
import { recoverStuckDocuments } from './ingestion';
import { logger } from '@/lib/logger';

// ── Stuck Document Recovery ──────────────────────────────────────────────────

/**
 * Full cleanup pass: recovers stuck documents, removes orphaned embeddings,
 * and reports statistics.
 */
export async function runCleanup(): Promise<{
  stuckDocumentsRecovered: number;
  orphanedEmbeddingsRemoved: number;
}> {
  logger.info('[KnowledgeCleanupService] Starting cleanup pass...');

  // 1. Recover stuck documents (>30 min in non-terminal state)
  const stuckDocumentsRecovered = await recoverStuckDocuments(30);

  // 2. Remove orphaned embeddings (embeddings whose document_id doesn't exist)
  let orphanedEmbeddingsRemoved = 0;
  try {
    const orphanRes = await db.query(
      `DELETE FROM embeddings
       WHERE document_id NOT IN (SELECT id FROM knowledge_documents)
       RETURNING id`
    );
    orphanedEmbeddingsRemoved = orphanRes.rowCount ?? 0;
    if (orphanedEmbeddingsRemoved > 0) {
      logger.info({ count: orphanedEmbeddingsRemoved }, '[KnowledgeCleanupService] Removed orphaned embedding(s)');
    }
  } catch (err) {
    logger.warn({ err }, '[KnowledgeCleanupService] Orphaned embedding cleanup failed');
  }

  logger.info({ stuckDocumentsRecovered, orphanedEmbeddingsRemoved }, '[KnowledgeCleanupService] Cleanup complete');

  return { stuckDocumentsRecovered, orphanedEmbeddingsRemoved };
}

// ── Pipeline Status Summary ──────────────────────────────────────────────────

/**
 * Returns a summary of the knowledge pipeline status for monitoring.
 */
export async function getPipelineStatus(): Promise<{
  pending: number;
  processing: number;
  ready: number;
  failed: number;
  totalDocuments: number;
  totalEmbeddings: number;
}> {
  try {
    const docRes = await db.query(`
      SELECT
        COUNT(*) FILTER (WHERE status = 'pending')::integer AS pending,
        COUNT(*) FILTER (WHERE status IN ('parsing', 'chunking', 'embedding', 'indexing', 'processing'))::integer AS processing,
        COUNT(*) FILTER (WHERE status = 'ready')::integer AS ready,
        COUNT(*) FILTER (WHERE status = 'failed')::integer AS failed,
        COUNT(*)::integer AS total
      FROM knowledge_documents
      WHERE is_active = TRUE
    `);

    const embRes = await db.query(`SELECT COUNT(*)::integer AS total FROM embeddings`);

    const row = docRes.rows[0] || {};
    return {
      pending: row.pending ?? 0,
      processing: row.processing ?? 0,
      ready: row.ready ?? 0,
      failed: row.failed ?? 0,
      totalDocuments: row.total ?? 0,
      totalEmbeddings: embRes.rows[0]?.total ?? 0,
    };
  } catch (err) {
    console.error('[KnowledgeCleanupService] Pipeline status query failed:', err);
    return { pending: 0, processing: 0, ready: 0, failed: 0, totalDocuments: 0, totalEmbeddings: 0 };
  }
}
