import { Client } from 'pg';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

async function fixVector() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL
  });

  try {
    await client.connect();
    await client.query('CREATE EXTENSION IF NOT EXISTS vector;');
    console.log('Successfully enabled pgvector');
  } catch (err) {
    console.error('Failed to enable pgvector:', err);
  } finally {
    await client.end();
  }
}

fixVector();
