/**
 * Security Analyzer — Engine Unit Tests
 * 
 * Validates all rules detect their target patterns and suppressions work correctly.
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

// Import individual rules for isolated testing
import { sqlInjectionRule } from './rules/sqlInjection';
import { evalUsageRule } from './rules/evalUsage';
import { secretLeakRule } from './rules/secretLeak';
import { childProcessRule } from './rules/childProcess';
import { prototypePollutionRule } from './rules/prototypePollution';

// Import suppression utilities
import { isFileIgnored, isLineSuppressed } from './utils';

const FIXTURES_DIR = path.join(__dirname, '__test_fixtures__');

function loadFixture(name: string) {
  const filePath = path.join(FIXTURES_DIR, name);
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split('\n');
  return { filePath: filePath.replace(/\\/g, '/'), content, lines };
}

describe('Security Analyzer Rules', () => {
  describe('SQL Injection Rule', () => {
    it('should detect SQL concatenation in vulnerable.ts', () => {
      const { filePath, content, lines } = loadFixture('vulnerable.ts');
      const findings = sqlInjectionRule.detect(filePath, content, lines);
      
      expect(findings.length).toBeGreaterThanOrEqual(1);
      
      // Should find the unsuppressed SQLI
      const unsuppressedFinding = findings.find(
        f => f.snippet.includes('SELECT * FROM users WHERE id=')
      );
      expect(unsuppressedFinding).toBeDefined();
      expect(unsuppressedFinding!.ruleId).toBe('SQLI');
      expect(unsuppressedFinding!.severity).toBe('critical');
      expect(unsuppressedFinding!.cwe).toBe('CWE-89');
    });
  });

  describe('eval() Usage Rule', () => {
    it('should detect eval() in vulnerable.ts', () => {
      const { filePath, content, lines } = loadFixture('vulnerable.ts');
      const findings = evalUsageRule.detect(filePath, content, lines);
      
      expect(findings.length).toBeGreaterThanOrEqual(1);
      
      const evalFinding = findings.find(f => f.snippet.includes('eval(userInput)'));
      expect(evalFinding).toBeDefined();
      expect(evalFinding!.ruleId).toBe('EVAL');
      expect(evalFinding!.severity).toBe('critical');
      expect(evalFinding!.cwe).toBe('CWE-95');
    });
  });

  describe('Secret Leak Rule', () => {
    it('should detect hardcoded secrets in vulnerable.ts', () => {
      const { filePath, content, lines } = loadFixture('vulnerable.ts');
      const findings = secretLeakRule.detect(filePath, content, lines);
      
      expect(findings.length).toBeGreaterThanOrEqual(1);
      
      const secretFinding = findings.find(f => f.snippet.includes('sk-live'));
      expect(secretFinding).toBeDefined();
      expect(secretFinding!.ruleId).toBe('SECRET_LEAK');
      expect(secretFinding!.severity).toBe('critical');
      expect(secretFinding!.cwe).toBe('CWE-798');
    });
  });

  describe('Command Injection Rule', () => {
    it('should detect child_process.exec in vulnerable.ts', () => {
      const { filePath, content, lines } = loadFixture('vulnerable.ts');
      const findings = childProcessRule.detect(filePath, content, lines);
      
      expect(findings.length).toBeGreaterThanOrEqual(1);
      
      const cmdFinding = findings.find(f => f.ruleId === 'CMD_INJECTION');
      expect(cmdFinding).toBeDefined();
      expect(cmdFinding!.severity).toBe('critical');
      expect(cmdFinding!.cwe).toBe('CWE-78');
    });
  });

  describe('Prototype Pollution Rule', () => {
    it('should detect __proto__ assignment in vulnerable.ts', () => {
      const { filePath, content, lines } = loadFixture('vulnerable.ts');
      const findings = prototypePollutionRule.detect(filePath, content, lines);
      
      expect(findings.length).toBeGreaterThanOrEqual(1);
      
      const protoFinding = findings.find(f => f.snippet.includes('__proto__'));
      expect(protoFinding).toBeDefined();
      expect(protoFinding!.ruleId).toBe('PROTO_POLLUTION');
      expect(protoFinding!.cwe).toBe('CWE-1321');
    });
  });
});

describe('Suppression System', () => {
  describe('File-level suppression', () => {
    it('should detect // radha-ignore-file and skip the file', () => {
      const { lines } = loadFixture('suppressed.ts');
      expect(isFileIgnored(lines)).toBe(true);
    });

    it('should NOT mark vulnerable.ts as ignored', () => {
      const { lines } = loadFixture('vulnerable.ts');
      expect(isFileIgnored(lines)).toBe(false);
    });
  });

  describe('Line-level suppression', () => {
    it('should suppress SQLI finding preceded by // radha-ignore-next-line SQLI', () => {
      const { lines } = loadFixture('vulnerable.ts');
      
      // Find the line with the suppressed SQL query
      const suppressedLineIndex = lines.findIndex(l => l.includes('SELECT * FROM accounts'));
      expect(suppressedLineIndex).toBeGreaterThan(0);
      
      expect(isLineSuppressed(lines, suppressedLineIndex, 'SQLI')).toBe(true);
    });

    it('should NOT suppress SQLI finding without preceding comment', () => {
      const { lines } = loadFixture('vulnerable.ts');
      
      // Find the unsuppressed SQL query
      const unsuppressedLineIndex = lines.findIndex(l => l.includes('SELECT * FROM users WHERE id='));
      expect(unsuppressedLineIndex).toBeGreaterThan(0);
      
      expect(isLineSuppressed(lines, unsuppressedLineIndex, 'SQLI')).toBe(false);
    });
  });
});
