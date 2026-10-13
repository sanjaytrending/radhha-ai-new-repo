import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

const isProduction = process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Check if credentials are placeholders or invalid
const isPlaceholderUrl = !supabaseUrl || 
  supabaseUrl.includes('your-') || 
  supabaseUrl.includes('placeholder') || 
  supabaseUrl.includes('mock') || 
  supabaseUrl.includes('real-supabase') ||
  !supabaseUrl.startsWith('https://');

const isPlaceholderKey = !supabaseKey || 
  supabaseKey.includes('placeholder') || 
  supabaseKey.includes('configured-for-production') || 
  supabaseKey === 'mock-key' ||
  // Accept both legacy JWT keys (eyJ...) and new Supabase secret keys (sb_secret_...)
  (!supabaseKey.startsWith('ey') && !supabaseKey.startsWith('sb_secret_')) ||
  supabaseKey.length < 30;

const isSupabaseConfigInvalid = isPlaceholderUrl || isPlaceholderKey;

// In production, Supabase must be configured — local filesystem is ephemeral on Vercel.
// In development, fall back to public/uploads gracefully.
const storageProvider = (!isSupabaseConfigInvalid) ? 'supabase' : 'local';

if (isProduction && storageProvider === 'local') {
  console.error(
    '[Supabase Storage] CRITICAL: Running in production with local file storage fallback. ' +
    'Files uploaded will be lost on next Vercel deployment. ' +
    'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel environment variables.'
  );
}

if (!isProduction && storageProvider === 'local') {
  console.log('[Supabase Storage] Dev mode: using local public/uploads storage (set SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY for cloud storage).');
}

// Local storage helper functions
const localStorageHelper = {
  upload: async (bucketName: string, filePath: string, fileBuffer: Buffer) => {
    try {
      const baseDir = isProduction ? '/tmp/uploads' : path.join(process.cwd(), 'public/uploads');
      const localPath = path.join(baseDir, bucketName, filePath);
      fs.mkdirSync(path.dirname(localPath), { recursive: true });
      fs.writeFileSync(localPath, fileBuffer);
      return { data: { path: filePath }, error: null };
    } catch (err: any) {
      return { data: null, error: err };
    }
  },
  remove: async (bucketName: string, paths: string[]) => {
    try {
      const baseDir = isProduction ? '/tmp/uploads' : path.join(process.cwd(), 'public/uploads');
      for (const p of paths) {
        const localPath = path.join(baseDir, bucketName, p);
        if (fs.existsSync(localPath)) {
          fs.unlinkSync(localPath);
        }
      }
      return { data: paths, error: null };
    } catch (err: any) {
      return { data: null, error: err };
    }
  },
  getPublicUrl: (bucketName: string, filePath: string) => {
    return `/uploads/${bucketName}/${filePath}`;
  },
  createSignedUrl: async (bucketName: string, filePath: string) => {
    return `/uploads/${bucketName}/${filePath}`;
  }
};

// Initialize Supabase admin client for server-side storage & DB tasks
let rawSupabaseClient: any = null;
if (storageProvider === 'supabase' && !isSupabaseConfigInvalid) {
  rawSupabaseClient = createClient(supabaseUrl!, supabaseKey!, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

// Intercept client calls to handle Local Storage or Configuration Errors
export const supabase = {
  get storage() {
    if (storageProvider === 'supabase') {
      if (isSupabaseConfigInvalid) {
        throw new Error('Configuration Error: Supabase URL or Service Role Key is missing or invalid.');
      }
      return rawSupabaseClient.storage;
    }
    
    // Local Storage Mock Client
    return {
      from: (bucketName: string) => ({
        upload: async (filePath: string, fileBuffer: any, options?: any) => {
          let buffer: Buffer;
          if (Buffer.isBuffer(fileBuffer)) {
            buffer = fileBuffer;
          } else if (fileBuffer instanceof ArrayBuffer) {
            buffer = Buffer.from(fileBuffer);
          } else if (fileBuffer && typeof fileBuffer.arrayBuffer === 'function') {
            buffer = Buffer.from(await fileBuffer.arrayBuffer());
          } else {
            buffer = Buffer.from(fileBuffer);
          }
          return localStorageHelper.upload(bucketName, filePath, buffer);
        },
        remove: async (paths: string[]) => {
          return localStorageHelper.remove(bucketName, paths);
        },
        getPublicUrl: (filePath: string) => {
          return { data: { publicUrl: localStorageHelper.getPublicUrl(bucketName, filePath) } };
        },
        createSignedUrl: async (filePath: string, expiresIn: number) => {
          const url = await localStorageHelper.createSignedUrl(bucketName, filePath);
          return { data: { signedUrl: url }, error: null };
        }
      }),
      listBuckets: async () => {
        return { data: [{ id: 'room-assets' }, { id: 'knowledge-documents' }], error: null };
      }
    };
  }
} as any;

/**
 * Uploads media file to storage.
 */
export async function uploadMediaToSupabase(
  bucketName: string,
  filePath: string,
  fileBuffer: Buffer,
  contentType: string
): Promise<{ publicUrl: string; path: string }> {
  if (storageProvider === 'supabase') {
    if (isSupabaseConfigInvalid) {
      throw new Error('Configuration Error: Supabase URL or Service Role Key is missing or invalid.');
    }
    try {
      const { data, error } = await rawSupabaseClient.storage
        .from(bucketName)
        .upload(filePath, fileBuffer, {
          contentType,
          upsert: true,
        });

      if (error) {
        console.error('[Supabase Storage Upload Failure]:', error);
        throw new Error(`Supabase Storage upload failed: ${error.message}`);
      }

      const { data: urlData } = rawSupabaseClient.storage
        .from(bucketName)
        .getPublicUrl(filePath);

      return {
        publicUrl: urlData.publicUrl,
        path: data.path,
      };
    } catch (uploadErr: any) {
      console.error('[Supabase Storage Exception]:', uploadErr);
      const isFetchFailed = uploadErr?.message?.includes('fetch failed') || uploadErr?.cause?.code === 'ENOTFOUND';
      if (isFetchFailed) {
        throw new Error(
          'Supabase Storage is unreachable. Please verify SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables.'
        );
      }
      throw uploadErr;
    }
  }

  // Local Storage
  const { data, error } = await localStorageHelper.upload(bucketName, filePath, fileBuffer);
  if (error) {
    console.error('[Local Storage Upload Failure]:', error);
    throw new Error(`Local Storage upload failed: ${error.message}`);
  }

  const publicUrl = localStorageHelper.getPublicUrl(bucketName, filePath);
  return {
    publicUrl,
    path: data?.path || filePath,
  };
}

/**
 * Generates a temporary signed URL.
 */
export async function getSignedStorageUrl(
  bucketName: string,
  filePath: string,
  expiresInSeconds: number = 3600
): Promise<string> {
  if (storageProvider === 'supabase') {
    if (isSupabaseConfigInvalid) {
      throw new Error('Configuration Error: Supabase URL or Service Role Key is missing or invalid.');
    }
    const { data, error } = await rawSupabaseClient.storage
      .from(bucketName)
      .createSignedUrl(filePath, expiresInSeconds);

    if (error) {
      console.error('[Supabase Storage Signed URL Failure]:', error);
      throw new Error(`Failed to create signed storage link: ${error.message}`);
    }

    return data.signedUrl;
  }

  // Local Storage
  return localStorageHelper.getPublicUrl(bucketName, filePath);
}
