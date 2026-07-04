import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { getHotelConfig } from '@/lib/db';
import { generateEmbedding } from '@/lib/rag/embed';

const STAFF_ROLES = ['Manager', 'Hotel Admin', 'Super Admin', 'Receptionist', 'Staff'];
const MANAGER_ROLES = ['Manager', 'Hotel Admin', 'Super Admin'];

// ── GET: Fetch corrections for the active hotel ─────────────────────────────
export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!STAFF_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status');

    let query = 'SELECT * FROM ai_corrections WHERE hotel_id = $1';
    const params: any[] = [sessionHotelId];

    if (status) {
      query += ' AND status = $2';
      params.push(status);
    }
    query += ' ORDER BY created_at DESC';

    const result = await db.tenantQuery(sessionHotelId, query, params);

    return NextResponse.json({ success: true, corrections: result.rows });
  } catch (err: any) {
    console.error('[GET Corrections API Error]:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

// ── POST: Create a new pending correction ────────────────────────────────────
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: userId, hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!STAFF_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const {
      conversation_id,
      message_id,
      guest_query,
      incorrect_response,
      corrected_response,
      reason,
      category
    } = body;

    if (!guest_query || !incorrect_response || !corrected_response) {
      return NextResponse.json({ error: 'Bad Request: guest_query, incorrect_response, and corrected_response are required' }, { status: 400 });
    }

    const query = `
      INSERT INTO ai_corrections (
        hotel_id, conversation_id, message_id, guest_query, incorrect_response, corrected_response, reason, category, status, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9)
      RETURNING *
    `;
    const result = await db.tenantQuery(sessionHotelId, query, [
      sessionHotelId,
      conversation_id || null,
      message_id || null,
      guest_query,
      incorrect_response,
      corrected_response,
      reason || null,
      category || 'General',
      userId || null
    ]);

    return NextResponse.json({ success: true, correction: result.rows[0] });
  } catch (err: any) {
    console.error('[POST Corrections API Error]:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

// ── PUT: Approve or Reject a correction ──────────────────────────────────────
export async function PUT(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: userId, hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!MANAGER_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Manager approval privilege required' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { id, status, corrected_response, reason, category } = body;

    if (!id || !['approved', 'rejected'].includes(status)) {
      return NextResponse.json({ error: 'Bad Request: id and status (approved/rejected) are required' }, { status: 400 });
    }

    const pgClient = await db.getClient();
    try {
      await pgClient.query('BEGIN');
      await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [sessionHotelId]);

      // 1. Fetch correction record
      const corrRes = await pgClient.query('SELECT * FROM ai_corrections WHERE id = $1 AND hotel_id = $2', [id, sessionHotelId]);
      if (corrRes.rowCount === 0) {
        throw new Error('Correction record not found.');
      }
      const correction = corrRes.rows[0];

      if (status === 'rejected') {
        const updateQuery = `
          UPDATE ai_corrections 
          SET status = 'rejected', reason = $1, category = $2, updated_at = CURRENT_TIMESTAMP
          WHERE id = $3
          RETURNING *
        `;
        const updated = await pgClient.query(updateQuery, [reason || correction.reason, category || correction.category, id]);
        await pgClient.query('COMMIT');
        return NextResponse.json({ success: true, correction: updated.rows[0] });
      }

      // --- APPROVE FLOW ---
      const finalResponse = corrected_response || correction.corrected_response;
      const finalReason = reason || correction.reason;
      const finalCategory = category || correction.category;

      // Format Text Block for RAG context embedding
      const textBlock = `Question: ${correction.guest_query}\nAnswer: ${finalResponse}`;

      // Resolve embedding configurations
      const hotel = await getHotelConfig(sessionHotelId);
      if (!hotel) {
        throw new Error('Hotel tenant configuration not found');
      }

      const provider = hotel.model_config.provider;
      let embedProvider = provider;
      let embedModel = 'gemini-embedding-001';
      let apiKey = process.env.GEMINI_API_KEY;

      if (provider === 'xai' || provider === 'groq' || provider === 'grok') {
        if (process.env.GEMINI_API_KEY) {
          embedProvider = 'gemini';
          embedModel = 'gemini-embedding-001';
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
        throw new Error(`API key for embedding fallback is not configured on server.`);
      }

      // Generate embedding vector
      const embedRes = await generateEmbedding(embedProvider, embedModel, apiKey, textBlock);

      // Insert correction document
      const docTitle = `Correction: ${correction.guest_query.substring(0, 30)}`;
      const insertDocQuery = `
        INSERT INTO knowledge_documents (hotel_id, title, content, type, file_url, version, is_active, uploaded_by)
        VALUES ($1, $2, $3, 'correction', '', 1, TRUE, $4)
        RETURNING id
      `;
      const docInsertRes = await pgClient.query(insertDocQuery, [sessionHotelId, docTitle, textBlock, userId || null]);
      const documentId = docInsertRes.rows[0].id;

      // Insert embedding vector
      const insertChunkQuery = `
        INSERT INTO embeddings (
          hotel_id, document_id, document_name, chunk_index, content, embedding, source_type, uploaded_by, version
        ) VALUES ($1, $2, $3, 0, $4, $5::vector, 'correction', $6, 1)
      `;
      await pgClient.query(insertChunkQuery, [
        sessionHotelId,
        documentId,
        docTitle,
        textBlock,
        JSON.stringify(embedRes.embedding),
        userId || null
      ]);

      // Update correction status
      const updateQuery = `
        UPDATE ai_corrections 
        SET status = 'approved', corrected_response = $1, reason = $2, category = $3, document_id = $4, updated_at = CURRENT_TIMESTAMP
        WHERE id = $5
        RETURNING *
      `;
      const updated = await pgClient.query(updateQuery, [finalResponse, finalReason, finalCategory, documentId, id]);

      await pgClient.query('COMMIT');
      return NextResponse.json({ success: true, correction: updated.rows[0] });

    } catch (err: any) {
      await pgClient.query('ROLLBACK');
      console.error('[Approve Correction Transaction Error]:', err);
      return NextResponse.json({ error: err.message || 'Internal Database Transaction Error' }, { status: 500 });
    } finally {
      pgClient.release();
    }
  } catch (err: any) {
    console.error('[PUT Corrections API Error]:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
