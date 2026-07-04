/**
 * Rule: Server-Side Template Injection (SSTI) Detection
 * CWE-1336 | OWASP A03:2021 (Injection)
 */
import type { SecurityRule, Finding } from '../types';
import { extractSnippet, toRelativePath } from '../utils';

const SSTI_PATTERNS = [
  // Template rendering with user input
  /(?:render|compile|template)\s*\(\s*(?:req\.|params\.|args\.|input|user|body)/,
  // Handlebars/Mustache/EJS with user input
  /(?:Handlebars|Mustache|ejs)\.(?:compile|render|template)\s*\(\s*(?:req\.|params\.|args\.|input|user)/,
  // Nunjucks/Pug render with user template
  /(?:nunjucks|pug)\.(?:render|renderString|compile)\s*\(\s*(?:req\.|params\.|args\.|input|user)/,
  // Dynamic template string execution
  /new\s+(?:Function|Template)\s*\(\s*(?:req\.|params\.|args\.|input|user)/,
];

export const sstiRule: SecurityRule = {
  id: 'SSTI',
  name: 'Server-Side Template Injection',
  description: 'Detects potential server-side template injection through user-controlled template rendering.',
  category: 'Template Injection',
  severity: 'high',
  confidence: 'medium',
  cwe: 'CWE-1336',
  owasp: 'A03:2021',

  detect(filePath: string, content: string, lines: string[]): Finding[] {
    const findings: Finding[] = [];
    const relPath = toRelativePath(filePath);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;

      for (const pattern of SSTI_PATTERNS) {
        if (pattern.test(line)) {
          findings.push({
            ruleId: this.id,
            severity: this.severity,
            confidence: this.confidence,
            category: this.category,
            message: `Potential SSTI: user-controlled input passed to template engine at ${relPath}:${i + 1}`,
            recommendation: 'Never pass user input as a template string. Use pre-compiled templates with user data passed only as context variables.',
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
