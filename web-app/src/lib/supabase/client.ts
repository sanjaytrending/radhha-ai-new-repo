import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Enforce valid configuration check at module load
const isProduction = process.env.NODE_ENV === 'production';
const isPlaceholderUrl = !supabaseUrl || supabaseUrl.includes('mock.supabase.co');
const isPlaceholderKey = !supabaseKey || supabaseKey === 'mock-key';

if (isPlaceholderUrl || isPlaceholderKey) {
  if (isProduction) {
    console.error('FATAL: Supabase credentials are missing or default placeholders in production.');
    process.exit(1);
  } else {
    console.warn('WARNING: Running with placeholder Supabase credentials. Storage operations will fail.');
  }
}

// Initialize Supabase admin client for server-side storage & DB tasks
export const supabase = createClient(
  supabaseUrl || 'https://mock.supabase.co',
  supabaseKey || 'mock-key',
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  }
);

/**
 * Uploads media file to Supabase Storage bucket.
 */
export async function uploadMediaToSupabase(
  bucketName: string,
  filePath: string,
  fileBuffer: Buffer,
  contentType: string
): Promise<{ publicUrl: string; path: string }> {
  const { data, error } = await supabase.storage
    .from(bucketName)
    .upload(filePath, fileBuffer, {
      contentType,
      upsert: true,
    });

  if (error) {
    console.error('[Supabase Storage Upload Failure]:', error);
    throw new Error(`Supabase Storage upload failed: ${error.message}`);
  }

  const { data: urlData } = supabase.storage
    .from(bucketName)
    .getPublicUrl(filePath);

  return {
    publicUrl: urlData.publicUrl,
    path: data.path,
  };
}

/**
 * Generates a temporary signed URL for private bucket objects.
 */
export async function getSignedStorageUrl(
  bucketName: string,
  filePath: string,
  expiresInSeconds: number = 3600
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(bucketName)
    .createSignedUrl(filePath, expiresInSeconds);

  if (error) {
    console.error('[Supabase Storage Signed URL Failure]:', error);
    throw new Error(`Failed to create signed storage link: ${error.message}`);
  }

  return data.signedUrl;
}
