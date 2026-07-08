/**
 * KnowledgeRetrievalService — Single source of truth for all vector search.
 *
 * Every module that needs RAG context (Chat, WhatsApp, Dashboard Search,
 * Conversations, Staff Assistant, Reports) MUST call this service.
 * Never duplicate vector search SQL or provider resolution.
 *
 * Features:
 *   - resolveEmbeddingConfig() for provider/model/key/dim (no duplication)
 *   - Parameterized vector search with cosine similarity
 *   - Configurable threshold + top-k
 *   - Correction-boosted ordering
 *   - Search logging to search_log table for analytics
 *   - Full metadata on results (page_number, heading, section, source_attribution)
 *   - Reranking interface placeholder for future integration
 */

import { resolveEmbeddingConfig } from '@/lib/rag/config';
import { generateEmbedding } from '@/lib/rag/embed';
import { db } from '@/lib/db/client';

// ── Types ────────────────────────────────────────────────────────────────────

export interface SearchOptions {
  /** Minimum cosine similarity score (default: 0.65) */
  threshold?: number;
  /** Maximum number of results (default: 5) */
  limit?: number;
  /** Source identifier for search_log (default: 'api') */
  source?: string;
  /** Whether to log this search to search_log (default: true) */
  logSearch?: boolean;
}

export interface SearchResult {
  chunkId: string;
  documentId: string;
  documentName: string;
  chunkIndex: number;
  content: string;
  sourceType: string;
  uploadedBy: string | null;
  version: number;
  score: number;
  pageNumber: number | null;
  heading: string | null;
  section: string | null;
  sourceAttribution: string;
}

export interface SearchResponse {
  results: SearchResult[];
  resultCount: number;
  embeddingCost: number;
  latencyMs: number;
}

export interface ContextResponse {
  context: string;
  highestScore: number;
  resultCount: number;
}

// ── Core Search ──────────────────────────────────────────────────────────────

const DEFAULT_THRESHOLD = 0.65;
const DEFAULT_LIMIT = 5;

/**
 * Performs a full vector similarity search against the knowledge base.
 * Returns typed results with all metadata.
 */
export async function search(
  hotelId: string,
  query: string,
  opts?: SearchOptions
): Promise<SearchResponse> {
  const threshold = opts?.threshold ?? DEFAULT_THRESHOLD;
  const limit = opts?.limit ?? DEFAULT_LIMIT;
  const source = opts?.source ?? 'api';
  const shouldLog = opts?.logSearch ?? true;

  const startTime = Date.now();

  // 1. Resolve embedding config (single source of truth — no provider if/else)
  const config = await resolveEmbeddingConfig(hotelId);

  // 2. Generate query embedding
  const embedRes = await generateEmbedding(config.provider, config.model, config.apiKey, query, config.dim);

  // 3. Vector search with cosine similarity, correction-boosted ordering.
  // The HNSW index on embeddings.embedding only accelerates a plain
  // `ORDER BY embedding <=> query` — it cannot be used once a second sort key
  // (the correction boost) is prepended, so a naive single ORDER BY here would
  // silently fall back to a full sequential scan + sort as the knowledge base
  // grows. The inner CTE does the ANN ordering (index-eligible) over a widened
  // candidate pool, then the outer query applies the threshold + correction
  // boost re-rank over that small in-memory set.
  const candidatePoolSize = Math.max(limit * 4, 20);
  const searchQuery = `
    WITH candidates AS (
      SELECT
        e.id,
        e.document_id,
        e.document_name,
        e.chunk_index,
        e.content,
        e.source_type,
        e.uploaded_by,
        e.version,
        e.page_number,
        e.heading,
        e.section,
        (1 - (e.embedding <=> $1::vector)) AS similarity_score
      FROM embeddings e
      JOIN knowledge_documents d ON e.document_id = d.id
      WHERE e.hotel_id = $2
        AND d.is_active = TRUE
      ORDER BY e.embedding <=> $1::vector
      LIMIT $5
    )
    SELECT *
    FROM candidates
    WHERE similarity_score >= $3
    ORDER BY (source_type = 'correction') DESC, similarity_score DESC
    LIMIT $4
  `;

  const searchRes = await db.tenantQuery(hotelId, searchQuery, [
    JSON.stringify(embedRes.embedding),
    hotelId,
    threshold,
    limit,
    candidatePoolSize,
  ]);

  const latencyMs = Date.now() - startTime;

  const results: SearchResult[] = searchRes.rows.map((r: any) => ({
    chunkId: r.id,
    documentId: r.document_id,
    documentName: r.document_name,
    chunkIndex: r.chunk_index,
    content: r.content,
    sourceType: r.source_type,
    uploadedBy: r.uploaded_by,
    version: r.version,
    score: parseFloat(r.similarity_score),
    pageNumber: r.page_number,
    heading: r.heading,
    section: r.section,
    sourceAttribution: `${r.document_name} (v${r.version}), Chunk #${r.chunk_index}${
      r.page_number ? `, Page ${r.page_number}` : ''
    }${r.heading ? ` — ${r.heading}` : ''}`,
  }));

  // 4. Log search for analytics (fire-and-forget, non-blocking)
  if (shouldLog) {
    logSearchAsync(hotelId, query, results, embedRes.cost, latencyMs, source).catch(() => {});
  }

  return {
    results,
    resultCount: results.length,
    embeddingCost: embedRes.cost,
    latencyMs,
  };
}

// ── Context Helper (for Chat/WhatsApp) ───────────────────────────────────────

/**
 * Simplified RAG context retrieval for AI response generation.
 * Returns concatenated content string + highest score — direct replacement
 * for the duplicated `retrieveRAGContext` / `retrieveRAGContextWithScore`
 * functions scattered across chat/whatsapp/conversations routes.
 */
export async function getContext(
  hotelId: string,
  query: string,
  opts?: { threshold?: number; limit?: number; source?: string }
): Promise<ContextResponse> {
  try {
    const response = await search(hotelId, query, {
      threshold: opts?.threshold ?? DEFAULT_THRESHOLD,
      limit: opts?.limit ?? 3,
      source: opts?.source ?? 'ai_context',
      logSearch: true,
    });

    const context = response.results.map((r) => r.content).join('\n\n');
    const highestScore = response.results.length > 0 ? response.results[0].score : 0;

    return {
      context,
      highestScore,
      resultCount: response.resultCount,
    };
  } catch (err) {
    console.error('[KnowledgeRetrievalService] Context retrieval failed:', err);
    return { context: '', highestScore: 0, resultCount: 0 };
  }
}

// ── Search Logging ───────────────────────────────────────────────────────────

async function logSearchAsync(
  hotelId: string,
  query: string,
  results: SearchResult[],
  embeddingCost: number,
  latencyMs: number,
  source: string
): Promise<void> {
  try {
    const topResult = results[0];
    await db.tenantQuery(
      hotelId,
      `INSERT INTO search_log
         (hotel_id, query, top_document_id, top_score, result_count,
          embedding_cost, latency_ms, source)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        hotelId,
        query.substring(0, 500), // truncate long queries
        topResult?.documentId ?? null,
        topResult?.score ?? null,
        results.length,
        embeddingCost,
        latencyMs,
        source,
      ]
    );
  } catch (err) {
    // Non-critical — don't fail the search if logging fails
    console.warn('[KnowledgeRetrievalService] Search log insert failed:', err);
  }
}
