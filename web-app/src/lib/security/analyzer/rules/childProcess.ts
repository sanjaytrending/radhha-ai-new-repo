/**
 * Rule: Command Injection via child_process
 * CWE-78 | OWASP A03:2021 (Injection)
 */
import type { SecurityRule, Finding } from '../types';
import { extractSnippet, toRelativePath } from '../utils';

const CMD_PATTERNS = [
  // exec with string concatenation or template literals containing variables
  /(?:exec|execSync)\s*\(\s*`[^`]*\$\{/,
  /(?:exec|execSync)\s*\([^)]*\+\s*(?:req\.|params\.|args\.|input|user)/,
  // spawn with user input
  /spawn\s*\([^)]*(?:req\.|params\.|args\.|input|user)/,
  // execFile with user input
  /execFile(?:Sync)?\s*\([^)]*(?:req\.|params\.|args\.|input|user)/,
  // Generic exec with any variable (lower confidence, caught separately)
  /\bexec\s*\(\s*(?!['"`](?:git |npm |npx ))/,
];

export const childProcessRule: SecurityRule = {
  id: 'CMD_INJECTION',
  name: 'OS Command Injection',
  description: 'Detects potential OS command injection through child_process.exec, spawn, or execFile with user-controlled input.',
  category: 'OS Command',
  severity: 'critical',
  confidence: 'high',
  cwe: 'CWE-78',
  owasp: 'A03:2021',

  detect(filePath: string, content: string, lines: string[]): Finding[] {
    const findings: Finding[] = [];
    const relPath = toRelativePath(filePath);

    // Only check files that import or use child_process
    if (!content.includes('child_process') && !content.includes('exec(') && !content.includes('execSync(') && !content.includes('spawn(')) {
      return findings;
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('import')) continue;

      for (const pattern of CMD_PATTERNS) {
        if (pattern.test(line)) {
          findings.push({
            ruleId: this.id,
            severity: this.severity,
            confidence: line.includes('req.') || line.includes('input') || line.includes('user') ? 'high' : 'medium',
            category: this.category,
            message: `Potential OS command injection at ${relPath}:${i + 1}. User-controlled input in shell command execution.`,
            recommendation: 'Use execFile() instead of exec() for fixed commands. Never pass user input directly to shell commands. Validate and whitelist allowed inputs.',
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
