import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

// Resolve directory paths in standard ESM/CJS environments
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables manually
function loadEnv() {
  const envPath = path.resolve(__dirname, '../../.env');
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

console.log('\n================================================================');
console.log('             RADHA AI SECURITY TEST SUITE RUNNER                ');
console.log('================================================================\n');

const vulnerabilityPath = path.join(__dirname, 'vulnerability.test.ts');
const websocketPath = path.join(__dirname, 'websocket.test.ts');
const stressPath = path.join(__dirname, 'stress.test.ts');

const runTestFile = (filePath: string) => {
  console.log(`[Suite Start] Executing test runner for: ${path.basename(filePath)}`);
  
  const result = spawnSync('npx', ['-y', 'tsx', `"${filePath}"`], { 
    stdio: 'inherit', 
    shell: true,
    cwd: path.resolve(__dirname, '../..'), // Run in web-app workspace root
    env: { ...process.env, SKIP_ENV_VALIDATION: 'true' }
  });
  
  if (result.status !== 0) {
    console.error(`\n\x1b[31m[ERROR] Security Suite ${path.basename(filePath)} failed with status code ${result.status}\x1b[0m\n`);
    process.exit(result.status || 1);
  }
  
  console.log(`[Suite Finish] Passed successfully.\n`);
};

runTestFile(vulnerabilityPath);
runTestFile(websocketPath);
runTestFile(stressPath);

console.log('================================================================');
console.log('\x1b[32m[SUCCESS] All enterprise security perimeters successfully validated!\x1b[0m');
console.log('================================================================\n');
process.exit(0);
