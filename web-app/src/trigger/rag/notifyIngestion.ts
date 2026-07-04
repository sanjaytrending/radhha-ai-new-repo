import { task, logger } from "@trigger.dev/sdk/v3";
import { updateDocumentStatus } from "@/lib/rag/services/ingestion";
import { db } from "@/lib/db/client";

/**
 * Stage 6: Notify Ingestion Complete
 * Updates document status to 'ready' with full processing metadata
 * and writes an audit log entry.
 */
export const notifyIngestionTask = task({
  id: "rag-notify-ingestion",
  retry: {
    maxAttempts: 2,
    minTimeoutInMs: 500,
    maxTimeoutInMs: 5000,
    factor: 2,
  },
  run: async (payload: {
    documentId: string;
    hotelId: string;
    userId: string | null;
    title: string;
    fullText: string;
    chunkCount: number;
    embeddingCount: number;
    totalTokens: number;
    totalCost: number;
    provider: string;
    model: string;
    dimension: number;
    processingStartedAt: string;
    oldEmbeddingsDeleted: number;
  }) => {
    const processingTimeMs = Date.now() - new Date(payload.processingStartedAt).getTime();

    logger.log("Finalizing ingestion", { documentId: payload.documentId });

    // Update document to ready with all processing metadata
    await updateDocumentStatus(payload.documentId, payload.hotelId, 'ready', {
      content: payload.fullText,
      chunk_count: payload.chunkCount,
      embedding_count: payload.embeddingCount,
      processing_completed_at: new Date().toISOString(),
      processing_time_ms: processingTimeMs,
      embedding_provider: payload.provider,
      embedding_model: payload.model,
      embedding_dimension: payload.dimension,
      error_message: null,
      metadata: JSON.stringify({
        tokens_used: payload.totalTokens,
        cost: payload.totalCost,
        old_embeddings_cleaned: payload.oldEmbeddingsDeleted,
      }),
    });

    // Write audit log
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
            chunks: payload.chunkCount,
            embeddings: payload.embeddingCount,
            provider: payload.provider,
            model: payload.model,
            dimension: payload.dimension,
            tokens_used: payload.totalTokens,
            cost: payload.totalCost,
            processing_time_ms: processingTimeMs,
          }),
        ]
      );
    } finally {
      pgClient.release();
    }

    logger.info("Ingestion complete", {
      documentId: payload.documentId,
      title: payload.title,
      chunks: payload.chunkCount,
      processingTimeMs,
    });

    return {
      documentId: payload.documentId,
      status: 'ready',
      processingTimeMs,
    };
  },
});
