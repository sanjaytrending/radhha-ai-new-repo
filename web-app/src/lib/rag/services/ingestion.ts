/**
 * KnowledgeIngestionService — Processes documents through the full RAG pipeline.
 *
 * Called exclusively by the Trigger.dev multi-stage pipeline tasks.
 * Handles:
 *   - Parsing (any format → ParsedDocument)
 *   - PII/secret scrubbing
 *   - Semantic chunking with metadata
 *   - Parallel embedding generation
 *   - Vector index insertion
 *   - Old version embedding cleanup
 *   - Status tracking + processing metadata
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
 * Uses a simple semaphore pattern to cap concurrency.
 */
export async function embedChunks(
  chunks: Chunk[],
  config: ResolvedEmbeddingConfig,
  concurrency: number = DEFAULT_CONCURRENCY
): Promise<EmbeddedChunk[]> {
  const results: EmbeddedChunk[] = [];
  let activeCount = 0;
  let nextIndex = 0;

  return new Promise((resolve, reject) => {
    function startNext() {
      while (activeCount < concurrency && nextIndex < chunks.length) {
        const currentIndex = nextIndex++;
        const chunk = chunks[currentIndex];
        activeCount++;

        generateEmbedding(config.provider, config.model, config.apiKey, chunk.content, config.dim)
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
            if (results.filter(Boolean).length === chunks.length) {
              resolve(results);
            } else {
              startNext();
            }
          })
          .catch((err) => {
            reject(new Error(`Embedding failed on chunk ${currentIndex}: ${err.message}`));
          });
      }
    }
    if (chunks.length === 0) resolve([]);
    else startNext();
  });
}

// ── Index ────────────────────────────────────────────────────────────────────

/**
 * Batch-inserts embedded chunks into the embeddings table with full metadata.
 */
export async function indexChunks(
  hotelId: string,
  documentId: string,
  title: string,
  docType: string,
  userId: string | null,
  embeddedChunks: EmbeddedChunk[],
  config: ResolvedEmbeddingConfig
): Promise<void> {
  const pgClient = await db.getClient();
  try {
    await pgClient.query('BEGIN');
    await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);

    for (let i = 0; i < embeddedChunks.length; i++) {
      const ec = embeddedChunks[i];
      const tokenCount = Math.ceil(ec.chunk.content.length / 4);

      await pgClient.query(
        `INSERT INTO embeddings (
           hotel_id, document_id, document_name, chunk_index, content, embedding,
           source_type, uploaded_by, version,
           page_number, heading, section, paragraph_index,
           token_count, embedding_version, checksum
         ) VALUES ($1, $2, $3, $4, $5, $6::vector, $7, $8, 1,
                   $9, $10, $11, $12, $13, $14, $15)`,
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
    }

    await pgClient.query('COMMIT');
  } catch (err) {
    await pgClient.query('ROLLBACK');
    throw err;
  } finally {
    pgClient.release();
  }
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

// ── Full Ingestion Orchestration ─────────────────────────────────────────────

/**
 * Complete ingestion pipeline — called by Trigger.dev tasks.
 * Handles status transitions, error capture, and processing metadata.
 */
export async function ingestDocument(payload: IngestionPayload): Promise<IngestionResult> {
  const startTime = Date.now();

  try {
    // Mark as parsing
    await updateDocumentStatus(payload.documentId, payload.hotelId, 'parsing', {
      processing_started_at: new Date().toISOString(),
    });

    // 1. Decode buffer
    const buffer = Buffer.from(payload.bufferBase64, 'base64');

    // 2. Parse and sanitize
    const parsed = await parseAndSanitize(buffer, payload.mimeType, payload.fileName);

    // 3. Chunk
    await updateDocumentStatus(payload.documentId, payload.hotelId, 'chunking');
    const chunks = chunkWithMetadata(parsed);

    // 4. Resolve embedding config
    const config = await resolveEmbeddingConfig(payload.hotelId);

    // 5. Embed
    await updateDocumentStatus(payload.documentId, payload.hotelId, 'embedding');
    const embeddedChunks = await embedChunks(chunks, config);

    // 6. Index
    await updateDocumentStatus(payload.documentId, payload.hotelId, 'indexing');
    await indexChunks(
      payload.hotelId,
      payload.documentId,
      payload.title,
      payload.docType,
      payload.userId,
      embeddedChunks,
      config
    );

    // 7. Cleanup old version embeddings
    const deletedCount = await cleanupOldVersionEmbeddings(
      payload.hotelId,
      payload.title,
      payload.documentId
    );
    if (deletedCount > 0) {
      console.log(`[KnowledgeIngestionService] Cleaned up ${deletedCount} old version embeddings for "${payload.title}"`);
    }

    // 8. Compute totals
    const totalTokens = embeddedChunks.reduce((sum, ec) => sum + ec.tokens, 0);
    const totalCost = embeddedChunks.reduce((sum, ec) => sum + ec.cost, 0);
    const processingTimeMs = Date.now() - startTime;

    // 9. Mark as ready with full processing metadata
    await updateDocumentStatus(payload.documentId, payload.hotelId, 'ready', {
      content: parsed.text,
      chunk_count: chunks.length,
      embedding_count: embeddedChunks.length,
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
      }),
    });

    // 10. Audit log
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
            embeddings: embeddedChunks.length,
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

    return {
      documentId: payload.documentId,
      chunkCount: chunks.length,
      embeddingCount: embeddedChunks.length,
      processingTimeMs,
      provider: config.provider,
      model: config.model,
      dimension: config.dim,
      totalTokens,
      totalCost,
    };
  } catch (err: any) {
    // Mark document as failed with error message
    await updateDocumentStatus(payload.documentId, payload.hotelId, 'failed', {
      error_message: err.message || 'Unknown ingestion error',
      processing_completed_at: new Date().toISOString(),
      processing_time_ms: Date.now() - startTime,
      last_retry_at: new Date().toISOString(),
    });
    throw err;
  }
}
