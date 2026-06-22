import fs from 'fs';
import path from 'path';

const IGNORED_DIRS = ['.next', 'node_modules', '.git', 'dist', 'build', 'backup'];
const IGNORED_FILES = ['verify-code-patterns.ts', 'simulate-load.ts', 'recreate-db.ts', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock'];

const TARGET_DIRS = [
  path.join(process.cwd(), 'src'),
  path.join(process.cwd(), '../websocket-server/src')
];

interface Violation {
  file: string;
  line: number;
  content: string;
  rule: string;
}

const violations: Violation[] = [];

// Keywords indicating sensitive parameters in console.log
const SENSITIVE_KEYWORDS = ['secret', 'token', 'password', 'jwt', 'authoptions', 'privatekey', 'credentials', 'hash'];

function scanFile(filePath: string) {
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split('\n');

  lines.forEach((line, index) => {
    const lineNum = index + 1;
    const trimmed = line.trim();

    // Skip empty lines or plain comment lines (unless scanning for TODO)
    if (!trimmed) return;

    // Rule 1: Fallback strings on critical env vars
    // e.g. process.env.NEXTAUTH_SECRET || 'foo'
    const envFallbackRegex = /process\.env\.(NEXTAUTH_SECRET|JWT_SECRET|INTERNAL_API_SECRET|ENCRYPTION_KEY|DATABASE_URL)\s*\|\|\s*['"`]([^'"`]+)['"`]/i;
    if (envFallbackRegex.test(line)) {
      violations.push({
        file: filePath,
        line: lineNum,
        content: trimmed,
        rule: 'Environment variable fallback secret'
      });
    }

    // Rule 2: TODO security markers
    if (trimmed.toLowerCase().includes('todo') && (trimmed.toLowerCase().includes('sec') || trimmed.toLowerCase().includes('auth') || trimmed.toLowerCase().includes('bypass'))) {
      violations.push({
        file: filePath,
        line: lineNum,
        content: trimmed,
        rule: 'TODO Security Marker'
      });
    }

    // Rule 3: Hardcoded localhost credentials / API keys / secrets
    // e.g., secret="...", token="..." (where it contains random strings or matches patterns)
    // Avoid checking test/mock files or dummy mock keys (we want to detect real ones)
    const apiKeysRegex = /(sk-proj-[a-zA-Z0-9]{20,}|AIzaSy[a-zA-Z0-9_-]{20,})/i;
    if (apiKeysRegex.test(line)) {
      violations.push({
        file: filePath,
        line: lineNum,
        content: trimmed,
        rule: 'Hardcoded AI API Key'
      });
    }

    // Rule 4: Hardcoded JWT secrets (look for jwt.sign or verify using hardcoded string literal)
    const jwtHardcodedRegex = /jwt\.(sign|verify)\([^,]+,\s*['"`]([^'"`]{10,})['"`]/i;
    if (jwtHardcodedRegex.test(line)) {
      violations.push({
        file: filePath,
        line: lineNum,
        content: trimmed,
        rule: 'Hardcoded JWT Secret'
      });
    }

    // Rule 5: console.log printing sensitive data
    if (trimmed.includes('console.log') || trimmed.includes('console.warn') || trimmed.includes('console.error')) {
      const containsSensitive = SENSITIVE_KEYWORDS.some(kw => trimmed.toLowerCase().includes(kw));
      // Exclude warning messages or error stack print logs
      const isLoggingSafe = trimmed.includes('err.message') || trimmed.includes('error.message') || trimmed.includes('started') || trimmed.includes('running');
      if (containsSensitive && !isLoggingSafe) {
        violations.push({
          file: filePath,
          line: lineNum,
          content: trimmed,
          rule: 'console.log exposing sensitive info'
        });
      }
    }
  });
}

function scanDir(dirPath: string) {
  if (!fs.existsSync(dirPath)) return;
  const items = fs.readdirSync(dirPath);

  for (const item of items) {
    const fullPath = path.join(dirPath, item);
    const stat = fs.statSync(fullPath);

    if (stat.isDirectory()) {
      if (!IGNORED_DIRS.includes(item)) {
        scanDir(fullPath);
      }
    } else if (stat.isFile()) {
      if (!IGNORED_FILES.includes(item) && /\.(ts|tsx|js|jsx)$/.test(item)) {
        scanFile(fullPath);
      }
    }
  }
}

function runAudit() {
  console.log('\n================================================================');
  console.log('            RADHA AI CODEBASE PATTERN AUDIT SCANNER             ');
  console.log('================================================================\n');

  for (const targetDir of TARGET_DIRS) {
    console.log(`Scanning target directory: ${targetDir}`);
    scanDir(targetDir);
  }

  console.log(`\nScan completed. Found ${violations.length} violations.\n`);

  if (violations.length > 0) {
    violations.forEach((v) => {
      console.log(`\x1b[33m[VIOLATION]\x1b[0m ${v.rule}`);
      console.log(`  File: ${path.relative(process.cwd(), v.file)}:${v.line}`);
      console.log(`  Code: \x1b[90m${v.content}\x1b[0m\n`);
    });
    
    // We exit with code 0 for reporting, but note the violations.
    // In our readiness gate, we must list remaining debt.
  } else {
    console.log('\x1b[32m[PASS] Codebase patterns verification check passed. No security pattern violations found.\x1b[0m\n');
  }
}

runAudit();
