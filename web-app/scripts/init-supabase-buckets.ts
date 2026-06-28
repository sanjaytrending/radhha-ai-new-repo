import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey || supabaseUrl.includes('mock.supabase.co') || supabaseKey === 'mock-key') {
  console.error('[Supabase Init Failure]: Invalid or default placeholder Supabase credentials.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

async function initializeBuckets() {
  console.log('[Supabase Storage] Initializing buckets...');
  const buckets = ['documents', 'media', 'chats', 'room-images'];
  
  const { data: list, error: listError } = await supabase.storage.listBuckets();
  if (listError) {
    console.error(`Error listing buckets:`, listError.message);
    process.exit(1);
  }

  for (const bucket of buckets) {
    console.log(`Checking bucket: "${bucket}"...`);
    const exists = list.some((b) => b.name === bucket);
    if (exists) {
      console.log(`Bucket "${bucket}" already exists.`);
    } else {
      console.log(`Creating bucket: "${bucket}"...`);
      const { error: createError } = await supabase.storage.createBucket(bucket, {
        public: bucket === 'room-images', // Public bucket for room photos/marketing assets
      });
      
      if (createError) {
        console.error(`Failed to create bucket "${bucket}":`, createError.message);
      } else {
        console.log(`Bucket "${bucket}" created successfully.`);
      }
    }
  }
}

initializeBuckets().then(() => {
  console.log('[Supabase Storage] Initialization completed.');
}).catch((err) => {
  console.error('[Supabase Storage] Unhandled initialization exception:', err);
  process.exit(1);
});
