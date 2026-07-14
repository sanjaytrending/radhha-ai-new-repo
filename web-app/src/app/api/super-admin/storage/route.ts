import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { superAdminAuthOptions } from '@/lib/auth-super-admin';
import { db } from '@/lib/db/client';

export async function GET() {
  try {
    const session = await getServerSession(superAdminAuthOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role } = session.user as any;
    if (role !== 'Super Admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const [
      imagesRes,
      documentsRes,
      embeddingsRes,
      dbSizeRes,
      topHotelsRes,
      backupRes,
      growthRes,
    ] = await Promise.all([
      db.query(`
        SELECT
          COUNT(*)::bigint AS count,
          COALESCE(SUM(file_size), 0)::bigint AS total_size
        FROM knowledge_documents
        WHERE file_type LIKE 'image/%'
      `),
      db.query(`
        SELECT
          COUNT(*)::bigint AS count,
          COALESCE(SUM(file_size), 0)::bigint AS total_size
        FROM knowledge_documents
        WHERE file_type NOT LIKE 'image/%'
      `),
      db.query(`
        SELECT
          COUNT(*)::bigint AS count,
          COALESCE(SUM(octet_length(embedding)::bigint), 0)::bigint AS total_size
        FROM embeddings
      `),
      db.query(`SELECT pg_database_size(current_database())::bigint AS db_size`),
      db.query(`
        SELECT
          hotel_id,
          COUNT(*)::bigint AS documents,
          COALESCE(SUM(file_size), 0)::bigint AS total_size
        FROM knowledge_documents
        GROUP BY hotel_id
        ORDER BY total_size DESC
        LIMIT 10
      `),
      db.query(`
        SELECT COALESCE(SUM(file_size), 0)::bigint AS backup_size
        FROM knowledge_documents
        WHERE file_type = 'application/backup'
      `),
      db.query(`
        SELECT
          DATE(created_at) AS day,
          COUNT(*)::bigint AS documents_added,
          COALESCE(SUM(file_size), 0)::bigint AS size_added
        FROM knowledge_documents
        WHERE created_at >= CURRENT_DATE - INTERVAL '30 days'
        GROUP BY DATE(created_at)
        ORDER BY day
      `),
    ]);

    const images = imagesRes.rows[0] || { count: 0, total_size: 0 };
    const documents = documentsRes.rows[0] || { count: 0, total_size: 0 };
    const embeddings = embeddingsRes.rows[0] || { count: 0, total_size: 0 };
    const dbSize = dbSizeRes.rows[0]?.db_size || 0;
    const backups = backupRes.rows[0]?.backup_size || 0;

    const totalDocsSize = parseInt(documents.total_size, 10);
    const totalDocsCount = parseInt(documents.count, 10);
    const totalImagesSize = parseInt(images.total_size, 10);
    const totalImagesCount = parseInt(images.count, 10);
    const totalEmbSize = parseInt(embeddings.total_size, 10);
    const totalEmbCount = parseInt(embeddings.count, 10);

    // Growth rate: compare current 30 days to previous 30 days
    const growthData = growthRes.rows;
    const currentPeriodSize = growthData.reduce((sum: number, r: any) => sum + parseInt(r.size_added, 10), 0);

    const [prevGrowthRes] = await Promise.all([
      db.query(`
        SELECT COALESCE(SUM(file_size), 0)::bigint AS size_added
        FROM knowledge_documents
        WHERE created_at >= CURRENT_DATE - INTERVAL '60 days'
          AND created_at < CURRENT_DATE - INTERVAL '30 days'
      `),
    ]);

    const prevSize = parseInt(prevGrowthRes.rows[0]?.size_added || '0', 10);
    const growthRate = prevSize > 0 ? ((currentPeriodSize - prevSize) / prevSize * 100) : 0;

    return NextResponse.json({
      success: true,
      data: {
        totals: {
          imagesCount: totalImagesCount,
          imagesSize: totalImagesSize,
          documentsCount: totalDocsCount,
          documentsSize: totalDocsSize,
          embeddingsCount: totalEmbCount,
          embeddingsSize: totalEmbSize,
          totalSize: totalImagesSize + totalDocsSize + totalEmbSize,
          databaseSize: parseInt(dbSize, 10),
          backupSize: parseInt(backups, 10),
        },
        growthRate: Math.round(growthRate * 100) / 100,
        topHotels: topHotelsRes.rows.map((r: any) => ({
          hotelId: r.hotel_id,
          documents: parseInt(r.documents, 10),
          totalSize: parseInt(r.total_size, 10),
        })),
        dailyGrowth: growthData.map((r: any) => ({
          date: r.day,
          documentsAdded: parseInt(r.documents_added, 10),
          sizeAdded: parseInt(r.size_added, 10),
        })),
      },
    });
  } catch (error: any) {
    console.error('[GET Super Admin Storage Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
