import { task, logger } from "@trigger.dev/sdk/v3";
import { validateDocumentTask } from "./rag/validateDocument";
import { extractDocumentTask } from "./rag/extractDocument";
import { chunkDocumentTask } from "./rag/chunkDocument";
import { embedDocumentTask } from "./rag/embedDocument";
import { indexDocumentTask } from "./rag/indexDocument";
import { notifyIngestionTask } from "./rag/notifyIngestion";
import { updateDocumentStatus } from "@/lib/rag/services/ingestion";

/**
 * Multi-stage document ingestion orchestrator.
 *
 * Dispatches 6 child tasks sequentially via triggerAndWait():
 *   1. Validate  — security re-check
 *   2. Extract   — parse + PII scrub
 *   3. Chunk     — semantic chunking with metadata
 *   4. Embed     — parallel embedding generation
 *   5. Index     — batch INSERT + old version cleanup
 *   6. Notify    — status update + audit log
 *
 * Each stage has independent retry configuration.
 * On failure, the document is marked 'failed' with error_message.
 */
export const ingestDocumentTask = task({
  id: "ingest-document",
  retry: {
    maxAttempts: 3,
    minTimeoutInMs: 2000,
    maxTimeoutInMs: 30000,
    factor: 2,
    randomize: true,
  },
  run: async (payload: {
    documentId: string;
    hotelId: string;
    userId: string | null;
    title: string;
    docType: string;
    bufferBase64: string;
    mimeType: string;
    fileName: string;
  }) => {
    const processingStartedAt = new Date().toISOString();

    logger.log("Starting multi-stage document ingestion", {
      documentId: payload.documentId,
      title: payload.title,
      fileName: payload.fileName,
    });

    try {
      // Update status to processing
      await updateDocumentStatus(payload.documentId, payload.hotelId, 'processing', {
        processing_started_at: processingStartedAt,
      });

      // Stage 1: Validate
      const validateResult = await validateDocumentTask.triggerAndWait({
        documentId: payload.documentId,
        hotelId: payload.hotelId,
        bufferBase64: payload.bufferBase64,
        mimeType: payload.mimeType,
        fileName: payload.fileName,
      });
      if (!validateResult.ok) {
        throw new Error(`Validation failed: ${validateResult.error}`);
      }

      // Stage 2: Extract
      const extractResult = await extractDocumentTask.triggerAndWait({
        documentId: payload.documentId,
        hotelId: payload.hotelId,
        bufferBase64: payload.bufferBase64,
        mimeType: payload.mimeType,
        fileName: payload.fileName,
      });
      if (!extractResult.ok) {
        throw new Error(`Extraction failed: ${extractResult.error}`);
      }

      // Stage 3: Chunk
      const chunkResult = await chunkDocumentTask.triggerAndWait({
        documentId: payload.documentId,
        hotelId: payload.hotelId,
        parsedText: extractResult.output.parsedText,
        parsedPages: extractResult.output.parsedPages,
      });
      if (!chunkResult.ok) {
        throw new Error(`Chunking failed: ${chunkResult.error}`);
      }

      // Stage 4: Embed
      const embedResult = await embedDocumentTask.triggerAndWait({
        documentId: payload.documentId,
        hotelId: payload.hotelId,
        chunksJson: chunkResult.output.chunks,
      });
      if (!embedResult.ok) {
        throw new Error(`Embedding failed: ${embedResult.error}`);
      }

      // Stage 5: Index
      const indexResult = await indexDocumentTask.triggerAndWait({
        documentId: payload.documentId,
        hotelId: payload.hotelId,
        userId: payload.userId,
        title: payload.title,
        docType: payload.docType,
        embeddedChunksJson: embedResult.output.embeddedChunksJson,
        provider: embedResult.output.provider,
        model: embedResult.output.model,
        dimension: embedResult.output.dimension,
      });
      if (!indexResult.ok) {
        throw new Error(`Indexing failed: ${indexResult.error}`);
      }

      // Stage 6: Notify
      const notifyResult = await notifyIngestionTask.triggerAndWait({
        documentId: payload.documentId,
        hotelId: payload.hotelId,
        userId: payload.userId,
        title: payload.title,
        fullText: chunkResult.output.fullText,
        chunkCount: chunkResult.output.chunkCount,
        embeddingCount: indexResult.output.indexedCount,
        totalTokens: embedResult.output.totalTokens,
        totalCost: embedResult.output.totalCost,
        provider: embedResult.output.provider,
        model: embedResult.output.model,
        dimension: embedResult.output.dimension,
        processingStartedAt,
        oldEmbeddingsDeleted: indexResult.output.oldEmbeddingsDeleted,
      });
      if (!notifyResult.ok) {
        throw new Error(`Notification failed: ${notifyResult.error}`);
      }

      logger.info("Document ingestion pipeline completed successfully", {
        documentId: payload.documentId,
        processingTimeMs: notifyResult.output.processingTimeMs,
      });

      return {
        documentId: payload.documentId,
        status: 'ready',
        chunkCount: chunkResult.output.chunkCount,
        embeddingCount: indexResult.output.indexedCount,
        processingTimeMs: notifyResult.output.processingTimeMs,
      };

    } catch (err: any) {
      logger.error("Document ingestion pipeline failed", {
        documentId: payload.documentId,
        error: err.message,
      });

      // Mark document as failed
      await updateDocumentStatus(payload.documentId, payload.hotelId, 'failed', {
        error_message: err.message || 'Unknown pipeline error',
        processing_completed_at: new Date().toISOString(),
        processing_time_ms: Date.now() - new Date(processingStartedAt).getTime(),
        last_retry_at: new Date().toISOString(),
      });

      throw err;
    }
  },
});
