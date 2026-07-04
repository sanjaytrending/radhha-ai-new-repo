import { task, logger } from "@trigger.dev/sdk/v3";
import { embedChunks, updateDocumentStatus } from "@/lib/rag/services/ingestion";
import { resolveEmbeddingConfig } from "@/lib/rag/config";
import type { Chunk } from "@/lib/rag/chunker";

/**
 * Stage 4: Embed Document
 * Generates vector embeddings for all chunks with configurable parallelism.
 */
export const embedDocumentTask = task({
  id: "rag-embed-document",
  retry: {
    maxAttempts: 3,
    minTimeoutInMs: 2000,
    maxTimeoutInMs: 30000,
    factor: 2,
  },
  run: async (payload: {
    documentId: string;
    hotelId: string;
    chunksJson: string;
  }) => {
    const chunks: Chunk[] = JSON.parse(payload.chunksJson);
    logger.log("Embedding document chunks", {
      documentId: payload.documentId,
      chunkCount: chunks.length,
    });

    await updateDocumentStatus(payload.documentId, payload.hotelId, 'embedding');

    const config = await resolveEmbeddingConfig(payload.hotelId);
    const concurrency = parseInt(process.env.EMBEDDING_CONCURRENCY || '3', 10);
    const embeddedChunks = await embedChunks(chunks, config, concurrency);

    const totalTokens = embeddedChunks.reduce((sum, ec) => sum + ec.tokens, 0);
    const totalCost = embeddedChunks.reduce((sum, ec) => sum + ec.cost, 0);

    logger.info("Document embedding complete", {
      documentId: payload.documentId,
      embeddedCount: embeddedChunks.length,
      totalTokens,
      totalCost,
      provider: config.provider,
      model: config.model,
    });

    return {
      documentId: payload.documentId,
      embeddedChunksJson: JSON.stringify(embeddedChunks),
      totalTokens,
      totalCost,
      provider: config.provider,
      model: config.model,
      dimension: config.dim,
    };
  },
});
