import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { I18nService } from '@/lib/whitelabel';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const namespace = searchParams.get('namespace');
    const language = searchParams.get('language');

    if (!namespace || !language) {
      return NextResponse.json({ error: 'namespace and language query parameters are required' }, { status: 400 });
    }

    const translations = await I18nService.getTranslations(namespace, language);
    return NextResponse.json({ success: true, data: translations });
  } catch (error) {
    console.error('[Translations Get Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { namespace, key, language_code, value, context, is_auto_translated } = body;

    if (!namespace || !key || !language_code || !value) {
      return NextResponse.json({ error: 'namespace, key, language_code, and value are required' }, { status: 400 });
    }

    const translation = await I18nService.upsertTranslation({ namespace, key, language_code, value, context, is_auto_translated });
    return NextResponse.json({ success: true, data: translation }, { status: 201 });
  } catch (error) {
    console.error('[Translation Upsert Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
