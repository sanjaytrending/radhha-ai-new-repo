import { createClient } from '@supabase/supabase-js';

/**
 * Verification Script for Supabase Storage Integration
 * Usage: npx tsx scripts/verify-storage.ts
 */
async function verifyStorage() {
  console.log('\n=============================================================');
  console.log('            VERIFYING SUPABASE STORAGE INTEGRATION           ');
  console.log('=============================================================\n');

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || supabaseUrl.includes('placeholder') || supabaseUrl.includes('your-') || !supabaseUrl.startsWith('https://')) {
    console.error('\x1b[31m[FAIL] SUPABASE_URL is missing or using placeholder.\x1b[0m');
    console.error('Please configure valid SUPABASE_URL in .env before running live storage verification.\n');
    process.exit(1);
  }

  if (!supabaseKey || supabaseKey.includes('placeholder') || supabaseKey.length < 30) {
    console.error('\x1b[31m[FAIL] SUPABASE_SERVICE_ROLE_KEY is missing or using placeholder.\x1b[0m');
    console.error('Please configure valid SUPABASE_SERVICE_ROLE_KEY in .env before running live storage verification.\n');
    process.exit(1);
  }

  console.log(`[Config Check] Supabase URL: ${supabaseUrl}`);

  try {
    const client = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    console.log('[Check 1/3] Listing storage buckets...');
    const { data: buckets, error: listErr } = await client.storage.listBuckets();
    if (listErr) {
      throw new Error(`Failed to list buckets: ${listErr.message}`);
    }
    console.log(`[Check 1/3 PASS] Successfully fetched bucket list (${buckets?.length ?? 0} bucket(s) found).`);
    buckets?.forEach(b => console.log(`  - Bucket: ${b.id} (Public: ${b.public})`));

    console.log('[Check 2/3] Testing room-assets bucket access...');
    const testBucket = 'room-assets';
    const testPath = `verify-test-${Date.now()}.txt`;
    const testBuffer = Buffer.from('JJ Nexus storage verification test file');

    const { data: uploadData, error: uploadErr } = await client.storage
      .from(testBucket)
      .upload(testPath, testBuffer, { contentType: 'text/plain', upsert: true });

    if (uploadErr) {
      throw new Error(`Upload test failed on bucket "${testBucket}": ${uploadErr.message}`);
    }
    console.log(`[Check 2/3 PASS] Upload test succeeded. Created path: ${uploadData.path}`);

    console.log('[Check 3/3] Cleaning up test file...');
    const { error: delErr } = await client.storage.from(testBucket).remove([testPath]);
    if (delErr) {
      console.warn(`\x1b[33m[WARNING] Cleanup failed for ${testPath}: ${delErr.message}\x1b[0m`);
    } else {
      console.log('[Check 3/3 PASS] Test file removed successfully.');
    }

    console.log('\n\x1b[32m[PASS] SUPABASE STORAGE INTEGRATION VERIFIED SUCCESSFULLY.\x1b[0m\n');
  } catch (err: any) {
    console.error(`\n\x1b[31m[FAIL] Storage verification failed: ${err.message}\x1b[0m\n`);
    process.exit(1);
  }
}

verifyStorage().catch((err) => {
  console.error('[Verification Script Error]:', err);
  process.exit(1);
});
