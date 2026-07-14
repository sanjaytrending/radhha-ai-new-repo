import { db } from './src/lib/db/client';
async function main() {
  const c = await db.getClient();
  try {
    console.log("--- rate_recommendations columns ---");
    const r = await c.query('SELECT column_name, data_type FROM information_schema.columns WHERE table_name = $1 ORDER BY ordinal_position', ['rate_recommendations']);
    for (const row of r.rows) {
      console.log(row.column_name, row.data_type);
    }
    console.log("--- done ---");
  } finally { c.release(); }
}
main().catch(e => console.error(e.message));
