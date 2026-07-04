/**
 * Rule: NoSQL Injection Detection
 * CWE-943 | OWASP A03:2021 (Injection)
 */
import type { SecurityRule, Finding } from '../types';
import { extractSnippet, toRelativePath } from '../utils';

const NOSQLI_PATTERNS = [
  // MongoDB-style injection patterns
  /\.\s*(?:find|findOne|findOneAndUpdate|updateOne|updateMany|deleteOne|deleteMany|aggregate)\s*\(\s*\{[^}]*\$\{/,
  /\$(?:where|regex|gt|gte|lt|lte|ne|in|nin|or|and|not|nor|exists|type|expr)\s*:\s*(?:req\.|params\.|args\.|input|user)/,
  // Unvalidated input in NoSQL query objects
  /(?:collection|model|db)\s*\.\s*(?:find|update|delete|remove)\s*\([^)]*(?:req\.body|req\.query|req\.params)/,
];

export const noSqlInjectionRule: SecurityRule = {
  id: 'NOSQLI',
  name: 'NoSQL Injection',
  description: 'Detects potential NoSQL injection through unvalidated user input in database query objects.',
  category: 'Injection',
  severity: 'high',
  confidence: 'medium',
  cwe: 'CWE-943',
  owasp: 'A03:2021',

  detect(filePath: string, content: string, lines: string[]): Finding[] {
    const findings: Finding[] = [];
    const relPath = toRelativePath(filePath);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const pattern of NOSQLI_PATTERNS) {
        if (pattern.test(line)) {
          findings.push({
            ruleId: this.id,
            severity: this.severity,
            confidence: this.confidence,
            category: this.category,
            message: `Potential NoSQL injection: unvalidated input used in database query at ${relPath}:${i + 1}`,
            recommendation: 'Validate and sanitize all user input before passing to database query objects. Use schema validation (e.g., Zod) on request inputs.',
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
