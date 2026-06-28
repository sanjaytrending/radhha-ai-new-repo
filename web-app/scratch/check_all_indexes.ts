import { Pool } from 'pg';
import * as fs from 'fs';
import * as path from 'path';

function loadEnv() {
  const content = fs.readFileSync(path.join(__dirname, '../.env'), 'utf8');
  content.split('\n').forEach(line => {
    const m = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (m) {
      let v = m[2] || '';
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      process.env[m[1]] = v;
    }
  });
}
loadEnv();

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function run() {
  const client = await pool.connect();
  try {
    const res = await client.query(`
      SELECT
        t.relname as table_name,
        i.relname as index_name,
        a.attname as column_name,
        ix.indisunique as is_unique,
        ix.indisprimary as is_primary
      FROM
        pg_class t,
        pg_class i,
        pg_index ix,
        pg_attribute a,
        pg_namespace n
      WHERE
        t.oid = ix.indrelid
        and i.oid = ix.indexrelid
        and a.attrelid = t.oid
        and a.attnum = ANY(ix.indkey)
        and t.relnamespace = n.oid
        and n.nspname = 'public'
        and t.relkind = 'r'
      ORDER BY
        t.relname,
        i.relname
    `);
    
    console.log('=== DATABASE INDEXES ===');
    const indexColumns: Record<string, string[]> = {};
    res.rows.forEach((r: any) => {
      const key = `${r.table_name}.${r.index_name} (unique=${r.is_unique}, primary=${r.is_primary})`;
      indexColumns[key] = indexColumns[key] || [];
      indexColumns[key].push(r.column_name);
    });

    for (const [key, cols] of Object.entries(indexColumns)) {
      console.log(`${key.padEnd(70)} : [${cols.join(', ')}]`);
    }

  } finally {
    client.release();
    await pool.end();
  }
}

run().catch(e => { console.error(e); pool.end(); });
