/**
 * Rule: Hardcoded Secret / API Key Leak Detection
 * CWE-798 | OWASP A07:2021 (Identification and Authentication Failures)
 */
import type { SecurityRule, Finding } from '../types';
import { extractSnippet, toRelativePath } from '../utils';

const SECRET_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /(?:api[_-]?key|apikey)\s*[:=]\s*['"`](?!process\.env)[A-Za-z0-9_\-]{16,}['"`]/i, label: 'API Key' },
  { pattern: /(?:secret|password|passwd|pwd)\s*[:=]\s*['"`](?!process\.env|<|{|\*)[A-Za-z0-9!@#$%^&*_\-]{8,}['"`]/i, label: 'Secret/Password' },
  { pattern: /sk[-_](?:live|test|proj)[-_][A-Za-z0-9]{20,}/i, label: 'Stripe/OpenAI Secret Key' },
  { pattern: /(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}/i, label: 'GitHub Token' },
  { pattern: /xoxb-[0-9]{10,}-[A-Za-z0-9]{20,}/i, label: 'Slack Bot Token' },
  { pattern: /AIza[A-Za-z0-9_\\-]{35}/i, label: 'Google API Key' },
  { pattern: /AKIA[A-Z0-9]{16}/i, label: 'AWS Access Key' },
  { pattern: /(?:bearer|token)\s+[A-Za-z0-9_\-.]{30,}/i, label: 'Bearer Token' },
  { pattern: /-----BEGIN (?:RSA |EC |DSA )?PRIVATE KEY-----/i, label: 'Private Key' },
];

// Files/patterns that are expected to reference secrets configuration (not actual secrets)
const ALLOWLIST_PATTERNS = [
  /process\.env\./,
  /['"`]\s*sk-proj-\.\.\./,  // Placeholder patterns
  /['"`]\s*your[-_]?.*here/i,
  /\.test\./,               // Test files referencing patterns
  /\.example$/,
];

export const secretLeakRule: SecurityRule = {
  id: 'SECRET_LEAK',
  name: 'Hardcoded Secret Leak',
  description: 'Detects hardcoded API keys, secrets, passwords, and tokens in source code.',
  category: 'Secrets',
  severity: 'critical',
  confidence: 'high',
  cwe: 'CWE-798',
  owasp: 'A07:2021',

  detect(filePath: string, content: string, lines: string[]): Finding[] {
    const findings: Finding[] = [];
    const relPath = toRelativePath(filePath);

    // Skip .env files and config examples
    if (filePath.endsWith('.env') || filePath.endsWith('.env.example') || filePath.endsWith('.env.local')) {
      return findings;
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      
      // Skip comments
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) continue;
      
      // Skip lines referencing process.env (these are reading env vars, not hardcoding)
      if (ALLOWLIST_PATTERNS.some(p => p.test(line))) continue;

      for (const { pattern, label } of SECRET_PATTERNS) {
        if (pattern.test(line)) {
          findings.push({
            ruleId: this.id,
            severity: this.severity,
            confidence: this.confidence,
            category: this.category,
            message: `Hardcoded ${label} detected at ${relPath}:${i + 1}. Secrets must be stored in environment variables.`,
            recommendation: 'Move this secret to an environment variable (e.g., process.env.API_KEY) and add it to .env.local. Never commit secrets to source control.',
            cwe: this.cwe,
            owasp: this.owasp,
            file: relPath,
            line: i + 1,
            snippet: extractSnippet(lines, i),
          });
          break;
        }
      }
    }
    return findings;
  },
};
