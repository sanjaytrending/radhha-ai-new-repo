import { Client } from 'pg';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

async function fixConstraint() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query('ALTER TABLE ai_token_logs DROP CONSTRAINT IF EXISTS ai_token_logs_provider_check');
    console.log('Constraint dropped successfully');
  } catch(e) {
    console.error(e);
  } finally {
    await client.end();
  }
}
fixConstraint();
