import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { BrandingService } from '@/lib/whitelabel';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotelId') || undefined;
    const templateType = searchParams.get('templateType');

    if (!templateType) {
      return NextResponse.json({ error: 'templateType query parameter is required' }, { status: 400 });
    }

    const template = await BrandingService.getEmailTemplate(hotelId, templateType);
    return NextResponse.json({ success: true, data: template });
  } catch (error) {
    console.error('[Email Template Get Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotelId') || undefined;
    const agencyId = searchParams.get('agencyId') || undefined;
    const body = await req.json();

    const { template_name, template_type, subject, body_html, body_text, variables } = body;

    if (!template_name || !template_type || !subject || !body_html) {
      return NextResponse.json({ error: 'template_name, template_type, subject, and body_html are required' }, { status: 400 });
    }

    const template = await BrandingService.upsertEmailTemplate(hotelId, agencyId, {
      template_name, template_type, subject, body_html, body_text, variables,
    });

    return NextResponse.json({ success: true, data: template }, { status: 201 });
  } catch (error) {
    console.error('[Email Template Upsert Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
