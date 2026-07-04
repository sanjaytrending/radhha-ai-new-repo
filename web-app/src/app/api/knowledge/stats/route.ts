import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { resolveEmbeddingConfig } from '@/lib/rag/config';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const hotelId = (session.user as any).hotel_id;
    if (!hotelId) {
      return NextResponse.json({ error: 'No hotel associated with account' }, { status: 400 });
    }

    // Resolve active embedding configurations
    const config = await resolveEmbeddingConfig(hotelId).catch(() => ({
      provider: 'unknown',
      model: 'unknown',
      dim: 0,
    }));

    const pgClient = await db.getClient();
    try {
      await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);

      // 1. Document stats by status/active
      const docStatsRes = await pgClient.query(`
        SELECT 
          COUNT(*)::int as total,
          COUNT(CASE WHEN status = 'ready' AND is_active = true THEN 1 END)::int as ready,
          COUNT(CASE WHEN status IN ('parsing', 'chunking', 'embedding', 'indexing', 'processing') AND is_active = true THEN 1 END)::int as processing,
          COUNT(CASE WHEN status = 'pending' AND is_active = true THEN 1 END)::int as queued,
          COUNT(CASE WHEN status = 'failed' AND is_active = true THEN 1 END)::int as failed,
          COUNT(CASE WHEN is_active = false THEN 1 END)::int as inactive
        FROM knowledge_documents
        WHERE hotel_id = $1
      `, [hotelId]);
      const docStats = docStatsRes.rows[0] || { total: 0, ready: 0, processing: 0, queued: 0, failed: 0, inactive: 0 };

      // 2. Chunks/Embeddings stats
      const embedCountRes = await pgClient.query(`
        SELECT COUNT(*)::int as total_embeddings FROM embeddings WHERE hotel_id = $1
      `, [hotelId]);
      const totalEmbeddings = embedCountRes.rows[0]?.total_embeddings || 0;

      // 3. Storage usage
      const storageRes = await pgClient.query(`
        SELECT SUM(COALESCE(file_size_bytes, 0))::bigint as total_bytes FROM knowledge_documents WHERE hotel_id = $1
      `, [hotelId]);
      const storageBytes = storageRes.rows[0]?.total_bytes || 0;

      // 4. Avg processing time (only for successful document ingestions)
      const avgProcTimeRes = await pgClient.query(`
        SELECT COALESCE(AVG(processing_time_ms), 0)::int as avg_time 
        FROM knowledge_documents 
        WHERE hotel_id = $1 AND status = 'ready' AND processing_time_ms IS NOT NULL
      `, [hotelId]);
      const avgProcessingTimeMs = avgProcTimeRes.rows[0]?.avg_time || 0;

      // 5. Avg search latency & 30d query count
      const searchStatsRes = await pgClient.query(`
        SELECT 
          COALESCE(AVG(latency_ms), 0)::int as avg_latency,
          COUNT(*)::int as search_count
        FROM search_log
        WHERE hotel_id = $1 AND created_at >= NOW() - INTERVAL '30 days'
      `, [hotelId]);
      const avgSearchLatencyMs = searchStatsRes.rows[0]?.avg_latency || 0;
      const searchCount30d = searchStatsRes.rows[0]?.search_count || 0;

      // 6. Top documents by queries
      const topDocsRes = await pgClient.query(`
        SELECT 
          d.title,
          COUNT(s.id)::int as search_count
        FROM search_log s
        JOIN knowledge_documents d ON s.top_document_id = d.id
        WHERE s.hotel_id = $1
        GROUP BY d.title
        ORDER BY search_count DESC
        LIMIT 5
      `, [hotelId]);

      // 7. Unused documents (active documents with zero query attributions)
      const unusedDocsRes = await pgClient.query(`
        SELECT id, title, created_at
        FROM knowledge_documents d
        WHERE d.hotel_id = $1 
          AND d.is_active = true
          AND NOT EXISTS (
            SELECT 1 FROM search_log s WHERE s.top_document_id = d.id
          )
        ORDER BY created_at DESC
        LIMIT 5
      `, [hotelId]);

      // 8. Most queried questions/phrases
      const mostQueriedRes = await pgClient.query(`
        SELECT query, COUNT(*)::int as count
        FROM search_log
        WHERE hotel_id = $1
        GROUP BY query
        ORDER BY count DESC
        LIMIT 5
      `, [hotelId]);

      return NextResponse.json({
        success: true,
        stats: {
          documents: docStats,
          chunks: totalEmbeddings, // mapping chunks to embeddings count
          embeddings: totalEmbeddings,
          avg_processing_time_ms: avgProcessingTimeMs,
          avg_search_latency_ms: avgSearchLatencyMs,
          search_count_30d: searchCount30d,
          top_documents: topDocsRes.rows,
          unused_documents: unusedDocsRes.rows,
          most_queried: mostQueriedRes.rows,
          embedding_provider: config.provider,
          embedding_model: config.model,
          embedding_dimension: config.dim,
          storage_bytes: Number(storageBytes),
        }
      });

    } finally {
      pgClient.release();
    }
  } catch (err: any) {
    console.error('[GET Knowledge Stats Error]:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
