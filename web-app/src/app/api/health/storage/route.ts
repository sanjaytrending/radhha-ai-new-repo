import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function GET() {
  const supabaseUrl = process.env.SUPABASE_URL || '';
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  const hasUrl = !!supabaseUrl && !supabaseUrl.includes('placeholder');
  const hasServiceKey = !!supabaseKey && !supabaseKey.includes('placeholder');

  let listBucketsResult: any = null;
  let connectionStatus = 'untested';
  let detailedError = null;

  if (hasUrl && hasServiceKey) {
    try {
      const client = createClient(supabaseUrl, supabaseKey, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
      const { data, error } = await client.storage.listBuckets();
      if (error) {
        connectionStatus = 'error';
        detailedError = {
          message: error.message,
          name: error.name,
          status: (error as any).status || (error as any).statusCode || 'unknown',
        };
      } else {
        connectionStatus = 'connected';
        listBucketsResult = data ? data.map(b => ({ id: b.id, name: b.name, public: b.public })) : [];
      }
    } catch (err: any) {
      connectionStatus = 'exception';
      detailedError = {
        message: err.message || String(err),
        code: err.code || err.cause?.code,
      };
    }
  } else {
    connectionStatus = 'missing_environment_variables';
  }

  return NextResponse.json({
    success: connectionStatus === 'connected',
    diagnostics: {
      hasUrl,
      urlMasked: supabaseUrl ? `${supabaseUrl.substring(0, 15)}...` : 'NOT_SET',
      hasServiceKey,
      keyLength: supabaseKey ? supabaseKey.length : 0,
      connectionStatus,
      listBucketsResult,
      detailedError,
      environment: process.env.NODE_ENV,
      isVercel: process.env.VERCEL === '1',
    }
  }, { status: connectionStatus === 'connected' ? 200 : 503 });
}

