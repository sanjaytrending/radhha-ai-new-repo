const { Client } = require('pg');

async function main() {
  const connectionString = "postgresql://postgres:password@localhost:5432/radha_ai";
  const client = new Client({ connectionString });
  try {
    await client.connect();
    
    console.log("=== ALL RLS POLICIES ===");
    const res = await client.query("SELECT tablename, policyname, cmd, qual FROM pg_policies");
    console.table(res.rows);

    await client.end();
  } catch (err) {
    console.error("Error:", err);
    try { await client.end(); } catch(e) {}
  }
}

main();
