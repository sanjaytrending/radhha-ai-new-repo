import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    fs.readFileSync(envPath, 'utf8').split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?$/);
      if (match) {
        let v = match[2]?.trim() || '';
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1,-1);
        process.env[match[1]] = v;
      }
    });
  }
}
loadEnv();

const pool = new Pool({ connectionString: process.env.DATABASE_URL! });

async function queryLogs() {
  const client = await pool.connect();
  try {
    console.log('\n--- RECENT AUDIT LOGS ---');
    const auditRes = await client.query('SELECT action, entity_type, metadata, timestamp FROM audit_logs ORDER BY timestamp DESC LIMIT 5');
    console.log(JSON.stringify(auditRes.rows, null, 2));

    console.log('\n--- RECENT SECURITY EVENTS ---');
    const secRes = await client.query('SELECT event_type, severity, ip_address, details, created_at FROM security_events ORDER BY created_at DESC LIMIT 5');
    console.log(JSON.stringify(secRes.rows, null, 2));

    console.log('\n--- RECENT BOOKING STATS ---');
    const bookRes = await client.query('SELECT status, count(*) FROM bookings GROUP BY status');
    console.log(JSON.stringify(bookRes.rows, null, 2));
  } catch (err: any) {
    console.error('Query failed:', err.message);
  } finally {
    client.release();
    await pool.end();
  }
}

queryLogs();
