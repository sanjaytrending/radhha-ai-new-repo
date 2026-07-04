/**
 * Rule: Weak Cryptography Detection
 * CWE-327 | OWASP A02:2021 (Cryptographic Failures)
 */
import type { SecurityRule, Finding } from '../types';
import { extractSnippet, toRelativePath } from '../utils';

const WEAK_CRYPTO_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /createHash\s*\(\s*['"`](?:md5|sha1|md4|ripemd160)['"`]\s*\)/, label: 'Weak hash algorithm' },
  { pattern: /createCipher\s*\(\s*['"`](?:des|rc4|rc2|blowfish)/, label: 'Weak cipher algorithm' },
  { pattern: /createCipheriv\s*\(\s*['"`](?:des|rc4|rc2|aes-128-ecb|aes-256-ecb)/, label: 'Weak cipher mode (ECB)' },
  { pattern: /Math\.random\s*\(\s*\)/, label: 'Math.random() for security (non-CSPRNG)' },
  { pattern: /crypto\.pseudoRandomBytes/, label: 'Non-cryptographic random bytes' },
];

export const weakCryptoRule: SecurityRule = {
  id: 'WEAK_CRYPTO',
  name: 'Weak Cryptography',
  description: 'Detects usage of weak hash algorithms (MD5, SHA1), weak ciphers (DES, RC4), ECB mode, or Math.random() for security-sensitive operations.',
  category: 'Cryptography',
  severity: 'medium',
  confidence: 'high',
  cwe: 'CWE-327',
  owasp: 'A02:2021',

  detect(filePath: string, content: string, lines: string[]): Finding[] {
    const findings: Finding[] = [];
    const relPath = toRelativePath(filePath);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;

      for (const { pattern, label } of WEAK_CRYPTO_PATTERNS) {
        if (pattern.test(line)) {
          // Math.random() only flagged in security-relevant contexts
          if (label.includes('Math.random')) {
            const context = lines.slice(Math.max(0, i - 5), i + 5).join(' ').toLowerCase();
            if (!context.includes('token') && !context.includes('secret') && !context.includes('password') && !context.includes('key') && !context.includes('session') && !context.includes('random') && !context.includes('nonce')) {
              continue; // Skip Math.random in non-security contexts
            }
          }

          findings.push({
            ruleId: this.id,
            severity: this.severity,
            confidence: this.confidence,
            category: this.category,
            message: `${label} detected at ${relPath}:${i + 1}. Use cryptographically secure alternatives.`,
            recommendation: 'Use SHA-256+ for hashing, AES-256-GCM for encryption, and crypto.randomBytes() / crypto.getRandomValues() for random generation. Avoid MD5, SHA1, DES, RC4, ECB mode, and Math.random().',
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
