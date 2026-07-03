import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getConversationsForHotel } from '@/lib/db';

export async function GET(req: Request) {
  try {
    // 1. Authenticate Session
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'UNAUTHORIZED',
            message: 'Authentication required'
          }
        },
        { status: 401 }
      );
    }

    const userHotelId = (session.user as any).hotel_id;
    const userRole = (session.user as any).role;

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id');

    if (!hotelId) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'BAD_REQUEST',
            message: 'hotel_id is required'
          }
        },
        { status: 400 }
      );
    }

    // 2. Enforce Tenant Isolation (Cross-Tenant Access Prevention)
    if (userRole !== 'Super Admin' && userHotelId !== hotelId) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: 'Access denied: cross-tenant access is prohibited'
          }
        },
        { status: 403 }
      );
    }

    const search = searchParams.get('search') || undefined;
    const status = searchParams.get('status') || undefined;
    const page = searchParams.get('page') ? parseInt(searchParams.get('page')!) : undefined;
    const limit = searchParams.get('limit') ? parseInt(searchParams.get('limit')!) : undefined;
    const sortBy = searchParams.get('sortBy') || undefined;
    const order = searchParams.get('order') as 'asc' | 'desc' | undefined;

    const result = await getConversationsForHotel(hotelId, {
      search,
      status,
      page,
      limit,
      sortBy,
      order
    });

    return NextResponse.json(result);

  } catch (error) {
    console.error('[GET Conversations Route Error]:', error);
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: error instanceof Error ? error.message : 'An unexpected error occurred on the server'
        }
      },
      { status: 500 }
    );
  }
}
