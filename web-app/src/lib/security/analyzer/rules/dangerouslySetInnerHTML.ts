/**
 * Rule: dangerouslySetInnerHTML Usage Detection
 * CWE-79 | OWASP A03:2021 (Injection)
 */
import type { SecurityRule, Finding } from '../types';
import { extractSnippet, toRelativePath } from '../utils';

export const dangerouslySetInnerHTMLRule: SecurityRule = {
  id: 'DANGEROUSHTML',
  name: 'dangerouslySetInnerHTML Usage',
  description: 'Detects usage of React dangerouslySetInnerHTML which bypasses XSS protections.',
  category: 'Cross-Site Scripting',
  severity: 'high',
  confidence: 'high',
  cwe: 'CWE-79',
  owasp: 'A03:2021',

  detect(filePath: string, content: string, lines: string[]): Finding[] {
    const findings: Finding[] = [];
    const relPath = toRelativePath(filePath);

    // Only check TSX/JSX files
    if (!filePath.endsWith('.tsx') && !filePath.endsWith('.jsx')) {
      return findings;
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/dangerouslySetInnerHTML/.test(line)) {
        findings.push({
          ruleId: this.id,
          severity: this.severity,
          confidence: this.confidence,
          category: this.category,
          message: `dangerouslySetInnerHTML used at ${relPath}:${i + 1}. This bypasses React's built-in XSS protections.`,
          recommendation: 'Avoid dangerouslySetInnerHTML. If raw HTML rendering is necessary, sanitize content with DOMPurify before passing it. Prefer React components for rendering dynamic content.',
          cwe: this.cwe,
          owasp: this.owasp,
          file: relPath,
          line: i + 1,
          snippet: extractSnippet(lines, i),
        });
      }
    }
    return findings;
  },
};
