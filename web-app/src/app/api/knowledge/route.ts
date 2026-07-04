import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { validateUploadSecurity, scrubPIIAndSecrets } from '@/lib/rag/sanitizer';
import { parseDocument } from '@/lib/rag/parser';
import { chunkText } from '@/lib/rag/chunker';
import { generateEmbedding } from '@/lib/rag/embed';
import { uploadMediaToSupabase } from '@/lib/supabase/client';
import { rateLimiter } from '@/lib/security/rate-limiter';
import { logSecurityEvent, writeAuditLog } from '@/lib/security/audit';

/**
 * POST /api/knowledge
 * Upload one or more documents to the hotel's knowledge base.
 * Requires a valid admin/manager session.
 * Supports PDF files. Processes documents into chunks and embeddings.
 *
 * GET /api/knowledge
 * List all knowledge documents for the current hotel.
 */
export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || '127.0.0.1';

  try {
    // Verify authenticated session
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const hotelId = (session.user as any).hotel_id;
    const userId = (session.user as any).id;
    const userRole = (session.user as any).role;

    if (!hotelId) {
      return NextResponse.json({ error: 'No hotel associated with account' }, { status: 400 });
    }

    // Rate limiting: 20 uploads per hour per hotel
    const rateLimit = await rateLimiter.isRateLimited(`knowledge_upload:${hotelId}`, 20, 3600, null, ip);
    if (rateLimit.limited) {
      logSecurityEvent(hotelId, userId, 'rate_limit_violation', 'medium', ip, {
        attempt: 'knowledge_upload',
        hotel_id: hotelId,
      });
      return NextResponse.json({ error: 'Too many uploads. Please try again later.' }, { status: 429 });
    }

    // Check API key is configured
    const geminiKey = process.env.GEMINI_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;
    if (!geminiKey && !openaiKey) {
      return NextResponse.json({
        error: 'AI provider API key not configured. Set GEMINI_API_KEY or OPENAI_API_KEY.',
      }, { status: 503 });
    }

    const formData = await req.formData();
    const uploadedFiles = formData.getAll('files');

    if (!uploadedFiles || uploadedFiles.length === 0) {
      return NextResponse.json({ error: 'No files provided. Use form field "files".' }, { status: 400 });
    }

    // Determine provider from hotel config
    const hotelConfig = await db.tenantQuery(
      hotelId,
      `SELECT model_config FROM hotels WHERE id = $1`,
      [hotelId]
    );
    const modelConfig = hotelConfig.rows[0]?.model_config || { provider: 'xai', model: 'grok-2-1212' };
    const provider = modelConfig.provider || 'xai';
    let embedProvider = provider;
    let embedModel = 'gemini-embedding-001';
    let apiKey = geminiKey;

    if (provider === 'xai' || provider === 'groq' || provider === 'grok') {
      if (geminiKey) {
        embedProvider = 'gemini';
        embedModel = 'gemini-embedding-001';
        apiKey = geminiKey;
      } else {
        embedProvider = 'openai';
        embedModel = 'text-embedding-3-small';
        apiKey = openaiKey;
      }
    } else if (provider === 'openai') {
      embedProvider = 'openai';
      embedModel = 'text-embedding-3-small';
      apiKey = openaiKey;
    }

    if (!apiKey) {
      return NextResponse.json({
        error: 'AI provider API key not configured for embedding.',
      }, { status: 500 });
    }

    const results: Array<{ fileName: string; success: boolean; documentId?: string; error?: string; chunks?: number }> = [];

    for (const fileItem of uploadedFiles) {
      if (!fileItem || typeof fileItem === 'string') continue;
      const file = fileItem as File;

      try {
        // Validate file type
        const allowedTypes = ['application/pdf', 'text/plain', 'text/markdown', 'text/csv', 'application/json'];
        if (!allowedTypes.includes(file.type) && !file.name.endsWith('.md') && !file.name.endsWith('.txt')) {
          results.push({
            fileName: file.name,
            success: false,
            error: `Unsupported file type: ${file.type}. Allowed: PDF, TXT, MD, CSV, JSON`,
          });
          continue;
        }

        // Validate file size (max 10MB)
        if (file.size > 10 * 1024 * 1024) {
          results.push({
            fileName: file.name,
            success: false,
            error: 'File exceeds maximum size of 10MB',
          });
          continue;
        }

        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        // Security validation
        validateUploadSecurity(buffer, file.type, file.name);

        // Parse and sanitize
        const rawText = await parseDocument(buffer, file.type, file.name);
        const sanitizedText = scrubPIIAndSecrets(rawText);

        // Chunk
        const chunks = chunkText(sanitizedText, 2400, 360);

        if (chunks.length === 0) {
          results.push({
            fileName: file.name,
            success: false,
            error: 'No extractable text found in document',
          });
          continue;
        }

        // Upload to Supabase storage
        let fileUrl = '';
        try {
          const fileSavePath = `hotels/${hotelId}/documents/${Date.now()}_${file.name}`;
          const { publicUrl } = await uploadMediaToSupabase('documents', fileSavePath, buffer, file.type);
          fileUrl = publicUrl;
        } catch (supaErr) {
          console.warn('[Knowledge Upload Warning]:', supaErr);
          fileUrl = `/uploads/${hotelId}/${file.name}`;
        }

        // Insert document record in transaction
        const docResult = await db.tenantTransaction(hotelId, async (client) => {
          const docInsert = await client.query(
            `INSERT INTO knowledge_documents (hotel_id, title, content, type, file_url, version, is_active, uploaded_by)
             VALUES ($1, $2, $3, $4, $5, 1, TRUE, $6)
             RETURNING id`,
            [hotelId, file.name, sanitizedText, file.type || 'pdf', fileUrl, userId]
          );
          const documentId = docInsert.rows[0].id;

          // Generate and save embeddings
          let embeddedChunks = 0;
          for (let i = 0; i < chunks.length; i++) {
            try {
              const embedRes = await generateEmbedding(embedProvider, embedModel, apiKey, chunks[i]);
              await client.query(
                `INSERT INTO embeddings (
                  hotel_id, document_id, document_name, chunk_index, content, embedding, source_type, uploaded_by, version
                ) VALUES ($1, $2, $3, $4, $5, $6::vector, $7, $8, 1)`,
                [
                  hotelId,
                  documentId,
                  file.name,
                  i,
                  chunks[i],
                  JSON.stringify(embedRes.embedding),
                  file.type || 'pdf',
                  userId,
                ]
              );
              embeddedChunks++;
            } catch (embErr) {
              console.error(`[Knowledge Embedding Error chunk ${i}]:`, embErr);
            }
          }

          return { documentId, embeddedChunks };
        });

        results.push({
          fileName: file.name,
          success: true,
          documentId: docResult.documentId,
          chunks: docResult.embeddedChunks,
        });
      } catch (fileErr: any) {
        console.error(`[Knowledge Upload Error for ${file.name}]:`, fileErr);
        results.push({
          fileName: file.name,
          success: false,
          error: fileErr.message || 'Failed to process file',
        });
      }
    }

    const successCount = results.filter(r => r.success).length;
    const failCount = results.filter(r => !r.success).length;

    return NextResponse.json({
      success: true,
      total: results.length,
      succeeded: successCount,
      failed: failCount,
      results,
    });
  } catch (error: any) {
    console.error('[Knowledge API Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

/**
 * GET /api/knowledge?hotel_id=xxx
 * Lists all knowledge documents for the hotel.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const hotelId = (session.user as any).hotel_id;
    if (!hotelId) {
      return NextResponse.json({ error: 'No hotel associated with account' }, { status: 400 });
    }

    const res = await db.tenantQuery(
      hotelId,
      `SELECT id, title, type, file_url, version, is_active, uploaded_by, created_at, updated_at, status
       FROM knowledge_documents
       WHERE hotel_id = $1
       ORDER BY created_at DESC`,
      [hotelId]
    );

    // Get chunk counts for each document
    const documents = await Promise.all(
      res.rows.map(async (doc: any) => {
        const chunkRes = await db.tenantQuery(
          hotelId,
          'SELECT COUNT(*) as chunk_count FROM embeddings WHERE document_id = $1',
          [doc.id]
        );
        return {
          ...doc,
          chunk_count: parseInt(chunkRes.rows[0]?.chunk_count || '0', 10),
        };
      })
    );

    return NextResponse.json({ success: true, documents });
  } catch (error: any) {
    console.error('[Knowledge List Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

/**
 * DELETE /api/knowledge?id=xxx
 * Soft-deletes (deactivates) a knowledge document.
 */
export async function DELETE(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const hotelId = (session.user as any).hotel_id;
    const userId = (session.user as any).id;
    const userRole = (session.user as any).role;

    if (!hotelId) {
      return NextResponse.json({ error: 'No hotel associated with account' }, { status: 400 });
    }

    // Only admins and managers can delete documents
    if (!['Hotel Admin', 'Manager', 'Super Admin'].includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden. Only admins and managers can delete documents.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const documentId = searchParams.get('id');
    const permanent = searchParams.get('permanent') === 'true';

    if (!documentId) {
      return NextResponse.json({ error: 'Document ID required (query param: id)' }, { status: 400 });
    }

    if (permanent) {
      // Permanent delete
      await db.tenantTransaction(hotelId, async (client) => {
        await client.query(`DELETE FROM embeddings WHERE document_id = $1 AND hotel_id = $2`, [documentId, hotelId]);
        await client.query(`DELETE FROM knowledge_documents WHERE id = $1 AND hotel_id = $2`, [documentId, hotelId]);
      });
    } else {
      // Soft deactivate
      await db.tenantQuery(
        hotelId,
        `UPDATE knowledge_documents SET is_active = FALSE WHERE id = $1 AND hotel_id = $2`,
        [documentId, hotelId]
      );
    }

    writeAuditLog(
      userId,
      hotelId,
      permanent ? 'knowledge_document_deleted' : 'knowledge_document_deactivated',
      'knowledge_document',
      documentId,
      null,
      req.headers.get('x-forwarded-for') || '0.0.0.0',
      null,
      { reason: permanent ? 'permanent_deletion' : 'admin_deactivation' }
    );

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[Knowledge Delete Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

/**
 * PUT /api/knowledge
 * Reactivate a document or re-generate embeddings.
 */
export async function PUT(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const hotelId = (session.user as any).hotel_id;
    const userId = (session.user as any).id;
    const userRole = (session.user as any).role;

    if (!hotelId) {
      return NextResponse.json({ error: 'No hotel associated with account' }, { status: 400 });
    }

    if (!['Hotel Admin', 'Manager', 'Super Admin'].includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { id, action } = body;

    if (!id || !action) {
      return NextResponse.json({ error: 'id and action (reactivate/reembed) are required' }, { status: 400 });
    }

    if (action === 'reactivate') {
      await db.tenantQuery(
        hotelId,
        `UPDATE knowledge_documents SET is_active = TRUE WHERE id = $1 AND hotel_id = $2`,
        [id, hotelId]
      );
      return NextResponse.json({ success: true });
    }

    if (action === 'reembed') {
      const docRes = await db.tenantQuery(
        hotelId,
        `SELECT title, content, type FROM knowledge_documents WHERE id = $1 AND hotel_id = $2`,
        [id, hotelId]
      );
      if (docRes.rowCount === 0) {
        return NextResponse.json({ error: 'Document not found' }, { status: 404 });
      }
      const doc = docRes.rows[0];

      const geminiKey = process.env.GEMINI_API_KEY;
      const openaiKey = process.env.OPENAI_API_KEY;
      
      const hotelConfig = await db.tenantQuery(hotelId, `SELECT model_config FROM hotels WHERE id = $1`, [hotelId]);
      const modelConfig = hotelConfig.rows[0]?.model_config || { provider: 'xai' };
      const provider = modelConfig.provider || 'xai';
      let embedProvider = provider;
      let embedModel = 'gemini-embedding-001';
      let apiKey = geminiKey;

      if (provider === 'xai' || provider === 'groq' || provider === 'grok') {
        if (geminiKey) {
          embedProvider = 'gemini';
          embedModel = 'gemini-embedding-001';
          apiKey = geminiKey;
        } else {
          embedProvider = 'openai';
          embedModel = 'text-embedding-3-small';
          apiKey = openaiKey;
        }
      } else if (provider === 'openai') {
        embedProvider = 'openai';
        embedModel = 'text-embedding-3-small';
        apiKey = openaiKey;
      }

      if (!apiKey) {
        return NextResponse.json({ error: 'AI provider API key not configured for embedding' }, { status: 500 });
      }

      const chunks = chunkText(doc.content, 2400, 360);
      if (chunks.length === 0) {
        return NextResponse.json({ error: 'No content to embed' }, { status: 400 });
      }

      await db.tenantTransaction(hotelId, async (client) => {
        await client.query(`DELETE FROM embeddings WHERE document_id = $1 AND hotel_id = $2`, [id, hotelId]);

        for (let i = 0; i < chunks.length; i++) {
          const embedRes = await generateEmbedding(embedProvider, embedModel, apiKey, chunks[i]);
          await client.query(
            `INSERT INTO embeddings (
              hotel_id, document_id, document_name, chunk_index, content, embedding, source_type, uploaded_by, version
            ) VALUES ($1, $2, $3, $4, $5, $6::vector, $7, $8, 1)`,
            [hotelId, id, doc.title, i, chunks[i], JSON.stringify(embedRes.embedding), doc.type, userId]
          );
        }
      });

      return NextResponse.json({ success: true, chunks: chunks.length });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('[Knowledge PUT Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
