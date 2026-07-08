/**
 * KnowledgeUploadService — Single entry point for all document uploads.
 *
 * Every path that accepts knowledge documents (POST /api/knowledge,
 * POST /api/knowledge/upload, onboarding, future bulk import) must call
 * this service. It handles:
 *   - Security validation (ClamAV + structural)
 *   - Checksum computation
 *   - Version archival (same-title re-upload)
 *   - Document record creation (status='pending')
 *   - Supabase file storage
 *   - Trigger.dev background task dispatch
 *
 * Zero synchronous embedding. Zero synchronous parsing.
 */

import { createHash } from 'node:crypto';
import { validateUploadSecurity } from '@/lib/rag/sanitizer';
import { resolveEmbeddingConfig } from '@/lib/rag/config';
import { scanFileBuffer } from '@/lib/whatsapp/security';
import { db } from '@/lib/db/client';
import { uploadMediaToSupabase } from '@/lib/supabase/client';

// ── Types ────────────────────────────────────────────────────────────────────

export interface UploadDocumentParams {
  hotelId: string;
  userId: string | null;
  title: string;
  docType: string;
  buffer: Buffer;
  mimeType: string;
  fileName: string;
}

export interface UploadDocumentResult {
  documentId: string;
  version: number;
  status: 'pending';
  fileUrl: string;
  checksum: string;
}

// ── Service ──────────────────────────────────────────────────────────────────

/**
 * Validates, stores, and dispatches a document for background ingestion.
 * Returns immediately with document_id and status='pending'.
 */
export async function uploadDocument(params: UploadDocumentParams): Promise<UploadDocumentResult> {
  const { hotelId, userId, title, docType, buffer, mimeType, fileName } = params;

  // 1. Verify embedding config is available before doing any work
  await resolveEmbeddingConfig(hotelId);

  // 2. Security: ClamAV scan + structural validation
  await scanFileBuffer(buffer, mimeType, fileName);
  validateUploadSecurity(buffer, mimeType, fileName);

  // 3. Compute checksum
  const checksum = createHash('sha256').update(buffer).digest('hex');

  // 3b. Duplicate detection — reject re-upload of identical content
  const dupCheck = await db.tenantQuery(
    hotelId,
    `SELECT id, version, status FROM knowledge_documents
     WHERE hotel_id = $1 AND title = $2 AND checksum = $3 AND is_active = TRUE
     ORDER BY version DESC LIMIT 1`,
    [hotelId, title, checksum]
  );
  if (dupCheck.rowCount && dupCheck.rowCount > 0) {
    const existing = dupCheck.rows[0];
    if (existing.status === 'ready') {
      console.log(`[KnowledgeUploadService] Duplicate detected — identical checksum already processed: ${existing.id}`);
      return {
        documentId: existing.id,
        version: existing.version,
        status: 'pending' as const, // Technically already 'ready', but API contract returns 'pending'
        fileUrl: '',
        checksum,
      };
    }
    // If status is 'failed', allow re-upload (fall through)
    // If status is 'pending'/'processing', also allow re-upload (previous attempt may be stale)
  }

  // 4. Version management + record creation + file storage (transactional)
  const pgClient = await db.getClient();
  let documentId: string;
  let newVersion = 1;
  let fileUrl = '';

  try {
    await pgClient.query('BEGIN');
    await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);

    // Check for existing document with same title
    const checkDocRes = await pgClient.query(
      `SELECT id, version, content, file_url, checksum, file_size_bytes, chunk_count,
              embedding_provider, embedding_model, embedding_dimension
       FROM knowledge_documents
       WHERE hotel_id = $1 AND title = $2
       ORDER BY version DESC
       LIMIT 1`,
      [hotelId, title]
    );

    if (checkDocRes.rowCount && checkDocRes.rowCount > 0) {
      const prev = checkDocRes.rows[0];
      newVersion = prev.version + 1;

      // Archive previous version into knowledge_document_versions
      await pgClient.query(
        `INSERT INTO knowledge_document_versions
           (document_id, hotel_id, version, title, content, file_url, checksum,
            file_size_bytes, chunk_count, embedding_provider, embedding_model,
            embedding_dimension, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (document_id, version) DO NOTHING`,
        [
          prev.id, hotelId, prev.version, title, prev.content, prev.file_url,
          prev.checksum, prev.file_size_bytes, prev.chunk_count,
          prev.embedding_provider, prev.embedding_model, prev.embedding_dimension,
          userId,
        ]
      );

      // Mark previous versions inactive (keep embeddings for rollback)
      await pgClient.query(
        `UPDATE knowledge_documents SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP
         WHERE hotel_id = $1 AND title = $2`,
        [hotelId, title]
      );
    }

    // Upload file to Supabase storage
    try {
      const fileSavePath = `hotels/${hotelId}/documents/${newVersion}_${fileName}`;
      const { publicUrl } = await uploadMediaToSupabase('documents', fileSavePath, buffer, mimeType);
      fileUrl = publicUrl;
    } catch (supaErr) {
      console.warn('[KnowledgeUploadService] Supabase upload warning:', supaErr);
      fileUrl = `/uploads/${hotelId}/${fileName}`;
    }

    // Insert new document record with status='pending'
    const insertRes = await pgClient.query(
      `INSERT INTO knowledge_documents
         (hotel_id, title, content, type, file_url, version, is_active,
          uploaded_by, status, checksum, file_size_bytes)
       VALUES ($1, $2, '', $3, $4, $5, TRUE, $6, 'pending', $7, $8)
       RETURNING id`,
      [hotelId, title, docType, fileUrl, newVersion, userId || null, checksum, buffer.length]
    );
    documentId = insertRes.rows[0].id;

    await pgClient.query('COMMIT');
  } catch (err) {
    await pgClient.query('ROLLBACK');
    console.error('[KnowledgeUploadService] Transaction failed:', err);
    throw err;
  } finally {
    pgClient.release();
  }

  // 5. Dispatch ingestion — Trigger.dev if configured, otherwise direct execution
  const triggerKey = process.env.TRIGGER_SECRET_KEY;
  const triggerEnabled = triggerKey && triggerKey.length > 10 && !triggerKey.includes('placeholder');

  const ingestionPayload = {
    documentId,
    hotelId,
    userId: userId || null,
    title,
    docType,
    bufferBase64: buffer.toString('base64'),
    mimeType,
    fileName,
  };

  if (triggerEnabled) {
    // Production path: dispatch to Trigger.dev background worker
    const { tasks } = await import('@trigger.dev/sdk/v3');
    await tasks.trigger('ingest-document', ingestionPayload);
    console.log(`[KnowledgeUploadService] Dispatched to Trigger.dev: ${documentId}`);
  } else {
    // Localhost fallback: run ingestion directly in-process (non-blocking)
    console.log(`[KnowledgeUploadService] Trigger.dev not configured — running direct ingestion for: ${documentId}`);
    const { ingestDocument } = await import('@/lib/rag/services/ingestion');
    // Fire-and-forget so the upload API returns immediately with 'pending'
    ingestDocument(ingestionPayload).catch((err) => {
      console.error(`[KnowledgeUploadService] Direct ingestion failed for ${documentId}:`, err.message);
    });
  }

  return {
    documentId,
    version: newVersion,
    status: 'pending',
    fileUrl,
    checksum,
  };
}
