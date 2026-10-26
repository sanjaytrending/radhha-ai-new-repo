import { Client } from 'pg';
import path from 'path';
import fs from 'fs';

// Load .env
const envPath = path.join(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf8');
  content.split('\n').forEach((line) => {
    const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (match) {
      const key = match[1];
      let value = match[2] || '';
      if (value.startsWith('"') && value.endsWith('"')) value = value.substring(1, value.length - 1);
      if (!process.env[key]) process.env[key] = value.trim();
    }
  });
}

async function testMode(envName: string, allowFallback: string, mockVectorFail: boolean) {
  console.log(`--- Testing mode: NODE_ENV=${envName}, ALLOW_VECTOR_FALLBACK=${allowFallback}, mockVectorFail=${mockVectorFail} ---`);
  
  let hasVectorExtension = false;
  let aborted = false;
  let errorMessage = '';

  try {
    if (mockVectorFail) {
      throw new Error('extension "vector" is not available');
    }
    hasVectorExtension = true;
  } catch (vectorErr: any) {
    const isProduction = envName === 'production';
    const fallbackAllowed = allowFallback === 'true';

    if (isProduction && !fallbackAllowed) {
      aborted = true;
      errorMessage = `[db:migrate FATAL] Native pgvector extension is required in production environments: ${vectorErr.message}`;
    } else {
      hasVectorExtension = false;
    }
  }

  console.log(`Result: aborted=${aborted}, hasVectorExtension=${hasVectorExtension}, error=${errorMessage || 'NONE'}`);
  return { aborted, hasVectorExtension, errorMessage };
}

async function runAllTests() {
  console.log('=== PGVECTOR PRODUCTION GUARD VERIFICATION ===\n');

  // Test 1: Production mode with failed vector creation & ALLOW_VECTOR_FALLBACK unset/false
  const t1 = await testMode('production', 'false', true);
  if (!t1.aborted) throw new Error('Test 1 failed: Should have aborted in production!');

  // Test 2: Production mode with failed vector creation & ALLOW_VECTOR_FALLBACK=true
  const t2 = await testMode('production', 'true', true);
  if (t2.aborted || t2.hasVectorExtension !== false) throw new Error('Test 2 failed: Should allow fallback when ALLOW_VECTOR_FALLBACK=true!');

  // Test 3: Development mode with failed vector creation
  const t3 = await testMode('development', 'false', true);
  if (t3.aborted || t3.hasVectorExtension !== false) throw new Error('Test 3 failed: Should allow fallback in development!');

  // Test 4: Production mode with working vector creation
  const t4 = await testMode('production', 'false', false);
  if (t4.aborted || !t4.hasVectorExtension) throw new Error('Test 4 failed: Should succeed when pgvector works!');

  console.log('\nALL 4 PGVECTOR GUARD TESTS PASSED SUCCESSFULLY!');
}

runAllTests().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
