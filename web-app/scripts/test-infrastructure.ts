import { Client } from 'pg';
import fs from 'fs';
import path from 'path';

function loadEnvFile(filename: string) {
  const filepath = path.join(process.cwd(), filename);
  if (fs.existsSync(filepath)) {
    const content = fs.readFileSync(filepath, 'utf8');
    content.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.substring(1, value.length - 1);
        }
        if (process.env[key] === undefined || process.env[key] === '') {
          process.env[key] = value.trim();
        }
      }
    });
  }
}

loadEnvFile('.env.local');
loadEnvFile('.env');

async function testDatabase(): Promise<boolean> {
  console.log('=== 1. DATABASE CONNECTIVITY TEST ===');
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error('Result: FAILED — DATABASE_URL is not set in environment.');
    return false;
  }

  try {
    const parsed = new URL(dbUrl);
    console.log(`Target Host: ${parsed.hostname}:${parsed.port || 5432}, DB: ${parsed.pathname.slice(1)}`);
  } catch {
    console.log('Target: Custom connection string format');
  }

  const client = new Client({ connectionString: dbUrl, connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
    console.log('Connection: SUCCESS — Connected to PostgreSQL database server.');
    
    const tableRes = await client.query(`
      SELECT table_name FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_name = 'schema_migrations'
    `);
    
    if (tableRes.rowCount && tableRes.rowCount > 0) {
      const migRes = await client.query('SELECT COUNT(*) FROM schema_migrations');
      console.log(`Migrations Table: Present — ${migRes.rows[0].count} migration(s) recorded.`);
    } else {
      console.log('Migrations Table: Not yet created (Fresh Database).');
    }
    
    await client.end();
    console.log('Result: PASS');
    return true;
  } catch (err: any) {
    console.error(`Connection: FAILED — ${err.message}`);
    console.error('Result: FAILED (Database server unreachable or credentials invalid)');
    return false;
  }
}

async function testSupabaseStorage(): Promise<boolean> {
  console.log('\n=== 2. SUPABASE CLOUD STORAGE TEST ===');
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    console.error('Result: FAILED — SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not configured.');
    return false;
  }

  const isPlaceholder = url.includes('placeholder') || key.includes('placeholder') || url.includes('your-');
  if (isPlaceholder) {
    console.error('Result: FAILED — Supabase credentials are placeholder values.');
    return false;
  }

  try {
    const { createClient } = await import('@supabase/supabase-js');
    const supabase = createClient(url, key);
    const { data: buckets, error } = await supabase.storage.listBuckets();
    if (error) {
      console.error(`Bucket Listing: FAILED — ${error.message}`);
      console.error('Result: FAILED');
      return false;
    }

    console.log(`Bucket Listing: SUCCESS — Found ${buckets.length} bucket(s).`);
    const testFileName = `test-verify-${Date.now()}.txt`;
    const bucketName = buckets[0]?.name || 'documents';
    
    const testContent = 'verification test ' + Date.now();
    const { error: uploadErr } = await supabase.storage.from(bucketName).upload(testFileName, Buffer.from(testContent), { contentType: 'text/plain' });
    if (uploadErr) {
      console.error(`Upload Test: FAILED — ${uploadErr.message}`);
      console.error('Result: FAILED');
      return false;
    }
    console.log(`Upload Test: SUCCESS — File ${testFileName} written to ${bucketName}.`);

    const { data: downloadData, error: downloadErr } = await supabase.storage.from(bucketName).download(testFileName);
    if (downloadErr) {
      console.error(`Download Retrieval Test: FAILED — ${downloadErr.message}`);
      console.error('Result: FAILED');
      return false;
    }
    const retrievedText = await downloadData.text();
    if (retrievedText !== testContent) {
      console.error(`Download Retrieval Test: FAILED — Content mismatch (expected '${testContent}', got '${retrievedText}')`);
      console.error('Result: FAILED');
      return false;
    }
    console.log(`Download Retrieval Test: SUCCESS — Verified uploaded content.`);

    const { error: removeErr } = await supabase.storage.from(bucketName).remove([testFileName]);
    if (removeErr) {
      console.error(`Cleanup Test: FAILED — ${removeErr.message}`);
      console.error('Result: FAILED');
      return false;
    }
    console.log(`Cleanup Test: SUCCESS — Removed ${testFileName}.`);

    console.log('Result: PASS');
    return true;
  } catch (err: any) {
    console.error(`Exception: ${err.message}`);
    console.error('Result: FAILED');
    return false;
  }
}

async function testRedis(): Promise<boolean> {
  console.log('\n=== 3. REDIS INFRASTRUCTURE TEST ===');
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    console.error('Result: FAILED — REDIS_URL is not set in environment.');
    return false;
  }

  try {
    const { Redis } = await import('ioredis');
    const client = new Redis(redisUrl, { connectTimeout: 3000, maxRetriesPerRequest: 1 });
    await client.ping();
    console.log('Ping: SUCCESS — PONG received from Redis server.');
    
    await client.set('verify:test', 'pass', 'EX', 10);
    const val = await client.get('verify:test');
    console.log(`SET/GET Test: SUCCESS — Retrieved value: ${val}`);
    
    await client.quit();
    console.log('Result: PASS');
    return true;
  } catch (err: any) {
    console.error(`Redis Connection: FAILED — ${err.message}`);
    console.error('Result: FAILED');
    return false;
  }
}

async function main() {
  const dbOk = await testDatabase();
  const storageOk = await testSupabaseStorage();
  const redisOk = await testRedis();

  if (!dbOk || !storageOk || !redisOk) {
    console.error('\n❌ INFRASTRUCTURE TEST SUMMARY: FAILED');
    process.exitCode = 1;
  } else {
    console.log('\n✅ INFRASTRUCTURE TEST SUMMARY: ALL PASSED');
  }
}

main().catch((err) => {
  console.error('Infrastructure test execution failed:', err);
  process.exitCode = 1;
});

