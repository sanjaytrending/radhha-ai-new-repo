import { task, logger } from "@trigger.dev/sdk/v3";
import { validateUploadSecurity } from "@/lib/rag/sanitizer";
import { scanFileBuffer } from "@/lib/whatsapp/security";

/**
 * Stage 1: Validate Document
 * Re-checks security on the decoded buffer inside the task worker.
 * Fails fast before any expensive parsing/embedding work.
 */
export const validateDocumentTask = task({
  id: "rag-validate-document",
  retry: {
    maxAttempts: 2,
    minTimeoutInMs: 500,
    maxTimeoutInMs: 5000,
    factor: 2,
  },
  run: async (payload: {
    documentId: string;
    hotelId: string;
    bufferBase64: string;
    mimeType: string;
    fileName: string;
  }) => {
    logger.log("Validating document security", { documentId: payload.documentId });

    const buffer = Buffer.from(payload.bufferBase64, 'base64');

    // ClamAV scan + structural validation
    await scanFileBuffer(buffer, payload.mimeType, payload.fileName);
    validateUploadSecurity(buffer, payload.mimeType, payload.fileName);

    logger.info("Document validation passed", { documentId: payload.documentId });

    return {
      documentId: payload.documentId,
      bufferBase64: payload.bufferBase64,
      mimeType: payload.mimeType,
      fileName: payload.fileName,
      fileSizeBytes: buffer.length,
    };
  },
});
