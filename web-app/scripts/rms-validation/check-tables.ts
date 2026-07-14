import { Pool } from 'pg';

async function main() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL || 'postgresql://radha_app:radha_secure_app_pass_2026@127.0.0.1:5432/radha_ai?schema=public'
  });

  try {
    const tables = await pool.query(`
      SELECT table_name FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `);
    console.log('=== All public tables ===');
    tables.rows.forEach((r: any) => console.log(' ', r.table_name));

    const revenueTables = ['revenue_metrics', 'dynamic_pricing_rules', 'competitor_pricing', 'demand_forecasts', 'rate_recommendations',
      'competitor_profiles', 'competitor_room_categories', 'pickup_analysis', 'demand_factors',
      'pricing_rule_schedules', 'revenue_advisor_recommendations', 'revenue_reports',
      'scheduled_reports', 'rms_events', 'inventory_allocations'];
    
    console.log('\n=== Revenue table existence ===');
    for (const t of revenueTables) {
      try {
        const r = await pool.query(`SELECT COUNT(*)::int as cnt FROM "${t}"`);
        console.log(`  ${t}: EXISTS (${r.rows[0].cnt} rows)`);
      } catch {
        console.log(`  ${t}: MISSING`);
      }
    }

  } catch (err) {
    console.error('Error:', err);
  } finally {
    await pool.end();
  }
}

main();
