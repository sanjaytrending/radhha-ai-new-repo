import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { AIPersonaService } from '@/lib/whitelabel';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const body = await req.json();
    const persona = await AIPersonaService.updatePersona(id, body);
    if (!persona) return NextResponse.json({ error: 'Persona not found' }, { status: 404 });

    return NextResponse.json({ success: true, data: persona });
  } catch (error) {
    console.error('[AI Persona Update Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    await AIPersonaService.deletePersona(id);
    return NextResponse.json({ success: true, message: 'Persona deleted' });
  } catch (error) {
    console.error('[AI Persona Delete Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
