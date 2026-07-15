import { Client } from 'pg';
import path from 'path';
import fs from 'fs';

function loadEnv() {
  const envFiles = ['.env', '.env.local'];
  for (const envFile of envFiles) {
    const envPath = path.join(process.cwd(), envFile);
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
          process.env[key] = value.trim();
        }
      });
    }
  }
}

loadEnv();

async function run() {
  const connectionString = 'postgresql://postgres:password@localhost:5432/radha_ai';
  let client: Client | null = null;
  try {
    console.log('Attempting connection to 5432...');
    client = new Client({ connectionString });
    await client.connect();
    console.log('Connected to 5432!');
  } catch (err: any) {
    console.error('Failed to connect to 5432. Error:', err.message);
    try {
      const pgbouncerUrl = connectionString.replace(':5432', ':6432');
      console.log('Attempting connection to 6432 using:', pgbouncerUrl);
      client = new Client({ connectionString: pgbouncerUrl });
      await client.connect();
      console.log('Connected to 6432!');
    } catch (err6432: any) {
      console.error('Failed to connect to 6432. Error:', err6432.message);
      process.exit(1);
    }
  }

  console.log('Running ALTER TABLE on security_events...');
  try {
    await client.query(`
      ALTER TABLE security_events DROP CONSTRAINT IF EXISTS security_events_event_type_check;
      ALTER TABLE security_events ADD CONSTRAINT security_events_event_type_check CHECK (event_type IN (
        'failed_login', 'suspicious_login', 'csrf_violation', 
        'invalid_webhook_signature', 'permission_denial', 
        'session_hijack_attempt', 'rate_limit_violation', 
        'api_abuse_detected', 'excessive_file_uploads',
        'session_created', 'session_revoked', 'impersonation_start', 
        'impersonation_end', 'token_refresh', 'cookie_rejected', 'jwt_invalid'
      ));
    `);
    console.log('Success! Table constraints updated successfully.');
  } catch (err: any) {
    console.error('Error executing query:', err.message);
  } finally {
    if (client) {
      await client.end();
    }
  }
}

run();
