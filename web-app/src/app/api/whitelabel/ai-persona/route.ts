import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { AIPersonaService } from '@/lib/whitelabel';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotelId') || undefined;

    const personas = await AIPersonaService.getPersonas(hotelId);
    return NextResponse.json({ success: true, data: personas });
  } catch (error) {
    console.error('[AI Personas List Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { hotelId, agencyId, ...personaData } = body;

    if (!body.name) {
      return NextResponse.json({ error: 'name is required' }, { status: 400 });
    }

    const persona = await AIPersonaService.createPersona(hotelId, agencyId, { ...personaData, created_by: (session.user as any)?.id });
    return NextResponse.json({ success: true, data: persona }, { status: 201 });
  } catch (error) {
    console.error('[AI Persona Create Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
