/**
 * Rule: Missing Rate Limiting Detection
 * CWE-770 | OWASP A04:2021 (Insecure Design)
 */
import type { SecurityRule, Finding } from '../types';
import { extractSnippet, toRelativePath } from '../utils';

export const rateLimitRule: SecurityRule = {
  id: 'MISSING_RATE_LIMIT',
  name: 'Missing Rate Limiting',
  description: 'Detects API route handlers that may lack rate limiting protection, enabling brute-force and denial-of-service attacks.',
  category: 'Misconfiguration',
  severity: 'low',
  confidence: 'low',
  cwe: 'CWE-770',
  owasp: 'A04:2021',

  detect(filePath: string, content: string, lines: string[]): Finding[] {
    const findings: Finding[] = [];
    const relPath = toRelativePath(filePath);

    // Only check API route files
    if (!filePath.includes('/api/') || !filePath.endsWith('route.ts')) {
      return findings;
    }

    // Skip internal/webhook routes
    if (filePath.includes('webhook') || filePath.includes('cron') || filePath.includes('health')) {
      return findings;
    }

    // Check for sensitive route patterns that should have rate limiting
    const isSensitive = filePath.includes('/auth/') || 
                        filePath.includes('/login') || 
                        filePath.includes('/password') ||
                        filePath.includes('/payments') ||
                        filePath.includes('/analyze');

    if (!isSensitive) return findings;

    // Check if rate limiting is present
    const hasRateLimiting = content.includes('rateLimit') || 
                            content.includes('rateLimiter') ||
                            content.includes('RateLimiter') ||
                            content.includes('rate_limit') ||
                            content.includes('checkRateLimit');

    if (!hasRateLimiting) {
      // Find the first export function
      for (let i = 0; i < lines.length; i++) {
        if (/export\s+(?:async\s+)?function\s+(?:GET|POST|PUT|DELETE|PATCH)\s*\(/.test(lines[i])) {
          findings.push({
            ruleId: this.id,
            severity: this.severity,
            confidence: this.confidence,
            category: this.category,
            message: `Sensitive API endpoint at ${relPath}:${i + 1} has no rate limiting. Vulnerable to brute-force or abuse.`,
            recommendation: 'Add rate limiting using the RateLimiter from src/lib/security/rate-limiter.ts. Sensitive endpoints (auth, payments) should limit to 5-10 requests per minute per IP.',
            cwe: this.cwe,
            owasp: this.owasp,
            file: relPath,
            line: i + 1,
            snippet: extractSnippet(lines, i),
          });
          break; // one finding per file
        }
      }
    }

    return findings;
  },
};
