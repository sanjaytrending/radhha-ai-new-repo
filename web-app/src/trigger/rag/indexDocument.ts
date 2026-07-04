import { task, logger } from "@trigger.dev/sdk/v3";
import {
  indexChunks,
  cleanupOldVersionEmbeddings,
  updateDocumentStatus,
  type EmbeddedChunk,
} from "@/lib/rag/services/ingestion";
import type { ResolvedEmbeddingConfig } from "@/lib/rag/config";

/**
 * Stage 5: Index Document
 * Batch-inserts embedded chunks into the vector index and cleans up
 * old version embeddings.
 */
export const indexDocumentTask = task({
  id: "rag-index-document",
  retry: {
    maxAttempts: 3,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 10000,
    factor: 2,
  },
  run: async (payload: {
    documentId: string;
    hotelId: string;
    userId: string | null;
    title: string;
    docType: string;
    embeddedChunksJson: string;
    provider: string;
    model: string;
    dimension: number;
  }) => {
    const embeddedChunks: EmbeddedChunk[] = JSON.parse(payload.embeddedChunksJson);
    logger.log("Indexing document chunks", {
      documentId: payload.documentId,
      chunkCount: embeddedChunks.length,
    });

    await updateDocumentStatus(payload.documentId, payload.hotelId, 'indexing');

    const config: ResolvedEmbeddingConfig = {
      provider: payload.provider as 'openai' | 'gemini',
      model: payload.model,
      apiKey: '', // not needed for indexing
      dim: payload.dimension,
    };

    // Insert all embeddings
    await indexChunks(
      payload.hotelId,
      payload.documentId,
      payload.title,
      payload.docType,
      payload.userId,
      embeddedChunks,
      config
    );

    // Cleanup old version embeddings
    const deletedCount = await cleanupOldVersionEmbeddings(
      payload.hotelId,
      payload.title,
      payload.documentId
    );

    logger.info("Document indexing complete", {
      documentId: payload.documentId,
      indexed: embeddedChunks.length,
      oldEmbeddingsDeleted: deletedCount,
    });

    return {
      documentId: payload.documentId,
      indexedCount: embeddedChunks.length,
      oldEmbeddingsDeleted: deletedCount,
    };
  },
});
