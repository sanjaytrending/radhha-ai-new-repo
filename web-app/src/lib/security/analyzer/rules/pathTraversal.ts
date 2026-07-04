/**
 * Rule: Path Traversal Detection
 * CWE-22 | OWASP A01:2021 (Broken Access Control)
 */
import type { SecurityRule, Finding } from '../types';
import { extractSnippet, toRelativePath } from '../utils';

const PATH_TRAVERSAL_PATTERNS = [
  // fs operations with user input
  /(?:readFile|readFileSync|writeFile|writeFileSync|unlink|unlinkSync|createReadStream|createWriteStream|access|accessSync|stat|statSync|readdir|readdirSync)\s*\(\s*(?:req\.|params\.|args\.|input|user|body)/,
  // path.join/resolve with user input (without sanitization)
  /path\.(?:join|resolve)\s*\([^)]*(?:req\.|params\.|args\.|input|user|body)/,
  // Direct file path from request
  /(?:fs|require\('fs'\))\..*\(\s*`[^`]*\$\{(?:req\.|params\.|args\.|input|user)/,
  // Unsanitized .. in path construction
  /['"`].*\.\.\/.*['"`]\s*\+\s*(?:req\.|params\.|args\.|input|user)/,
];

export const pathTraversalRule: SecurityRule = {
  id: 'PATH_TRAVERSAL',
  name: 'Path Traversal',
  description: 'Detects potential path traversal vulnerabilities where user input is used in file system operations.',
  category: 'Path Traversal',
  severity: 'high',
  confidence: 'high',
  cwe: 'CWE-22',
  owasp: 'A01:2021',

  detect(filePath: string, content: string, lines: string[]): Finding[] {
    const findings: Finding[] = [];
    const relPath = toRelativePath(filePath);

    // Skip files that don't use fs
    if (!content.includes('fs') && !content.includes('readFile') && !content.includes('path.join')) {
      return findings;
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('import')) continue;

      for (const pattern of PATH_TRAVERSAL_PATTERNS) {
        if (pattern.test(line)) {
          findings.push({
            ruleId: this.id,
            severity: this.severity,
            confidence: this.confidence,
            category: this.category,
            message: `Potential path traversal: user input used in file system operation at ${relPath}:${i + 1}`,
            recommendation: 'Validate and sanitize file paths. Use path.normalize() then verify the resolved path starts with an allowed base directory. Reject paths containing "..".',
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
