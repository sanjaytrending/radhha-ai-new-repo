/**
 * Rule: Missing CSRF Protection Detection
 * CWE-352 | OWASP A01:2021 (Broken Access Control)
 */
import type { SecurityRule, Finding } from '../types';
import { extractSnippet, toRelativePath } from '../utils';

export const csrfRule: SecurityRule = {
  id: 'MISSING_CSRF',
  name: 'Missing CSRF Protection',
  description: 'Detects POST/PUT/DELETE API route handlers that may lack CSRF token validation.',
  category: 'Misconfiguration',
  severity: 'medium',
  confidence: 'medium',
  cwe: 'CWE-352',
  owasp: 'A01:2021',

  detect(filePath: string, content: string, lines: string[]): Finding[] {
    const findings: Finding[] = [];
    const relPath = toRelativePath(filePath);

    // Only check API route files
    if (!filePath.includes('/api/') || !filePath.endsWith('route.ts')) {
      return findings;
    }

    // Skip webhook routes (they use their own signature verification)
    if (filePath.includes('webhook')) return findings;

    // Check for exported POST/PUT/DELETE handlers
    const hasMutatingHandler = /export\s+(?:async\s+)?function\s+(?:POST|PUT|DELETE|PATCH)\s*\(/m.test(content);
    if (!hasMutatingHandler) return findings;

    // Check if CSRF validation is present
    const hasCsrfCheck = content.includes('csrf') || 
                          content.includes('x-csrf-token') || 
                          content.includes('verifyCsrfToken') ||
                          content.includes('INTERNAL_API_SECRET') ||
                          content.includes('x-internal-secret');

    if (!hasCsrfCheck) {
      // Find the line of the export function
      for (let i = 0; i < lines.length; i++) {
        if (/export\s+(?:async\s+)?function\s+(?:POST|PUT|DELETE|PATCH)\s*\(/.test(lines[i])) {
          findings.push({
            ruleId: this.id,
            severity: this.severity,
            confidence: this.confidence,
            category: this.category,
            message: `API route handler at ${relPath}:${i + 1} accepts state-changing requests without CSRF token validation.`,
            recommendation: 'Add CSRF token verification using verifyCsrfToken() from src/lib/security/csrf.ts, or ensure the middleware proxy.ts protects this endpoint prefix.',
            cwe: this.cwe,
            owasp: this.owasp,
            file: relPath,
            line: i + 1,
            snippet: extractSnippet(lines, i),
          });
        }
      }
    }

    return findings;
  },
};
