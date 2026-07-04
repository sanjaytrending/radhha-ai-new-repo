import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { search } from '@/lib/rag/services/retrieval';

/**
 * POST /api/knowledge/search
 * Parameterized vector similarity search.
 * Delegates to KnowledgeRetrievalService.
 */
export async function POST(req: Request) {
  try {
    // 1. Authenticate Session
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'UNAUTHORIZED',
            message: 'Authentication required',
          },
        },
        { status: 401 }
      );
    }

    const userHotelId = (session.user as any).hotel_id;
    const userRole = (session.user as any).role;

    const body = await req.json().catch(() => ({}));
    const { hotel_id, query, limit = 5, threshold = 0.65 } = body;

    if (!hotel_id || !query) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'BAD_REQUEST',
            message: 'hotel_id and query are required parameters',
          },
        },
        { status: 400 }
      );
    }

    // 2. Enforce Tenant Isolation (Cross-Tenant Access Prevention)
    if (userRole !== 'Super Admin' && userHotelId !== hotel_id) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: 'Access denied: cross-tenant access is prohibited',
          },
        },
        { status: 403 }
      );
    }

    // 3. Delegate to Retrieval Service
    const searchResponse = await search(hotel_id, query, {
      threshold,
      limit,
      source: 'knowledge_search_api',
      logSearch: true,
    });

    return NextResponse.json({
      success: true,
      query,
      results_count: searchResponse.resultCount,
      embedding_cost: searchResponse.embeddingCost,
      results: searchResponse.results,
    });

  } catch (error: any) {
    console.error('[RAG Search API Error]:', error);
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: error.message || 'An unexpected error occurred on the server',
        },
      },
      { status: 500 }
    );
  }
}
