/**
 * Rule: eval() and new Function() Usage Detection
 * CWE-95 | OWASP A03:2021 (Injection)
 */
import type { SecurityRule, Finding } from '../types';
import { extractSnippet, toRelativePath } from '../utils';

const EVAL_PATTERNS = [
  // Direct eval() usage
  /\beval\s*\(/,
  // new Function() with dynamic input
  /new\s+Function\s*\(/,
  // setTimeout/setInterval with string argument (implicit eval)
  /(?:setTimeout|setInterval)\s*\(\s*['"`]/,
];

export const evalUsageRule: SecurityRule = {
  id: 'EVAL',
  name: 'Dangerous eval() or new Function() Usage',
  description: 'Detects usage of eval(), new Function(), or string-based setTimeout/setInterval which can execute arbitrary code.',
  category: 'Code Injection',
  severity: 'critical',
  confidence: 'high',
  cwe: 'CWE-95',
  owasp: 'A03:2021',

  detect(filePath: string, content: string, lines: string[]): Finding[] {
    const findings: Finding[] = [];
    const relPath = toRelativePath(filePath);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;

      for (const pattern of EVAL_PATTERNS) {
        if (pattern.test(line)) {
          findings.push({
            ruleId: this.id,
            severity: this.severity,
            confidence: this.confidence,
            category: this.category,
            message: `Dangerous code execution function detected at ${relPath}:${i + 1}. eval() and new Function() can execute arbitrary code.`,
            recommendation: 'Remove eval() and new Function(). Use JSON.parse() for data parsing, or structured alternatives. Never pass user input to code execution functions.',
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
