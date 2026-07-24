import { task, logger } from "@trigger.dev/sdk/v3";
import { generateEmbedding } from "@/lib/rag/embed";
import { db } from "@/lib/db/client";
import { resolveEmbeddingConfig } from "@/lib/rag/config";

export const processCorrectionTask = task({
  id: "process-correction",
  retry: {
    maxAttempts: 3,
    factor: 2,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 10000,
  },
  run: async (payload: {
    correctionId: string;
    hotelId: string;
    userId: string;
    correctedResponse: string;
    reason?: string;
    category?: string;
  }) => {
    logger.log("Starting correction ingestion background task", { payload });

    const pgClient = await db.getClient();
    try {
      await pgClient.query('BEGIN');
      await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [payload.hotelId]);

      // 1. Fetch correction record
      const corrRes = await pgClient.query(
        "SELECT * FROM ai_corrections WHERE id = $1 AND hotel_id = $2",
        [payload.correctionId, payload.hotelId]
      );
      if (corrRes.rowCount === 0) {
        throw new Error("Correction record not found");
      }
      const correction = corrRes.rows[0];

      // Format Text Block for RAG context embedding
      const textBlock = `Question: ${correction.guest_query}\nAnswer: ${payload.correctedResponse}`;

      // Resolve embedding configurations
      const config = await resolveEmbeddingConfig(payload.hotelId);

      // Generate embedding vector
      const embedRes = await generateEmbedding(config.provider, config.model, config.apiKey, textBlock, config.dim);

      // Insert correction document
      const docTitle = `Correction: ${correction.guest_query.substring(0, 30)}`;
      const insertDocQuery = `
        INSERT INTO knowledge_documents (hotel_id, title, content, type, file_url, version, is_active, uploaded_by, status)
        VALUES ($1, $2, $3, 'correction', '', 1, TRUE, $4, 'ready')
        RETURNING id
      `;
      const docInsertRes = await pgClient.query(insertDocQuery, [
        payload.hotelId,
        docTitle,
        textBlock,
        payload.userId || null
      ]);
      const documentId = docInsertRes.rows[0].id;

      // Insert embedding vector
      const insertChunkQuery = `
        INSERT INTO embeddings (
          hotel_id, document_id, document_name, chunk_index, content, embedding, source_type, uploaded_by, version
        ) VALUES ($1, $2, $3, 0, $4, $5::vector, 'correction', $6, 1)
      `;
      await pgClient.query(insertChunkQuery, [
        payload.hotelId,
        documentId,
        docTitle,
        textBlock,
        JSON.stringify(embedRes.embedding),
        payload.userId || null
      ]);

      // Update correction status
      await pgClient.query(
        `UPDATE ai_corrections
         SET status = 'approved', corrected_response = $1, reason = $2, category = $3, document_id = $4, updated_at = CURRENT_TIMESTAMP
         WHERE id = $5 AND hotel_id = $6`,
        [payload.correctedResponse, payload.reason || correction.reason, payload.category || correction.category, documentId, payload.correctionId, payload.hotelId]
      );

      await pgClient.query('COMMIT');
      logger.info("Successfully approved and embedded response correction", { correctionId: payload.correctionId });

    } catch (err: any) {
      await pgClient.query('ROLLBACK');
      logger.error("Correction processing task failed", { error: err.message });
      throw err;
    } finally {
      pgClient.release();
    }
  }
});
