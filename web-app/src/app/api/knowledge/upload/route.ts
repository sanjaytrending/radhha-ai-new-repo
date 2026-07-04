import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { uploadDocument } from '@/lib/rag/services/upload';

const MANAGER_ROLES = ['Manager', 'Hotel Admin', 'Super Admin'];

/**
 * POST /api/knowledge/upload
 * Single-file upload endpoint — delegates to KnowledgeUploadService.
 * Returns HTTP 202 with pending document record.
 *
 * This is a thin controller. All business logic lives in the upload service.
 */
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
    const docType = formData.get('type') as string | null;

    // hotel_id sourced from verified session — NOT from form body
    const hotelId = sessionHotelId;

    if (!file || !title || !docType) {
      return NextResponse.json(
        { error: 'Bad Request: file, title, type are required' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Delegate to unified upload service
    const result = await uploadDocument({
      hotelId,
      userId,
      title,
      docType,
      buffer,
      mimeType: file.type,
      fileName: file.name,
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Document successfully uploaded and queued for processing.',
        details: {
          document_id: result.documentId,
          status: result.status,
          version: result.version,
          checksum: result.checksum,
        },
      },
      { status: 202 }
    );
  } catch (error) {
    console.error('[Upload API Error]:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
