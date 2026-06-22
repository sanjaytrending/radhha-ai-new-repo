import { NextResponse } from 'next/server';
import { generateEmbedding } from '@/lib/rag/embed';
import { db } from '@/lib/db/client';
import { getHotelConfig } from '@/lib/db';

export async function POST(req: Request) {
  try {
    const { hotel_id, query, limit = 5, threshold = 0.65 } = await req.json();

    if (!hotel_id || !query) {
      return NextResponse.json(
        { error: 'Bad Request: hotel_id and query are required parameters' },
        { status: 400 }
      );
    }

    // 1. Fetch Hotel Configurations
    const hotel = await getHotelConfig(hotel_id);
    if (!hotel) {
      return NextResponse.json({ error: 'Hotel tenant configuration not found' }, { status: 404 });
    }

    const provider = hotel.model_config.provider;
    const embedModel = provider === 'openai' ? 'text-embedding-3-small' : 'text-embedding-004';
    const apiKey = provider === 'openai' ? process.env.OPENAI_API_KEY : process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: `API key for provider ${provider} is not configured on server.` },
        { status: 500 }
      );
    }

    // 2. Generate Query Vector representation
    const embedRes = await generateEmbedding(provider, embedModel, apiKey, query);

    // 3. Query pgvector using Cosine Similarity Distance operator <=>
    // Join with knowledge_documents to filter only active versions
    const searchQuery = `
      SELECT 
        e.id, 
        e.document_id, 
        e.document_name, 
        e.chunk_index, 
        e.content, 
        e.source_type, 
        e.uploaded_by,
        e.version,
        (1 - (e.embedding <=> $1::vector)) AS similarity_score
      FROM embeddings e
      JOIN knowledge_documents d ON e.document_id = d.id
      WHERE e.hotel_id = $2 
        AND d.is_active = TRUE
        AND (1 - (e.embedding <=> $1::vector)) >= $3
      ORDER BY similarity_score DESC
      LIMIT $4
    `;

    // Execute query with RLS transaction support
    const pgClient = await db.getClient();
    let rows: any[] = [];

    try {
      await pgClient.query('BEGIN');
      // Set RLS scope
      await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotel_id]);
      
      const searchRes = await pgClient.query(searchQuery, [
        JSON.stringify(embedRes.embedding),
        hotel_id,
        threshold,
        limit
      ]);
      rows = searchRes.rows;
      
      await pgClient.query('COMMIT');
    } catch (dbErr) {
      await pgClient.query('ROLLBACK');
      throw dbErr;
    } finally {
      pgClient.release();
    }

    // Design retrieval pipeline to support future reranking
    // Query -> Vector Search (done here) -> Reranker (hook placeholder) -> Context Selection -> LLM
    
    // Future Reranker hook placeholder:
    // const rerankedRows = await rerankResults(query, rows);
    // const contextSelection = selectContext(rerankedRows);
    
    return NextResponse.json({
      success: true,
      query,
      results_count: rows.length,
      embedding_cost: embedRes.cost,
      results: rows.map(r => ({
        chunk_id: r.id,
        document_id: r.document_id,
        document_name: r.document_name,
        chunk_index: r.chunk_index,
        content: r.content,
        source_type: r.source_type,
        uploaded_by: r.uploaded_by,
        version: r.version,
        score: parseFloat(r.similarity_score),
        source_attribution: `${r.document_name} (v${r.version}), Chunk #${r.chunk_index}` // Audit traceback
      }))
    });

  } catch (error) {
    console.error('[RAG Search API Error]:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
