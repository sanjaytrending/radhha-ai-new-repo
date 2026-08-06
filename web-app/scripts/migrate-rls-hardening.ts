/**
 * migrate-rls-hardening.ts
 * 
 * Enables Row Level Security on public.search_log and
 * public.knowledge_document_versions, then creates tenant-isolation
 * policies plus a service-role full-access policy on each table.
 *
 * Safe to run multiple times (all statements are idempotent).
 *
 * Usage:
 *   npx tsx scripts/migrate-rls-hardening.ts
 */

import pg from 'pg';
import fs from 'fs';
import path from 'path';

// ── ENV loader (same pattern as other migration scripts) ─────────────────────
function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    content.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.substring(1, value.length - 1);
        }
        process.env[key] = value;
      }
    });
  }
}

loadEnv();

const DATABASE_URL = process.env.DATABASE_URL
  || process.env.DIRECT_URL
  || process.env.SUPABASE_DB_URL;

if (!DATABASE_URL) {
  console.error('❌ Set DATABASE_URL, DIRECT_URL, or SUPABASE_DB_URL');
  process.exit(1);
}

interface TableRLSConfig {
  table: string;
  tenantPolicy: string;
  servicePolicy: string;
}

const TABLES: TableRLSConfig[] = [
  {
    table: 'search_log',
    tenantPolicy: 'search_log_isolation_policy',
    servicePolicy: 'search_log_service_role_policy',
  },
  {
    table: 'knowledge_document_versions',
    tenantPolicy: 'doc_versions_isolation_policy',
    servicePolicy: 'doc_versions_service_role_policy',
  },
];

async function main() {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();

  console.log('══════════════════════════════════════════════════════════');
  console.log('  RLS Hardening Migration');
  console.log('══════════════════════════════════════════════════════════\n');

  try {
    for (const cfg of TABLES) {
      console.log(`▸ Processing ${cfg.table}...`);

      // 1) Verify the table exists
      const { rows } = await client.query(
        `SELECT 1 FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = $1`,
        [cfg.table],
      );
      if (rows.length === 0) {
        console.log(`  ⏭  Table ${cfg.table} does not exist — skipping.\n`);
        continue;
      }

      // 2) Enable RLS (idempotent — no error if already enabled)
      await client.query(`ALTER TABLE public.${cfg.table} ENABLE ROW LEVEL SECURITY`);
      console.log(`  ✅ RLS enabled on ${cfg.table}`);

      // 3) Force RLS even for table owners (defense-in-depth)
      await client.query(`ALTER TABLE public.${cfg.table} FORCE ROW LEVEL SECURITY`);
      console.log(`  ✅ FORCE RLS enabled on ${cfg.table}`);

      // 4) Tenant isolation policy (uses app.current_hotel_id session var)
      //    DROP + CREATE to ensure the latest definition
      await client.query(`DROP POLICY IF EXISTS "${cfg.tenantPolicy}" ON public.${cfg.table}`);
      await client.query(`
        CREATE POLICY "${cfg.tenantPolicy}" ON public.${cfg.table}
          FOR ALL
          USING (
            hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID
          )
          WITH CHECK (
            hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID
          )
      `);
      console.log(`  ✅ Tenant isolation policy created: ${cfg.tenantPolicy}`);

      // 5) Service-role full access policy
      //    The service_role key bypasses RLS in Supabase, but having an
      //    explicit policy makes the Security Advisor happy and documents
      //    intent.
      await client.query(`DROP POLICY IF EXISTS "${cfg.servicePolicy}" ON public.${cfg.table}`);
      await client.query(`
        CREATE POLICY "${cfg.servicePolicy}" ON public.${cfg.table}
          FOR ALL
          TO service_role
          USING (true)
          WITH CHECK (true)
      `);
      console.log(`  ✅ Service-role policy created: ${cfg.servicePolicy}`);

      console.log();
    }

    // Verification: Query pg_tables to confirm RLS status
    console.log('── Verification ────────────────────────────────────────\n');

    const { rows: verification } = await client.query(`
      SELECT tablename, rowsecurity
      FROM pg_tables
      WHERE schemaname = 'public'
        AND tablename IN ('search_log', 'knowledge_document_versions')
      ORDER BY tablename
    `);

    for (const row of verification) {
      const status = row.rowsecurity ? '🔒 RLS ON' : '⚠️  RLS OFF';
      console.log(`  ${row.tablename}: ${status}`);
    }

    console.log('\n══════════════════════════════════════════════════════════');
    console.log('  ✅ RLS Hardening Complete');
    console.log('══════════════════════════════════════════════════════════\n');

  } catch (err: any) {
    console.error('\n❌ Migration failed:', err.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

main();
