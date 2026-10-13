import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsDir = path.resolve(__dirname, '..', 'src', 'lib', 'db', 'migrations');

const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql'));

for (const file of files) {
  const filePath = path.join(migrationsDir, file);
  let sql = fs.readFileSync(filePath, 'utf8');
  let original = sql;

  // 1. Fix CREATE INDEX -> CREATE INDEX IF NOT EXISTS
  sql = sql.replace(/CREATE INDEX (?!IF NOT EXISTS )([a-zA-Z0-9_]+) ON/gi, 'CREATE INDEX IF NOT EXISTS $1 ON');

  // 2. Fix policy creation without prior DROP POLICY IF EXISTS
  // Match statements like: CREATE POLICY policy_name ON table_name
  const lines = sql.split('\n');
  const newLines = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = line.match(/^\s*CREATE POLICY\s+([a-zA-Z0-9_]+)\s+ON\s+([a-zA-Z0-9_.]+)/i);
    if (match) {
      const policyName = match[1];
      const tableName = match[2];
      const prevLines = newLines.slice(-3).join('\n');
      if (!prevLines.includes(`DROP POLICY IF EXISTS ${policyName}`)) {
        newLines.push(`DROP POLICY IF EXISTS ${policyName} ON ${tableName};`);
      }
    }
    newLines.push(line);
  }

  sql = newLines.join('\n');

  if (sql !== original) {
    console.log(`Updated ${file}`);
    fs.writeFileSync(filePath, sql, 'utf8');
  }
}

console.log('Migration files sanitized successfully.');
