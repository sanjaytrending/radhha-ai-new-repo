/**
 * Rule: Prototype Pollution Detection
 * CWE-1321 | OWASP A08:2021 (Software and Data Integrity Failures)
 */
import type { SecurityRule, Finding } from '../types';
import { extractSnippet, toRelativePath } from '../utils';

const PROTO_PATTERNS = [
  // Direct __proto__ assignment
  /\.__proto__\s*=/,
  // Object with __proto__ key from user input
  /\[['"`]__proto__['"`]\]\s*=/,
  // constructor.prototype manipulation
  /\.constructor\.prototype\s*[.=]/,
  // Object.assign with unvalidated source
  /Object\.assign\s*\(\s*(?:{}|target|obj)[^)]*(?:req\.|params\.|args\.|input|user|body|JSON\.parse)/,
  // Deep merge / extend with user input (common library vulnerability)
  /(?:deepMerge|deepExtend|merge|extend|assign)\s*\([^)]*(?:req\.|params\.|args\.|input|user|body)/,
  // Bracket notation with user-controlled key
  /\[\s*(?:req\.|params\.|args\.|input|user|key|prop)\s*\]\s*=/,
];

export const prototypePollutionRule: SecurityRule = {
  id: 'PROTO_POLLUTION',
  name: 'Prototype Pollution',
  description: 'Detects potential prototype pollution through __proto__ manipulation, unsafe deep merge, or bracket notation with user-controlled keys.',
  category: 'Prototype Pollution',
  severity: 'medium',
  confidence: 'medium',
  cwe: 'CWE-1321',
  owasp: 'A08:2021',

  detect(filePath: string, content: string, lines: string[]): Finding[] {
    const findings: Finding[] = [];
    const relPath = toRelativePath(filePath);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;

      for (const pattern of PROTO_PATTERNS) {
        if (pattern.test(line)) {
          findings.push({
            ruleId: this.id,
            severity: this.severity,
            confidence: line.includes('__proto__') || line.includes('constructor.prototype') ? 'high' : 'medium',
            category: this.category,
            message: `Potential prototype pollution at ${relPath}:${i + 1}. Object prototype chain may be modified with attacker-controlled data.`,
            recommendation: 'Validate object keys against an allowlist. Use Object.create(null) for dictionaries. Block "__proto__", "constructor", and "prototype" keys from user input.',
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
