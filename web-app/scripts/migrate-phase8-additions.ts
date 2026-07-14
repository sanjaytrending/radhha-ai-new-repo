import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';

// Parse .env manually if running via CLI without Next.js environment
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
  console.error('[Migration Error] DATABASE_URL is not set.');
  process.exit(1);
}

if (connectionString.includes('localhost') || connectionString.includes('127.0.0.1')) {
  console.log('Connecting as postgres superuser for local migration...');
  connectionString = 'postgresql://postgres:password@localhost:5432/radha_ai';
}

const pool = new Pool({ connectionString });

async function runMigration() {
  const client = await pool.connect();
  try {
    console.log('[Migration Start] Applying Phase 8 DDL additions...');
    await client.query('BEGIN');

    // 1. Update messages.delivery_status CHECK constraint
    console.log('1. Updating messages table delivery_status constraint...');
    // Drop constraint if it exists
    await client.query(`
      ALTER TABLE messages 
      DROP CONSTRAINT IF EXISTS messages_delivery_status_check
    `);
    // Re-create constraint containing 'queued'
    await client.query(`
      ALTER TABLE messages 
      ADD CONSTRAINT messages_delivery_status_check 
      CHECK (delivery_status IN ('queued', 'sent', 'delivered', 'read', 'failed'))
    `);

    // 2. Add encrypted access_token column to whatsapp_accounts
    console.log('2. Adding access_token to whatsapp_accounts...');
    await client.query(`
      ALTER TABLE whatsapp_accounts 
      ADD COLUMN IF NOT EXISTS access_token TEXT
    `);

    // 3. Create whatsapp_message_costs table
    console.log('3. Creating whatsapp_message_costs table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS whatsapp_message_costs (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
          conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
          message_id UUID REFERENCES messages(id) ON DELETE SET NULL,
          message_type VARCHAR(50) NOT NULL CHECK (message_type IN ('text', 'template', 'media', 'audio')),
          direction VARCHAR(50) NOT NULL CHECK (direction IN ('inbound', 'outbound')),
          category VARCHAR(50) NOT NULL CHECK (category IN ('marketing', 'utility', 'authentication', 'service')),
          cost DECIMAL(10, 4) NOT NULL CHECK (cost >= 0.0000),
          timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
      )
    `);

    // 4. Create whatsapp_rate_limits table
    console.log('4. Creating whatsapp_rate_limits table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS whatsapp_rate_limits (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          rate_key VARCHAR(255) UNIQUE NOT NULL,
          request_timestamps JSONB NOT NULL DEFAULT '[]'::jsonb,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
      )
    `);

    // 5. Create background_jobs table
    console.log('5. Creating background_jobs table...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS background_jobs (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
          job_type VARCHAR(50) NOT NULL CHECK (job_type IN ('media_processing', 'virus_scanning', 'voice_transcription', 'template_sync')),
          status VARCHAR(50) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
          payload JSONB NOT NULL DEFAULT '{}'::jsonb,
          error TEXT,
          attempts INTEGER NOT NULL DEFAULT 0,
          max_attempts INTEGER NOT NULL DEFAULT 3,
          run_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
      )
    `);

    // 6. Create indexes for the new tables
    console.log('6. Creating indexes...');
    await client.query('CREATE INDEX IF NOT EXISTS idx_whatsapp_message_costs_hotel ON whatsapp_message_costs(hotel_id)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_background_jobs_hotel ON background_jobs(hotel_id)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_background_jobs_status ON background_jobs(status)');

    // 7. Enable RLS on new tables
    console.log('7. Configuring Row-Level Security (RLS)...');
    await client.query('ALTER TABLE whatsapp_message_costs ENABLE ROW LEVEL SECURITY');
    await client.query('ALTER TABLE background_jobs ENABLE ROW LEVEL SECURITY');

    // Create RLS isolation policies
    await client.query('DROP POLICY IF EXISTS whatsapp_message_costs_isolation_policy ON whatsapp_message_costs');
    await client.query(`
      CREATE POLICY whatsapp_message_costs_isolation_policy ON whatsapp_message_costs
      FOR ALL
      USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID)
    `);

    await client.query('DROP POLICY IF EXISTS background_jobs_isolation_policy ON background_jobs');
    await client.query(`
      CREATE POLICY background_jobs_isolation_policy ON background_jobs
      FOR ALL
      USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID)
    `);

    // 8. Ensure password_changed_at exists on users table
    console.log('8. Ensuring password_changed_at column exists on users table...');
    await client.query(`
      ALTER TABLE users 
      ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
    `);

    await client.query('COMMIT');
    console.log('[Migration Completed] Successfully applied all updates.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Migration Failed] Error executing DDL commands:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigration();
