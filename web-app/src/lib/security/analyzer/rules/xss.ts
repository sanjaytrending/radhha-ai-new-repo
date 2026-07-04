/**
 * Rule: XSS Sink Detection
 * CWE-79 | OWASP A03:2021 (Injection)
 */
import type { SecurityRule, Finding } from '../types';
import { extractSnippet, toRelativePath } from '../utils';

const XSS_PATTERNS = [
  // innerHTML assignment with user input
  /\.innerHTML\s*=\s*(?!['"`]<)(?:req\.|params\.|args\.|input|user|data|body)/,
  /\.innerHTML\s*=\s*`[^`]*\$\{/,
  // document.write
  /document\.write\s*\(/,
  /document\.writeln\s*\(/,
  // outerHTML assignment
  /\.outerHTML\s*=\s*(?!['"`]<)/,
  // insertAdjacentHTML with user input
  /\.insertAdjacentHTML\s*\([^,]+,\s*(?!['"`]<)(?:req\.|params\.|args\.|input|user|data)/,
  // jQuery html() with user input
  /\.\$?\s*html\s*\(\s*(?!['"`]<)(?:req\.|params\.|args\.|input|user|data|\$\{)/,
];

export const xssRule: SecurityRule = {
  id: 'XSS',
  name: 'Cross-Site Scripting (XSS) Sink',
  description: 'Detects potential XSS vulnerabilities through unsafe DOM manipulation (innerHTML, document.write, etc.).',
  category: 'Cross-Site Scripting',
  severity: 'high',
  confidence: 'medium',
  cwe: 'CWE-79',
  owasp: 'A03:2021',

  detect(filePath: string, content: string, lines: string[]): Finding[] {
    const findings: Finding[] = [];
    const relPath = toRelativePath(filePath);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;

      for (const pattern of XSS_PATTERNS) {
        if (pattern.test(line)) {
          findings.push({
            ruleId: this.id,
            severity: this.severity,
            confidence: this.confidence,
            category: this.category,
            message: `Potential XSS sink detected at ${relPath}:${i + 1}. Unsafe DOM manipulation with potentially user-controlled content.`,
            recommendation: 'Use textContent instead of innerHTML. Use React JSX for rendering (auto-escaped). If raw HTML is necessary, sanitize with DOMPurify first.',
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
