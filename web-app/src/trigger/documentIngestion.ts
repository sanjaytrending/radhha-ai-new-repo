import { task, logger } from "@trigger.dev/sdk/v3";
import { parseDocument } from "@/lib/rag/parser";
import { chunkText } from "@/lib/rag/chunker";
import { generateEmbedding } from "@/lib/rag/embed";
import { db } from "@/lib/db/client";
import { getHotelConfig } from "@/lib/db";

export const ingestDocumentTask = task({
  id: "ingest-document",
  retry: {
    maxAttempts: 3,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 10000,
    factor: 2,
    randomize: true,
  },
  run: async (payload: {
    documentId: string;
    hotelId: string;
    userId: string;
    title: string;
    docType: string;
    bufferBase64: string;
    mimeType: string;
    fileName: string;
  }) => {
    logger.log("Starting document ingestion background task", { payload });

    const pgClient = await db.getClient();
    try {
      // 1. Update status to parsing
      await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [payload.hotelId]);
      await pgClient.query(
        "UPDATE knowledge_documents SET status = 'parsing' WHERE id = $1 AND hotel_id = $2",
        [payload.documentId, payload.hotelId]
      );

      // 2. Decode buffer
      const buffer = Buffer.from(payload.bufferBase64, 'base64');

      // 3. Parse text
      const rawText = await parseDocument(buffer, payload.mimeType, payload.fileName);
      
      // Update status to chunking
      await pgClient.query(
        "UPDATE knowledge_documents SET status = 'chunking' WHERE id = $1 AND hotel_id = $2",
        [payload.documentId, payload.hotelId]
      );
      const chunks = chunkText(rawText, 2400, 360);

      if (chunks.length === 0) {
        throw new Error("No readable text content extracted from document");
      }

      // Update status to embedding
      await pgClient.query(
        "UPDATE knowledge_documents SET status = 'embedding' WHERE id = $1 AND hotel_id = $2",
        [payload.documentId, payload.hotelId]
      );

      // 4. Resolve embedding keys & provider
      const hotel = await getHotelConfig(payload.hotelId);
      if (!hotel) throw new Error("Hotel configuration not found");

      const provider = hotel.model_config.provider;
      let embedProvider = provider;
      let embedModel = 'gemini-embedding-001';
      let apiKey = process.env.GEMINI_API_KEY;

      if (provider === 'xai' || provider === 'groq' || provider === 'grok') {
        if (process.env.GEMINI_API_KEY) {
          embedProvider = 'gemini';
          apiKey = process.env.GEMINI_API_KEY;
        } else {
          embedProvider = 'openai';
          embedModel = 'text-embedding-3-small';
          apiKey = process.env.OPENAI_API_KEY;
        }
      } else if (provider === 'openai') {
        embedProvider = 'openai';
        embedModel = 'text-embedding-3-small';
        apiKey = process.env.OPENAI_API_KEY;
      }

      if (!apiKey) throw new Error("AI provider API key not configured");

      // 5. Generate and insert embeddings
      let totalTokens = 0;
      let totalCost = 0;

      for (let i = 0; i < chunks.length; i++) {
        if (i === chunks.length - 1) {
          await pgClient.query(
            "UPDATE knowledge_documents SET status = 'indexing' WHERE id = $1 AND hotel_id = $2",
            [payload.documentId, payload.hotelId]
          );
        }

        const embedRes = await generateEmbedding(embedProvider, embedModel, apiKey, chunks[i]);
        totalTokens += embedRes.tokens;
        totalCost += embedRes.cost;

        await pgClient.query(
          `INSERT INTO embeddings (
            hotel_id, document_id, document_name, chunk_index, content, embedding, source_type, uploaded_by, version
          ) VALUES ($1, $2, $3, $4, $5, $6::vector, $7, $8, 1)`,
          [
            payload.hotelId,
            payload.documentId,
            payload.title,
            i,
            chunks[i],
            JSON.stringify(embedRes.embedding),
            payload.docType,
            payload.userId,
          ]
        );
      }

      // 6. Update document status to ready
      await pgClient.query(
        `UPDATE knowledge_documents 
         SET content = $1, status = 'ready' 
         WHERE id = $2 AND hotel_id = $3`,
        [rawText, payload.documentId, payload.hotelId]
      );

      // Log success to audit logs
      await pgClient.query(
        `INSERT INTO audit_logs (hotel_id, user_id, action, entity_type, entity_id, metadata)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          payload.hotelId,
          payload.userId || null,
          'RAG_INGESTION_ASYNC',
          'knowledge_documents',
          payload.documentId,
          JSON.stringify({
            document_name: payload.title,
            chunks: chunks.length,
            provider: embedProvider,
            model: embedModel,
            tokens_used: totalTokens,
            cost: totalCost
          })
        ]
      );

      logger.info("Successfully ingested document in background task", { documentId: payload.documentId });

    } catch (err: any) {
      logger.error("Document ingestion task failed", { error: err.message });
      await pgClient.query(
        "UPDATE knowledge_documents SET status = 'failed' WHERE id = $1 AND hotel_id = $2",
        [payload.documentId, payload.hotelId]
      );
      throw err;
    } finally {
      pgClient.release();
    }
  }
});
