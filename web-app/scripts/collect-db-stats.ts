import { Client } from 'pg';

async function collectStats() {
  console.log('======================================================');
  console.log('            DATABASE & PGBOUNCER STATISTICS          ');
  console.log('======================================================\n');

  // 1. Query Postgres (Port 5432)
  const pgClient = new Client({ connectionString: 'postgresql://postgres:password@localhost:5432/radha_ai' });
  try {
    await pgClient.connect();
    console.log('--- Postgres standard database stats (port 5432) ---');
    
    // Active connections count
    const connCount = await pgClient.query(`
      SELECT 
        count(*) filter (where state = 'active') as active,
        count(*) filter (where state = 'idle') as idle,
        count(*) filter (where state = 'idle in transaction') as idle_in_trans,
        count(*) as total
      FROM pg_stat_activity
    `);
    console.log('Connection states:');
    console.table(connCount.rows);

    // Queries with wait events
    const waitEvents = await pgClient.query(`
      SELECT wait_event_type, wait_event, count(*) 
      FROM pg_stat_activity 
      WHERE wait_event IS NOT NULL 
      GROUP BY wait_event_type, wait_event
    `);
    console.log('\nWait events count:');
    console.table(waitEvents.rows);

    // Locks count
    const locks = await pgClient.query(`
      SELECT 
        coalesce(relation::regclass::text, 'other') as locked_relation,
        mode, 
        granted, 
        count(*) 
      FROM pg_locks 
      GROUP BY relation, mode, granted 
      LIMIT 10
    `);
    console.log('\nActive Locks (top 10):');
    console.table(locks.rows);

    // Slow query/active queries
    const activeQueries = await pgClient.query(`
      SELECT pid, query_start, now() - query_start as duration, state, query
      FROM pg_stat_activity
      WHERE state != 'idle' AND query NOT LIKE '%pg_stat_activity%'
      ORDER BY duration DESC
      LIMIT 5
    `);
    console.log('\nRunning queries (longest duration):');
    console.table(activeQueries.rows);

    await pgClient.end();
  } catch (err: any) {
    console.error('Postgres stats collection failed:', err.message);
    pgClient.end().catch(() => {});
  }

  // 2. Query PgBouncer Admin console (Port 6433)
  // Connect to pgbouncer administrative database 'pgbouncer' using admin user 'postgres'
  const bouncerClient = new Client({ 
    connectionString: 'postgresql://postgres:password@localhost:6433/pgbouncer' 
  });
  try {
    await bouncerClient.connect();
    console.log('\n--- PgBouncer admin console stats (port 6433) ---');
    
    const showPools = await bouncerClient.query('SHOW POOLS');
    console.log('PgBouncer Pools:');
    console.table(showPools.rows.map(row => ({
      database: row.database,
      user: row.user,
      cl_active: row.cl_active,
      cl_waiting: row.cl_waiting,
      sv_active: row.sv_active,
      sv_idle: row.sv_idle,
      sv_used: row.sv_used,
      sv_tested: row.sv_tested,
      sv_login: row.sv_login,
      maxwait: row.maxwait,
    })));

    const showStats = await bouncerClient.query('SHOW STATS');
    console.log('\nPgBouncer Stats:');
    console.table(showStats.rows.map(row => ({
      database: row.database,
      total_xact_count: row.total_xact_count,
      total_query_count: row.total_query_count,
      total_received: row.total_received,
      total_sent: row.total_sent,
      total_xact_time: row.total_xact_time,
      total_query_time: row.total_query_time,
      total_wait_time: row.total_wait_time,
    })));

    await bouncerClient.end();
  } catch (err: any) {
    console.error('PgBouncer stats collection failed:', err.message);
    bouncerClient.end().catch(() => {});
  }
}

collectStats();
