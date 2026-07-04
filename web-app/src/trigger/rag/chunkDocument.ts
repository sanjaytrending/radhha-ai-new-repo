import { task, logger } from "@trigger.dev/sdk/v3";
import { chunkWithMetadata, updateDocumentStatus } from "@/lib/rag/services/ingestion";
import type { ParsedPage } from "@/lib/rag/parser";
import type { Chunk } from "@/lib/rag/chunker";

/**
 * Stage 3: Chunk Document
 * Splits parsed text into semantic chunks with heading/page/section metadata.
 */
export const chunkDocumentTask = task({
  id: "rag-chunk-document",
  retry: {
    maxAttempts: 2,
    minTimeoutInMs: 500,
    maxTimeoutInMs: 5000,
    factor: 2,
  },
  run: async (payload: {
    documentId: string;
    hotelId: string;
    parsedText: string;
    parsedPages: string | null;
  }) => {
    logger.log("Chunking document", { documentId: payload.documentId });

    await updateDocumentStatus(payload.documentId, payload.hotelId, 'chunking');

    // Reconstruct ParsedDocument from serialized form
    const pages: ParsedPage[] | undefined = payload.parsedPages
      ? JSON.parse(payload.parsedPages)
      : undefined;

    const chunks: Chunk[] = chunkWithMetadata({
      text: payload.parsedText,
      pages,
    });

    logger.info("Document chunking complete", {
      documentId: payload.documentId,
      chunkCount: chunks.length,
    });

    return {
      documentId: payload.documentId,
      chunks: JSON.stringify(chunks),
      chunkCount: chunks.length,
      fullText: payload.parsedText,
    };
  },
});
