/* eslint-disable @typescript-eslint/no-explicit-any, prefer-const, @typescript-eslint/no-unused-vars */
import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';

// Load environment variables manually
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

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('\x1b[31m[Error] DATABASE_URL is not set in environment.\x1b[0m');
  process.exit(1);
}

const pool = new Pool({ connectionString });

async function verifyDatabaseSecurity() {
  const client = await pool.connect();
  let overallFailed = false;

  console.log('\n================================================================');
  console.log('         RADHA AI DATABASE SECURITY VERIFICATION UTILITY         ');
  console.log('================================================================\n');

  try {
    // 1. Check Row-Level Security (RLS) status
    console.log('--- 1. ROW-LEVEL SECURITY (RLS) STATUS ---');
    const rlsQuery = `
      SELECT tablename, rowsecurity 
      FROM pg_tables 
      WHERE schemaname = 'public' 
        AND tablename IN ('user_sessions', 'security_events', 'rate_limits', 'audit_logs', 'whatsapp_webhook_replay', 'bookings', 'rooms', 'room_blocks')
    `;
    const rlsRes = await client.query(rlsQuery);
    
    if (rlsRes.rows.length === 0) {
      console.log('\x1b[33m[WARNING] None of the targeted RLS tables found. Database might be uninitialized.\x1b[0m');
    } else {
      rlsRes.rows.forEach((row) => {
        if (row.rowsecurity) {
          console.log(`\x1b[32m[PASS] RLS is active on: ${row.tablename}\x1b[0m`);
        } else {
          console.log(`\x1b[31m[FAIL] RLS IS DISABLED ON: ${row.tablename}\x1b[0m`);
          console.log(`  -> Remediation: ALTER TABLE ${row.tablename} ENABLE ROW LEVEL SECURITY;`);
          overallFailed = true;
        }
      });
    }
    console.log('');

    // 2. Verify Isolation Policies
    console.log('--- 2. TENANT ISOLATION POLICIES ---');
    const policiesQuery = `
      SELECT tablename, policyname 
      FROM pg_policies 
      WHERE schemaname = 'public'
    `;
    const policiesRes = await client.query(policiesQuery);
    const policyMap = new Map<string, string[]>();
    policiesRes.rows.forEach((p) => {
      const list = policyMap.get(p.tablename) || [];
      list.push(p.policyname);
      policyMap.set(p.tablename, list);
    });

    const expectedPolicyTables = ['user_sessions', 'security_events', 'rate_limits', 'audit_logs', 'whatsapp_webhook_replay'];
    expectedPolicyTables.forEach((table) => {
      const policies = policyMap.get(table) || [];
      if (policies.length > 0) {
        console.log(`\x1b[32m[PASS] ${table} isolation policies verified: [${policies.join(', ')}]\x1b[0m`);
      } else {
        console.log(`\x1b[31m[FAIL] MISSING ISOLATION POLICY ON: ${table}\x1b[0m`);
        console.log(`  -> Remediation: Defer to migrations DDL file to apply tenant isolation logic.`);
        overallFailed = true;
      }
    });
    console.log('');

    // 3. Verify Missing Indexes
    console.log('--- 3. DATABASE SECURITY CRITICAL INDEXES ---');
    const indexesQuery = `
      SELECT indexname, tablename 
      FROM pg_indexes 
      WHERE schemaname = 'public'
    `;
    const indexRes = await client.query(indexesQuery);
    const indexNames = indexRes.rows.map((row) => row.indexname);

    const requiredIndexes = [
      { name: 'idx_user_sessions_lookup', table: 'user_sessions', rem: 'CREATE INDEX idx_user_sessions_lookup ON user_sessions(session_token_hash);' },
      { name: 'idx_user_sessions_hotel', table: 'user_sessions', rem: 'CREATE INDEX idx_user_sessions_hotel ON user_sessions(hotel_id);' },
      { name: 'idx_security_events_hotel_severity', table: 'security_events', rem: 'CREATE INDEX idx_security_events_hotel_severity ON security_events(hotel_id, severity);' },
      { name: 'idx_audit_logs_hotel_time', table: 'audit_logs', rem: 'CREATE INDEX idx_audit_logs_hotel_time ON audit_logs(hotel_id, timestamp DESC);' }
    ];

    requiredIndexes.forEach((idx) => {
      if (indexNames.includes(idx.name)) {
        console.log(`\x1b[32m[PASS] Index present: ${idx.name} on ${idx.table}\x1b[0m`);
      } else {
        console.log(`\x1b[33m[WARNING] Missing index: ${idx.name} on ${idx.table}\x1b[0m`);
        console.log(`  -> Remediation: ${idx.rem}`);
      }
    });
    console.log('');

    // 4. Verify Constraints Check
    console.log('--- 4. DATA INTEGRITY CHECK CONSTRAINTS ---');
    const checkQuery = `
      SELECT conname, pg_get_constraintdef(c.oid) as def
      FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE n.nspname = 'public' AND c.contype = 'c'
    `;
    const checkRes = await client.query(checkQuery);
    const defs = checkRes.rows.map((row) => row.def.toLowerCase());

    const checks = [
      { name: 'severity check', pattern: 'severity', rem: "ALTER TABLE security_events ADD CONSTRAINT check_severity CHECK (severity IN ('low', 'medium', 'high', 'critical'));" },
      { name: 'event_type check', pattern: 'event_type', rem: "ALTER TABLE security_events ADD CONSTRAINT check_event_type CHECK (event_type IN ('failed_login', 'suspicious_login', 'csrf_violation', ...));" }
    ];

    checks.forEach((chk) => {
      const found = defs.some((d) => d.includes(chk.pattern));
      if (found) {
        console.log(`\x1b[32m[PASS] Check constraint verified for: ${chk.name}\x1b[0m`);
      } else {
        console.log(`\x1b[33m[WARNING] Missing constraint for: ${chk.name}\x1b[0m`);
        console.log(`  -> Remediation: ${chk.rem}`);
      }
    });
    console.log('\n================================================================');

    if (overallFailed) {
      console.log('\x1b[31mRESULT: FAIL - Security posture vulnerabilities detected.\x1b[0m');
      console.log('Please execute the recommended remediation commands.\n');
      process.exit(1);
    } else {
      console.log('\x1b[32mRESULT: PASS - All database security perimeters are verified.\x1b[0m\n');
      process.exit(0);
    }
  } catch (err: any) {
    console.error('\n\x1b[31m[ERROR] Database validation execution error:\x1b[0m', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

verifyDatabaseSecurity();
