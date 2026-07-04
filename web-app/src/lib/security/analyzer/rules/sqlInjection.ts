/**
 * Rule: SQL Injection Detection
 * CWE-89 | OWASP A03:2021 (Injection)
 */
import type { SecurityRule, Finding } from '../types';
import { extractSnippet, toRelativePath } from '../utils';

const SQLI_PATTERNS = [
  // String concatenation in query calls
  /\.(query|execute|raw)\(\s*['"`].*\$\{/,
  /\.(query|execute|raw)\(\s*['"`].*\+\s*(req\.|params\.|args\.|input|user|body)/,
  /\.(query|execute|raw)\(\s*`[^`]*\$\{(?!(?:hotelId|userId|params\.length|paramIdx|table))/,
  // Direct concatenation with SQL keywords
  /['"`]\s*(?:SELECT|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE)\b.*\+\s*(?:req\.|params\.|args\.|input|user)/i,
  // Template literal SQL with unparameterized user input
  /`\s*(?:SELECT|INSERT|UPDATE|DELETE)\b[^`]*\$\{(?:req\.(?:query|body|params)|args\.|input|userInput)/i,
];

export const sqlInjectionRule: SecurityRule = {
  id: 'SQLI',
  name: 'SQL Injection',
  description: 'Detects potential SQL injection through string concatenation or unparameterized template literals in database queries.',
  category: 'Injection',
  severity: 'critical',
  confidence: 'high',
  cwe: 'CWE-89',
  owasp: 'A03:2021',

  detect(filePath: string, content: string, lines: string[]): Finding[] {
    const findings: Finding[] = [];
    const relPath = toRelativePath(filePath);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const pattern of SQLI_PATTERNS) {
        if (pattern.test(line)) {
          findings.push({
            ruleId: this.id,
            severity: this.severity,
            confidence: this.confidence,
            category: this.category,
            message: `Potential SQL injection: user-controlled input concatenated into SQL query at ${relPath}:${i + 1}`,
            recommendation: 'Use parameterized queries ($1, $2, ...) instead of string concatenation or template literals with user input.',
            cwe: this.cwe,
            owasp: this.owasp,
            file: relPath,
            line: i + 1,
            snippet: extractSnippet(lines, i),
          });
          break; // one finding per line
        }
      }
    }
    return findings;
  },
};
