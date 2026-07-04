/**
 * Rule: Regular Expression Denial of Service (ReDoS) Detection
 * CWE-1333 | OWASP A06:2021 (Vulnerable and Outdated Components)
 */
import type { SecurityRule, Finding } from '../types';
import { extractSnippet, toRelativePath } from '../utils';

// Patterns that indicate potentially catastrophic backtracking
const REDOS_INDICATORS = [
  // Nested quantifiers: (a+)+ or (a*)*
  /\([^)]*[+*][^)]*\)[+*]/,
  // Overlapping alternation with quantifiers: (a|a)+
  /\([^)]*\|[^)]*\)[+*]{1,}/,
  // Nested groups with quantifiers
  /\(\?:[^)]*[+*][^)]*\)[+*]/,
  // Known dangerous patterns from user input in regex
  /new\s+RegExp\s*\(\s*(?:req\.|params\.|args\.|input|user)/,
];

export const redosRule: SecurityRule = {
  id: 'REDOS',
  name: 'Regular Expression Denial of Service',
  description: 'Detects regex patterns with nested quantifiers or user-controlled regex that may cause catastrophic backtracking.',
  category: 'Denial of Service',
  severity: 'medium',
  confidence: 'medium',
  cwe: 'CWE-1333',
  owasp: 'A06:2021',

  detect(filePath: string, content: string, lines: string[]): Finding[] {
    const findings: Finding[] = [];
    const relPath = toRelativePath(filePath);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;

      // Check for new RegExp with user input (always dangerous)
      if (/new\s+RegExp\s*\(\s*(?:req\.|params\.|args\.|input|user)/.test(line)) {
        findings.push({
          ruleId: this.id,
          severity: 'high',
          confidence: 'high',
          category: this.category,
          message: `User-controlled regex pattern at ${relPath}:${i + 1}. This enables ReDoS attacks.`,
          recommendation: 'Never pass user input directly to new RegExp(). Escape special characters with a utility function, or use a fixed regex pattern.',
          cwe: this.cwe,
          owasp: this.owasp,
          file: relPath,
          line: i + 1,
          snippet: extractSnippet(lines, i),
        });
        continue;
      }

      // Check for dangerous regex patterns in regex literals
      const regexLiteralMatch = line.match(/\/([^/]+)\/[gimsuvy]*/g);
      if (regexLiteralMatch) {
        for (const literal of regexLiteralMatch) {
          for (const indicator of REDOS_INDICATORS) {
            if (indicator.test(literal)) {
              findings.push({
                ruleId: this.id,
                severity: this.severity,
                confidence: this.confidence,
                category: this.category,
                message: `Potentially vulnerable regex with nested quantifiers at ${relPath}:${i + 1}. May cause catastrophic backtracking.`,
                recommendation: 'Simplify the regex to avoid nested quantifiers. Use atomic groups or possessive quantifiers where supported. Consider using the re2 library for safe regex execution.',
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
      }
    }
    return findings;
  },
};
