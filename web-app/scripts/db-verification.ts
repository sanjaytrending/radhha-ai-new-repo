import { Client } from 'pg';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

async function dbVerification() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  console.log('--- PHASE 10: DATABASE VERIFICATION ---');

  const hotelRes = await client.query('SELECT id FROM hotels LIMIT 1');
  if (hotelRes.rowCount === 0) {
    console.error('No hotels found in DB!');
    return;
  }
  const hotelId = hotelRes.rows[0].id;


  await client.query("SELECT set_config('app.current_hotel_id', $1, false)", [hotelId]);

  const queries = [
    { name: 'conversations', sql: 'SELECT id, hotel_id, status FROM conversations LIMIT 2' },
    { name: 'messages', sql: 'SELECT id, conversation_id, sender_type, LEFT(message, 30) as msg, timestamp FROM messages ORDER BY timestamp DESC LIMIT 4' },
    { name: 'ai_token_logs', sql: 'SELECT id, provider, model_name, prompt_tokens, completion_tokens FROM ai_token_logs LIMIT 2' }
  ];

  for (const q of queries) {
    try {
      const res = await client.query(q.sql);
      console.log(`\nTable: ${q.name}`);
      console.table(res.rows);
    } catch (e) {
      console.error(`Error querying ${q.name}:`, e);
    }
  }

  await client.end();
}
dbVerification();

