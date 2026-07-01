import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { validateUploadSecurity, scrubPIIAndSecrets } from '@/lib/rag/sanitizer';
import { parseDocument } from '@/lib/rag/parser';
import { chunkText } from '@/lib/rag/chunker';
import { generateEmbedding } from '@/lib/rag/embed';
import { db } from '@/lib/db/client';
import { getHotelConfig } from '@/lib/db';
import { uploadMediaToSupabase } from '@/lib/supabase/client';

const MANAGER_ROLES = ['Manager', 'Hotel Admin', 'Super Admin'];

export async function POST(req: Request) {
  try {
    // --- Authentication required ---
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: userId, hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!MANAGER_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Manager access required to upload documents.' }, { status: 403 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const title = formData.get('title') as string | null;
    const docType = formData.get('type') as 'pdf' | 'menu' | 'policy' | 'sop' | null;

    // hotel_id sourced from verified session — NOT from form body
    const hotelId = sessionHotelId;

    if (!file || !title || !docType) {
      return NextResponse.json(
        { error: 'Bad Request: file, title, type, and hotel_id are required' },
        { status: 400 }
      );
    }

    // 1. Fetch Hotel Configurations (to check AI provider models and API keys)
    const hotel = await getHotelConfig(hotelId);
    if (!hotel) {
      return NextResponse.json({ error: 'Hotel tenant configuration not found' }, { status: 404 });
    }

    const provider = hotel.model_config.provider;
    let embedProvider = provider;
    let embedModel = 'text-embedding-004';
    let apiKey = process.env.GEMINI_API_KEY;

    if (provider === 'xai' || provider === 'groq' || provider === 'grok') {
      if (process.env.GEMINI_API_KEY) {
        embedProvider = 'gemini';
        embedModel = 'text-embedding-004';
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

    if (!apiKey) {
      return NextResponse.json(
        { error: `API key for embedding fallback is not configured on server.` },
        { status: 500 }
      );
    }

    // 2. Security Sanitation & Virus Checking
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    
    try {
      validateUploadSecurity(buffer, file.type, file.name);
    } catch (secErr) {
      console.warn(`[RAG Upload Security Violation]:`, secErr);
      return NextResponse.json(
        { error: secErr instanceof Error ? secErr.message : 'Security validation failed' },
        { status: 403 }
      );
    }

    // 3. Document Extraction & PII Scrubbing
    const rawText = await parseDocument(buffer, file.type, file.name);
    const sanitizedText = scrubPIIAndSecrets(rawText);

    // 4. Recursive Character Chunking
    const chunks = chunkText(sanitizedText, 1000, 200);
    if (chunks.length === 0) {
      return NextResponse.json({ error: 'No readable text content extracted from document' }, { status: 422 });
    }

    // 5. Versioning logic
    // Acquire DB client to run in a SQL transaction
    const pgClient = await db.getClient();
    let documentId: string;
    let newVersion = 1;
    let totalEmbeddingCost = 0;
    let totalTokens = 0;

    try {
      await pgClient.query('BEGIN');
      
      // Set RLS context variable
      await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);

      // Query database to check if a document with this title already exists in the hotel
      const checkDocQuery = `
        SELECT id, version FROM knowledge_documents 
        WHERE hotel_id = $1 AND title = $2
        ORDER BY version DESC 
        LIMIT 1
      `;
      const checkDocRes = await pgClient.query(checkDocQuery, [hotelId, title]);

      if (checkDocRes.rowCount && checkDocRes.rowCount > 0) {
        newVersion = checkDocRes.rows[0].version + 1;
        // Invalidate old active versions
        const invalidateQuery = `
          UPDATE knowledge_documents 
          SET is_active = FALSE 
          WHERE hotel_id = $1 AND title = $2
        `;
        await pgClient.query(invalidateQuery, [hotelId, title]);
      }

      // Upload file to Supabase Storage using the client
      const fileSavePath = `hotels/${hotelId}/documents/${newVersion}_${file.name}`;
      const { publicUrl } = await uploadMediaToSupabase('documents', fileSavePath, buffer, file.type);
      const fileUrl = publicUrl;

      // Insert new active document record
      const insertDocQuery = `
        INSERT INTO knowledge_documents (hotel_id, title, content, type, file_url, version, is_active, uploaded_by)
        VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7)
        RETURNING id
      `;
      const docInsertRes = await pgClient.query(insertDocQuery, [
        hotelId,
        title,
        sanitizedText,
        docType,
        fileUrl,
        newVersion,
        userId || null
      ]);
      documentId = docInsertRes.rows[0].id;

      // 6. Generate and save embeddings
      console.log(`[RAG Ingestion] Generating vector representations for ${chunks.length} chunks...`);

      for (let i = 0; i < chunks.length; i++) {
        const chunkText = chunks[i];
        
        // Generate Vector Embedding
        const embedRes = await generateEmbedding(embedProvider, embedModel, apiKey, chunkText);
        totalTokens += embedRes.tokens;
        totalEmbeddingCost += embedRes.cost;

        // Insert chunk into embeddings table with source metadata
        const insertChunkQuery = `
          INSERT INTO embeddings (
            hotel_id, document_id, document_name, chunk_index, content, embedding, source_type, uploaded_by, version
          ) VALUES ($1, $2, $3, $4, $5, $6::vector, $7, $8, $9)
        `;
        await pgClient.query(insertChunkQuery, [
          hotelId,
          documentId,
          title,
          i,
          chunkText,
          JSON.stringify(embedRes.embedding), // formatted vector array
          docType,
          userId || null,
          newVersion
        ]);
      }

      // Log embedding costs to audit logs for analytics tracking
      const auditLogQuery = `
        INSERT INTO audit_logs (hotel_id, user_id, action, entity_type, entity_id, metadata)
        VALUES ($1, $2, $3, $4, $5, $6)
      `;
      await pgClient.query(auditLogQuery, [
        hotelId,
        userId || null,
        'RAG_INGESTION',
        'knowledge_documents',
        documentId,
        JSON.stringify({
          document_name: title,
          chunks: chunks.length,
          version: newVersion,
          provider,
          model: embedModel,
          tokens_used: totalTokens,
          estimated_cost: totalEmbeddingCost
        })
      ]);

      await pgClient.query('COMMIT');
    } catch (err) {
      await pgClient.query('ROLLBACK');
      console.error('[RAG Transaction Failed]:', err);
      throw err;
    } finally {
      pgClient.release();
    }

    return NextResponse.json({
      success: true,
      message: 'Document successfully parsed, sanitized, chunked, and embedded.',
      details: {
        document_id: documentId,
        chunks_count: chunks.length,
        version: newVersion,
        tokens_used: totalTokens,
        estimated_cost_usd: totalEmbeddingCost
      }
    });

  } catch (error) {
    console.error('[Upload Ingestion API Error]:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
