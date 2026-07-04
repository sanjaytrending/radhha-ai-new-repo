/**
 * Rule: JWT Secret Hardcoding Detection
 * CWE-321 | OWASP A02:2021 (Cryptographic Failures)
 */
import type { SecurityRule, Finding } from '../types';
import { extractSnippet, toRelativePath } from '../utils';

const JWT_PATTERNS = [
  // jwt.sign with hardcoded secret string
  /jwt\.sign\s*\([^,]+,\s*['"`][^'"`]{4,}['"`]/i,
  // jwt.verify with hardcoded secret
  /jwt\.verify\s*\([^,]+,\s*['"`][^'"`]{4,}['"`]/i,
  // Hardcoded JWT_SECRET assignment (not from env)
  /(?:JWT_SECRET|JWT_KEY|TOKEN_SECRET)\s*[:=]\s*['"`](?!process\.env)[A-Za-z0-9!@#$%^&*_\-]{8,}['"`]/i,
  // jsonwebtoken sign with literal secret
  /jsonwebtoken.*\.sign\s*\([^)]*['"`][A-Za-z0-9]{8,}['"`]/i,
];

export const jwtSecretsRule: SecurityRule = {
  id: 'JWT_SECRET',
  name: 'Hardcoded JWT Secret',
  description: 'Detects hardcoded JWT signing secrets instead of environment variable references.',
  category: 'Secrets',
  severity: 'critical',
  confidence: 'high',
  cwe: 'CWE-321',
  owasp: 'A02:2021',

  detect(filePath: string, content: string, lines: string[]): Finding[] {
    const findings: Finding[] = [];
    const relPath = toRelativePath(filePath);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;
      if (line.includes('process.env')) continue;

      for (const pattern of JWT_PATTERNS) {
        if (pattern.test(line)) {
          findings.push({
            ruleId: this.id,
            severity: this.severity,
            confidence: this.confidence,
            category: this.category,
            message: `Hardcoded JWT secret detected at ${relPath}:${i + 1}. JWT signing keys must come from environment variables.`,
            recommendation: 'Use process.env.JWT_SECRET or process.env.NEXTAUTH_SECRET instead of hardcoded strings for JWT signing/verification.',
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
