import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { DomainService } from '@/lib/whitelabel';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotelId') || undefined;
    const agencyId = searchParams.get('agencyId') || undefined;

    const domains = await DomainService.listDomains(hotelId, agencyId);
    return NextResponse.json({ success: true, data: domains });
  } catch (error) {
    console.error('[Domains List Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { hotel_id, agency_id, domain, domain_type, subdomain_prefix, is_primary } = body;

    if (!domain || !domain_type) {
      return NextResponse.json({ error: 'domain and domain_type are required' }, { status: 400 });
    }

    const result = await DomainService.addDomain({ hotel_id, agency_id, domain, domain_type, subdomain_prefix, is_primary });
    return NextResponse.json({ success: true, data: result }, { status: 201 });
  } catch (error) {
    console.error('[Domain Add Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
