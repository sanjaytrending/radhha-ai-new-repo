/**
 * Rule: Weak CORS Configuration Detection
 * CWE-942 | OWASP A05:2021 (Security Misconfiguration)
 */
import type { SecurityRule, Finding } from '../types';
import { extractSnippet, toRelativePath } from '../utils';

const CORS_PATTERNS = [
  // Access-Control-Allow-Origin: *
  /['"`]Access-Control-Allow-Origin['"`]\s*[,:]\s*['"`]\*['"`]/i,
  // cors({ origin: '*' })
  /cors\s*\(\s*\{[^}]*origin\s*:\s*['"`]\*['"`]/i,
  // Dynamic origin reflection (reflecting request origin without validation)
  /origin\s*:\s*(?:req\.headers\.origin|request\.headers\.origin|true)/i,
  // Access-Control-Allow-Credentials with wildcard origin
  /['"`]Access-Control-Allow-Credentials['"`]\s*[,:]\s*['"`]true['"`]/i,
];

export const corsRule: SecurityRule = {
  id: 'WEAK_CORS',
  name: 'Weak CORS Configuration',
  description: 'Detects overly permissive CORS policies (wildcard origin, reflected origin, credentials with wildcard).',
  category: 'Misconfiguration',
  severity: 'medium',
  confidence: 'high',
  cwe: 'CWE-942',
  owasp: 'A05:2021',

  detect(filePath: string, content: string, lines: string[]): Finding[] {
    const findings: Finding[] = [];
    const relPath = toRelativePath(filePath);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;

      for (const pattern of CORS_PATTERNS) {
        if (pattern.test(line)) {
          findings.push({
            ruleId: this.id,
            severity: this.severity,
            confidence: this.confidence,
            category: this.category,
            message: `Weak CORS configuration at ${relPath}:${i + 1}. Overly permissive cross-origin policies.`,
            recommendation: 'Specify allowed origins explicitly instead of using wildcard (*). Never reflect the request origin without validation. Do not combine credentials:true with wildcard origins.',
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
