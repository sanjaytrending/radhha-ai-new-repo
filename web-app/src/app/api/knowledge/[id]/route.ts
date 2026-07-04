import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import * as reviewService from '@/lib/rag/services/review';

const STAFF_ROLES = ['Manager', 'Hotel Admin', 'Super Admin', 'Receptionist', 'Staff'];

/**
 * GET /api/knowledge/[id]
 * Retrieves a single knowledge document and its chunk details.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: documentId } = await params;
    const hotelId = (session.user as any).hotel_id;

    if (!hotelId) {
      return NextResponse.json({ error: 'No hotel associated with account' }, { status: 400 });
    }

    const pgClient = await db.getClient();
    try {
      await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);

      // Fetch document
      const docRes = await pgClient.query(
        `SELECT id, title, type, file_url, version, is_active, uploaded_by, created_at, updated_at, status, checksum, file_size_bytes, chunk_count, embedding_count, error_message, last_retry_at, metadata
         FROM knowledge_documents
         WHERE id = $1 AND hotel_id = $2`,
        [documentId, hotelId]
      );

      if (docRes.rowCount === 0) {
        return NextResponse.json({ error: 'Document not found' }, { status: 404 });
      }

      const document = docRes.rows[0];

      // Fetch active chunks/embeddings for this doc
      const chunksRes = await pgClient.query(
        `SELECT id, chunk_index, content, source_type, version, page_number, heading, section, paragraph_index, token_count
         FROM embeddings
         WHERE document_id = $1 AND hotel_id = $2
         ORDER BY chunk_index ASC`,
        [documentId, hotelId]
      );

      return NextResponse.json({
        success: true,
        document,
        chunks: chunksRes.rows,
      });
    } finally {
      pgClient.release();
    }
  } catch (err: any) {
    console.error('[GET Document API Error]:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST /api/knowledge/[id]/review
 * Performs an AI Document Review action (summarize, faq, risks, etc.)
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const role = (session.user as any).role;
    if (!STAFF_ROLES.includes(role)) {
      return NextResponse.json({ error: 'Forbidden: Staff access required' }, { status: 403 });
    }

    const { id: documentId } = await params;
    const hotelId = (session.user as any).hotel_id;

    if (!hotelId) {
      return NextResponse.json({ error: 'No hotel associated with account' }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    const { action } = body;

    if (!action) {
      return NextResponse.json({ error: 'Bad Request: action is required' }, { status: 400 });
    }

    let reviewResult = '';

    switch (action) {
      case 'summarize':
        reviewResult = await reviewService.summarizeDocument(hotelId, documentId);
        break;
      case 'faq':
        reviewResult = await reviewService.generateFAQ(hotelId, documentId);
        break;
      case 'risks':
        reviewResult = await reviewService.findRisks(hotelId, documentId);
        break;
      case 'compliance':
        reviewResult = await reviewService.reviewCompliance(hotelId, documentId);
        break;
      case 'security':
        reviewResult = await reviewService.reviewSecurity(hotelId, documentId);
        break;
      case 'explain':
        reviewResult = await reviewService.explainDocument(hotelId, documentId);
        break;
      default:
        return NextResponse.json({ error: `Unsupported review action: ${action}` }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      action,
      result: reviewResult,
    });

  } catch (err: any) {
    console.error('[POST Document Review API Error]:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
