/**
 * KnowledgeIngestionService — Processes documents through the full RAG pipeline.
 *
 * Called by BOTH paths:
 *   - Trigger.dev multi-stage pipeline tasks (production)
 *   - Direct executor fallback (localhost when Trigger.dev is unavailable)
 *
 * Handles:
 *   - Parsing (any format → ParsedDocument)
 *   - PII/secret scrubbing
 *   - Semantic chunking with metadata
 *   - Parallel embedding generation with per-chunk retry
 *   - Idempotent vector index insertion (checksum dedup)
 *   - Old version embedding cleanup
 *   - Status tracking + processing metadata
 *   - Stuck document cleanup & recovery
 */

import { createHash } from 'node:crypto';
import { parseDocument, type ParsedDocument } from '@/lib/rag/parser';
import { chunkDocument, type Chunk } from '@/lib/rag/chunker';
import { scrubPIIAndSecrets } from '@/lib/rag/sanitizer';
import { generateEmbedding, type AIEmbeddingResponse } from '@/lib/rag/embed';
import { resolveEmbeddingConfig, type ResolvedEmbeddingConfig } from '@/lib/rag/config';
import { db } from '@/lib/db/client';

// ── Types ────────────────────────────────────────────────────────────────────

export interface IngestionPayload {
  documentId: string;
  hotelId: string;
  userId: string | null;
  title: string;
  docType: string;
  bufferBase64: string;
  mimeType: string;
  fileName: string;
}

export interface IngestionResult {
  documentId: string;
  chunkCount: number;
  embeddingCount: number;
  processingTimeMs: number;
  provider: string;
  model: string;
  dimension: number;
  totalTokens: number;
  totalCost: number;
}

export interface EmbeddedChunk {
  chunk: Chunk;
  embedding: number[];
  tokens: number;
  cost: number;
  checksum: string;
}

// ── Retry Helper ─────────────────────────────────────────────────────────────

const DEFAULT_MAX_RETRIES = parseInt(process.env.EMBEDDING_MAX_RETRIES || '3', 10);
const DEFAULT_RETRY_BASE_MS = 1000;

/**
 * Retries an async operation with exponential backoff + jitter.
 */
async function withRetry<T>(
  operation: () => Promise<T>,
  label: string,
  maxRetries: number = DEFAULT_MAX_RETRIES,
  baseDelayMs: number = DEFAULT_RETRY_BASE_MS
): Promise<T> {
  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (err: any) {
      lastError = err;
      if (attempt === maxRetries) break;
      const delay = baseDelayMs * Math.pow(2, attempt - 1) + Math.random() * 200;
      console.warn(`[Ingestion Retry] ${label} attempt ${attempt}/${maxRetries} failed: ${err.message}. Retrying in ${Math.round(delay)}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  throw lastError!;
}

// ── Status Management ────────────────────────────────────────────────────────

export async function updateDocumentStatus(
  documentId: string,
  hotelId: string,
  status: string,
  extra?: Record<string, any>
): Promise<void> {
  const sets = ['status = $3', 'updated_at = CURRENT_TIMESTAMP'];
  const params: any[] = [documentId, hotelId, status];
  let idx = 4;

  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      sets.push(`${key} = $${idx}`);
      params.push(value);
      idx++;
    }
  }

  await db.tenantQuery(
    hotelId,
    `UPDATE knowledge_documents SET ${sets.join(', ')} WHERE id = $1 AND hotel_id = $2`,
    params
  );
}

// ── Parse & Validate ─────────────────────────────────────────────────────────

export async function parseAndSanitize(
  buffer: Buffer,
  mimeType: string,
  fileName: string
): Promise<ParsedDocument> {
  const parsed = await parseDocument(buffer, mimeType, fileName);

  // Scrub PII/secrets from the full text
  parsed.text = scrubPIIAndSecrets(parsed.text);

  // Scrub PII/secrets from individual pages if present
  if (parsed.pages) {
    for (const page of parsed.pages) {
      page.text = scrubPIIAndSecrets(page.text);
    }
  }

  return parsed;
}

// ── Chunk ────────────────────────────────────────────────────────────────────

export function chunkWithMetadata(
  parsed: ParsedDocument,
  opts?: { targetTokens?: number; overlapRatio?: number }
): Chunk[] {
  const chunks = chunkDocument(parsed, opts);

  if (chunks.length === 0) {
    throw new Error('No readable text content extracted from document');
  }

  return chunks;
}

// ── Embed ────────────────────────────────────────────────────────────────────

const DEFAULT_CONCURRENCY = parseInt(process.env.EMBEDDING_CONCURRENCY || '3', 10);

/**
 * Generates embeddings for all chunks with configurable parallelism.
 * Each individual chunk is retried with exponential backoff on failure.
 */
export async function embedChunks(
  chunks: Chunk[],
  config: ResolvedEmbeddingConfig,
  concurrency: number = DEFAULT_CONCURRENCY
): Promise<EmbeddedChunk[]> {
  if (chunks.length === 0) return [];

  const results: EmbeddedChunk[] = new Array(chunks.length);
  let activeCount = 0;
  let nextIndex = 0;
  let completedCount = 0;
  let rejected = false;

  return new Promise((resolve, reject) => {
    function startNext() {
      if (rejected) return;

      while (activeCount < concurrency && nextIndex < chunks.length) {
        const currentIndex = nextIndex++;
        const chunk = chunks[currentIndex];
        activeCount++;

        // Each chunk gets its own retry envelope
        withRetry(
          () => generateEmbedding(config.provider, config.model, config.apiKey, chunk.content, config.dim),
          `chunk ${currentIndex}/${chunks.length}`
        )
          .then((embedRes: AIEmbeddingResponse) => {
            const chunkChecksum = createHash('sha256').update(chunk.content).digest('hex').slice(0, 16);
            results[currentIndex] = {
              chunk,
              embedding: embedRes.embedding,
              tokens: embedRes.tokens,
              cost: embedRes.cost,
              checksum: chunkChecksum,
            };
            activeCount--;
            completedCount++;
            if (completedCount === chunks.length) {
              resolve(results);
            } else {
              startNext();
            }
          })
          .catch((err) => {
            if (!rejected) {
              rejected = true;
              reject(new Error(`Embedding failed on chunk ${currentIndex} after ${DEFAULT_MAX_RETRIES} retries: ${err.message}`));
            }
          });
      }
    }

    startNext();
  });
}

// ── Index ────────────────────────────────────────────────────────────────────

/**
 * Batch-inserts embedded chunks into the embeddings table with full metadata.
 * Idempotent: uses ON CONFLICT (document_id, chunk_index) to skip duplicates.
 */
export async function indexChunks(
  hotelId: string,
  documentId: string,
  title: string,
  docType: string,
  userId: string | null,
  embeddedChunks: EmbeddedChunk[],
  config: ResolvedEmbeddingConfig
): Promise<{ insertedCount: number; skippedCount: number }> {
  const pgClient = await db.getClient();
  let insertedCount = 0;
  let skippedCount = 0;

  try {
    await pgClient.query('BEGIN');
    await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);

    for (let i = 0; i < embeddedChunks.length; i++) {
      const ec = embeddedChunks[i];
      const tokenCount = Math.ceil(ec.chunk.content.length / 4);

      // Idempotent insert — skip if this document+chunk_index already exists
      const res = await pgClient.query(
        `INSERT INTO embeddings (
           hotel_id, document_id, document_name, chunk_index, content, embedding,
           source_type, uploaded_by, version,
           page_number, heading, section, paragraph_index,
           token_count, embedding_version, checksum
         ) VALUES ($1, $2, $3, $4, $5, $6::vector, $7, $8, 1,
                   $9, $10, $11, $12, $13, $14, $15)
         ON CONFLICT (document_id, chunk_index) DO NOTHING`,
        [
          hotelId,
          documentId,
          title,
          ec.chunk.chunkIndex,
          ec.chunk.content,
          JSON.stringify(ec.embedding),
          docType,
          userId || null,
          ec.chunk.pageNumber,
          ec.chunk.heading,
          ec.chunk.section,
          ec.chunk.paragraphIndex,
          tokenCount,
          1, // embedding_version
          ec.checksum,
        ]
      );

      if (res.rowCount && res.rowCount > 0) {
        insertedCount++;
      } else {
        skippedCount++;
      }
    }

    await pgClient.query('COMMIT');
  } catch (err) {
    await pgClient.query('ROLLBACK');
    throw err;
  } finally {
    pgClient.release();
  }

  if (skippedCount > 0) {
    console.log(`[KnowledgeIngestionService] Idempotency: ${skippedCount} duplicate embeddings skipped for document ${documentId}`);
  }

  return { insertedCount, skippedCount };
}

// ── Cleanup ──────────────────────────────────────────────────────────────────

/**
 * Removes embeddings from previous versions of the same document title.
 * Keeps the knowledge_document_versions records for rollback.
 */
export async function cleanupOldVersionEmbeddings(
  hotelId: string,
  title: string,
  currentDocumentId: string
): Promise<number> {
  const res = await db.tenantQuery(
    hotelId,
    `DELETE FROM embeddings
     WHERE hotel_id = $1
       AND document_id IN (
         SELECT id FROM knowledge_documents
         WHERE hotel_id = $1 AND title = $2 AND id != $3
       )`,
    [hotelId, title, currentDocumentId]
  );
  return res.rowCount ?? 0;
}

/**
 * Recovers stuck documents: marks documents stuck in non-terminal states
 * for longer than the specified timeout as 'failed'.
 * Called on application startup and periodically via health checks.
 */
export async function recoverStuckDocuments(
  staleMinutes: number = 30
): Promise<number> {
  try {
    const res = await db.query(
      `UPDATE knowledge_documents
       SET status = 'failed',
           error_message = 'Automatically failed: stuck in processing state for over ' || $1 || ' minutes (likely due to worker crash or application restart)',
           processing_completed_at = CURRENT_TIMESTAMP,
           updated_at = CURRENT_TIMESTAMP
       WHERE status IN ('pending', 'parsing', 'chunking', 'embedding', 'indexing', 'processing')
         AND updated_at < CURRENT_TIMESTAMP - ($1 || ' minutes')::interval
       RETURNING id, hotel_id, title, status`,
      [staleMinutes]
    );

    const count = res.rowCount ?? 0;
    if (count > 0) {
      console.log(`[KnowledgeIngestionService] Recovered ${count} stuck document(s):`);
      for (const row of res.rows) {
        console.log(`  - ${row.id} (hotel: ${row.hotel_id}, title: "${row.title}", was: ${row.status})`);
      }
    }
    return count;
  } catch (err) {
    console.error('[KnowledgeIngestionService] Stuck document recovery failed:', err);
    return 0;
  }
}

// ── Full Ingestion Orchestration ─────────────────────────────────────────────

/**
 * Complete ingestion pipeline — called by both Trigger.dev tasks AND direct executor.
 * Handles status transitions, error capture, and processing metadata.
 *
 * Status flow: pending → parsing → chunking → embedding → indexing → ready
 *         or: pending → parsing/chunking/embedding/indexing → failed (with reason)
 */
export async function ingestDocument(payload: IngestionPayload): Promise<IngestionResult> {
  const startTime = Date.now();

  console.log(`[KnowledgeIngestionService] Starting ingestion for document ${payload.documentId} ("${payload.title}")`);

  try {
    // ── Stage 1: Parsing ──
    await updateDocumentStatus(payload.documentId, payload.hotelId, 'parsing', {
      processing_started_at: new Date().toISOString(),
    });

    const buffer = Buffer.from(payload.bufferBase64, 'base64');
    const parsed = await parseAndSanitize(buffer, payload.mimeType, payload.fileName);
    console.log(`[KnowledgeIngestionService] Parsed ${parsed.text.length} chars, ${parsed.pages?.length ?? 0} pages`);

    // ── Stage 2: Chunking ──
    await updateDocumentStatus(payload.documentId, payload.hotelId, 'chunking');
    const chunks = chunkWithMetadata(parsed);
    console.log(`[KnowledgeIngestionService] Created ${chunks.length} chunks`);

    // ── Stage 3: Embedding ──
    const config = await resolveEmbeddingConfig(payload.hotelId);
    await updateDocumentStatus(payload.documentId, payload.hotelId, 'embedding');
    const embeddedChunks = await embedChunks(chunks, config);
    console.log(`[KnowledgeIngestionService] Generated ${embeddedChunks.length} embeddings via ${config.provider}/${config.model}`);

    // ── Stage 4: Indexing ──
    await updateDocumentStatus(payload.documentId, payload.hotelId, 'indexing');
    const { insertedCount, skippedCount } = await indexChunks(
      payload.hotelId,
      payload.documentId,
      payload.title,
      payload.docType,
      payload.userId,
      embeddedChunks,
      config
    );
    console.log(`[KnowledgeIngestionService] Indexed ${insertedCount} embeddings (${skippedCount} skipped as duplicates)`);

    // ── Cleanup old versions ──
    const deletedCount = await cleanupOldVersionEmbeddings(
      payload.hotelId,
      payload.title,
      payload.documentId
    );
    if (deletedCount > 0) {
      console.log(`[KnowledgeIngestionService] Cleaned up ${deletedCount} old version embeddings for "${payload.title}"`);
    }

    // ── Compute totals ──
    const totalTokens = embeddedChunks.reduce((sum, ec) => sum + ec.tokens, 0);
    const totalCost = embeddedChunks.reduce((sum, ec) => sum + ec.cost, 0);
    const processingTimeMs = Date.now() - startTime;

    // ── Stage 5: Ready ──
    await updateDocumentStatus(payload.documentId, payload.hotelId, 'ready', {
      content: parsed.text,
      chunk_count: chunks.length,
      embedding_count: insertedCount,
      processing_completed_at: new Date().toISOString(),
      processing_time_ms: processingTimeMs,
      embedding_provider: config.provider,
      embedding_model: config.model,
      embedding_dimension: config.dim,
      error_message: null,
      metadata: JSON.stringify({
        tokens_used: totalTokens,
        cost: totalCost,
        old_embeddings_cleaned: deletedCount,
        duplicates_skipped: skippedCount,
      }),
    });

    // ── Audit log ──
    try {
      const pgClient = await db.getClient();
      try {
        await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [payload.hotelId]);
        await pgClient.query(
          `INSERT INTO audit_logs (hotel_id, user_id, action, entity_type, entity_id, metadata)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            payload.hotelId,
            payload.userId || null,
            'RAG_INGESTION_COMPLETE',
            'knowledge_documents',
            payload.documentId,
            JSON.stringify({
              document_name: payload.title,
              chunks: chunks.length,
              embeddings: insertedCount,
              provider: config.provider,
              model: config.model,
              dimension: config.dim,
              tokens_used: totalTokens,
              cost: totalCost,
              processing_time_ms: processingTimeMs,
            }),
          ]
        );
      } finally {
        pgClient.release();
      }
    } catch (auditErr) {
      // Audit log failure should not fail the pipeline
      console.warn(`[KnowledgeIngestionService] Audit log write failed (non-critical):`, auditErr);
    }

    console.log(`[KnowledgeIngestionService] ✅ Document ${payload.documentId} ready in ${processingTimeMs}ms (${chunks.length} chunks, ${insertedCount} embeddings)`);

    return {
      documentId: payload.documentId,
      chunkCount: chunks.length,
      embeddingCount: insertedCount,
      processingTimeMs,
      provider: config.provider,
      model: config.model,
      dimension: config.dim,
      totalTokens,
      totalCost,
    };
  } catch (err: any) {
    const processingTimeMs = Date.now() - startTime;
    console.error(`[KnowledgeIngestionService] ❌ Document ${payload.documentId} failed after ${processingTimeMs}ms:`, err.message);

    // Mark document as failed with exact reason
    try {
      await updateDocumentStatus(payload.documentId, payload.hotelId, 'failed', {
        error_message: err.message || 'Unknown ingestion error',
        processing_completed_at: new Date().toISOString(),
        processing_time_ms: processingTimeMs,
        last_retry_at: new Date().toISOString(),
      });
    } catch (statusErr) {
      console.error(`[KnowledgeIngestionService] Failed to update status to 'failed':`, statusErr);
    }

    throw err;
  }
}
