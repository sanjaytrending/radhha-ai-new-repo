import { task, logger } from "@trigger.dev/sdk/v3";
import { parseAndSanitize, updateDocumentStatus } from "@/lib/rag/services/ingestion";
import type { ParsedDocument } from "@/lib/rag/parser";

/**
 * Stage 2: Extract Document
 * Parses raw buffer into structured text (ParsedDocument) and scrubs PII/secrets.
 */
export const extractDocumentTask = task({
  id: "rag-extract-document",
  retry: {
    maxAttempts: 3,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 15000,
    factor: 2,
  },
  run: async (payload: {
    documentId: string;
    hotelId: string;
    bufferBase64: string;
    mimeType: string;
    fileName: string;
  }) => {
    logger.log("Extracting document text", { documentId: payload.documentId });

    await updateDocumentStatus(payload.documentId, payload.hotelId, 'parsing');

    const buffer = Buffer.from(payload.bufferBase64, 'base64');
    const parsed: ParsedDocument = await parseAndSanitize(buffer, payload.mimeType, payload.fileName);

    const charCount = parsed.text.length;
    const pageCount = parsed.pages?.length ?? 0;

    logger.info("Document extraction complete", {
      documentId: payload.documentId,
      charCount,
      pageCount,
    });

    return {
      documentId: payload.documentId,
      // Serialize ParsedDocument for the next stage
      parsedText: parsed.text,
      parsedPages: parsed.pages ? JSON.stringify(parsed.pages) : null,
      charCount,
      pageCount,
    };
  },
});
