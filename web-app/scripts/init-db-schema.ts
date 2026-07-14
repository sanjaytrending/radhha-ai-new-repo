import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';

// Parse .env manually
function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    content.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if (value.startsWith('"') && value.endsWith('"')) {
          value = value.substring(1, value.length - 1);
        } else if (value.startsWith("'") && value.endsWith("'")) {
          value = value.substring(1, value.length - 1);
        }
        process.env[key] = value;
      }
    });
  }
}

loadEnv();

let connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('[Error] DATABASE_URL is not set.');
  process.exit(1);
}

if (connectionString.includes('localhost') || connectionString.includes('127.0.0.1')) {
  console.log('Connecting as postgres superuser for local database schema initialization...');
  connectionString = 'postgresql://postgres:password@localhost:5432/radha_ai';
}

const pool = new Pool({ connectionString });

async function initSchema() {
  const client = await pool.connect();
  try {
    console.log('[Init DB Schema] Reading database_schema.md...');
    const schemaPath = path.join(process.cwd(), '../database_schema.md');
    if (!fs.existsSync(schemaPath)) {
      throw new Error(`database_schema.md not found at: ${schemaPath}`);
    }
    let content = fs.readFileSync(schemaPath, 'utf8');
    
    // Extract SQL code blocks using regex
    const sqlBlocks: string[] = [];
    const regex = /```sql\r?\n([\s\S]*?)```/g;
    let match;
    while ((match = regex.exec(content)) !== null) {
      sqlBlocks.push(match[1]);
    }

    if (sqlBlocks.length === 0) {
      throw new Error('No SQL blocks found in database_schema.md');
    }

    console.log(`Found ${sqlBlocks.length} SQL code blocks. Preparing mock vector type...`);

    await client.query('BEGIN');

    // Wipe template public schema to ensure a completely clean slate
    await client.query(`
      DROP SCHEMA IF EXISTS public CASCADE;
      CREATE SCHEMA public;
      GRANT ALL ON SCHEMA public TO public;
    `);

    // Create the mock vector domain and operator first
    await client.query(`
      DROP OPERATOR IF EXISTS <=> (vector, vector) CASCADE;
      DROP FUNCTION IF EXISTS cosine_distance(vector, vector) CASCADE;
      CREATE DOMAIN vector AS float8[];
      
      CREATE OR REPLACE FUNCTION vector_dims(v vector)
      RETURNS integer AS $$
      BEGIN
        RETURN COALESCE(array_length(v::float8[], 1), 1536);
      END;
      $$ LANGUAGE plpgsql IMMUTABLE STRICT;
      
      CREATE OR REPLACE FUNCTION cosine_distance(a vector, b vector)
      RETURNS float8 AS $$
      DECLARE
        dot float8 := 0;
        norm_a float8 := 0;
        norm_b float8 := 0;
        i int;
        a_arr float8[] := a::float8[];
        b_arr float8[] := b::float8[];
      BEGIN
        IF array_length(a_arr, 1) IS NULL OR array_length(b_arr, 1) IS NULL THEN
          RETURN 1.0;
        END IF;
        IF array_length(a_arr, 1) != array_length(b_arr, 1) THEN
          RETURN 1.0;
        END IF;
        FOR i IN 1..array_length(a_arr, 1) LOOP
          dot := dot + a_arr[i] * b_arr[i];
          norm_a := norm_a + a_arr[i] * a_arr[i];
          norm_b := norm_b + b_arr[i] * b_arr[i];
        END LOOP;
        IF norm_a = 0 OR norm_b = 0 THEN
          RETURN 1.0;
        END IF;
        RETURN 1.0 - (dot / (sqrt(norm_a) * sqrt(norm_b)));
      END;
      $$ LANGUAGE plpgsql IMMUTABLE STRICT;
      
      CREATE OPERATOR <=> (
        LEFTARG = vector,
        RIGHTARG = vector,
        FUNCTION = cosine_distance,
        COMMUTATOR = <=>
      );
    `);
    console.log('Mock pgvector environment initialized in DB.');

    for (let i = 0; i < sqlBlocks.length; i++) {
      let sql = sqlBlocks[i];
      
      // Clean up vector-related statements that fail without C extension
      sql = sql.replace(/CREATE EXTENSION IF NOT EXISTS "vector";/g, '-- CREATE EXTENSION IF NOT EXISTS "vector";');
      sql = sql.replace(/VECTOR\(1536\)/gi, 'vector');
      sql = sql.replace(/VECTOR\(768\)/gi, 'vector');
      sql = sql.replace(/CREATE INDEX idx_embeddings_vector ON embeddings USING hnsw \(embedding vector_cosine_ops\);/gi, '-- CREATE INDEX idx_embeddings_vector ON embeddings USING hnsw (embedding vector_cosine_ops);');
      sql = sql.replace(/CREATE INDEX (?!IF NOT EXISTS)/gi, 'CREATE INDEX IF NOT EXISTS ');
      
      console.log(`Executing SQL block ${i + 1}/${sqlBlocks.length}...`);
      await client.query(sql);
    }

    await client.query('COMMIT');
    console.log('[Init DB Schema Completed] Successfully applied base schema with mock vector.');

  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('[Init DB Schema Failed]:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

initSchema();
