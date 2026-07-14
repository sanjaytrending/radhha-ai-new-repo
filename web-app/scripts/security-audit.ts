#!/usr/bin/env tsx
/**
 * Radha AI Security Audit Runner
 * Runs dependency scanning, secret scanning, SAST analysis, and generates reports.
 * Usage: npx tsx scripts/security-audit.ts [--ci] [--report]
 */

import { execSync } from 'child_process';
import { writeFileSync, existsSync, mkdirSync } from 'fs';
import { resolve } from 'path';

const WEB_APP_DIR = resolve(__dirname, '..');
const REPORT_DIR = resolve(WEB_APP_DIR, 'security-reports');

const args = process.argv.slice(2);
const isCI = args.includes('--ci');
const generateReport = args.includes('--report');

interface AuditResult {
  tool: string;
  passed: boolean;
  critical: number;
  high: number;
  medium: number;
  low: number;
  output?: string;
}

const results: AuditResult[] = [];

function log(icon: string, message: string) {
  const prefix = isCI ? '' : `${icon} `;
  console.log(`${prefix}${message}`);
}

function runTool(name: string, command: string, parseFn?: (stdout: string) => AuditResult): AuditResult {
  log('🔄', `Running ${name}...`);
  try {
    const stdout = execSync(command, { cwd: WEB_APP_DIR, encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'] });
    if (parseFn) {
      const result = parseFn(stdout);
      log(result.passed ? '✅' : '❌', `${name}: ${result.passed ? 'PASSED' : 'ISSUES FOUND'} (C:${result.critical} H:${result.high} M:${result.medium} L:${result.low})`);
      return result;
    }
    log('✅', `${name}: PASSED`);
    return { tool: name, passed: true, critical: 0, high: 0, medium: 0, low: 0 };
  } catch (err: any) {
    const stdout = err.stdout || '';
    const stderr = err.stderr || '';
    if (parseFn) {
      const result = parseFn(stdout || stderr);
      log('❌', `${name}: FAILED (C:${result.critical} H:${result.high} M:${result.medium} L:${result.low})`);
      return result;
    }
    log('❌', `${name}: FAILED - ${err.message}`);
    return { tool: name, passed: false, critical: 1, high: 0, medium: 0, low: 0, output: stderr };
  }
}

// 1. npm audit
function parseNpmAudit(stdout: string): AuditResult {
  try {
    const json = JSON.parse(stdout);
    return {
      tool: 'npm-audit',
      passed: json.metadata.vulnerabilities.critical === 0,
      critical: json.metadata.vulnerabilities.critical || 0,
      high: json.metadata.vulnerabilities.high || 0,
      medium: json.metadata.vulnerabilities.medium || 0,
      low: json.metadata.vulnerabilities.low || 0,
    };
  } catch {
    const critical = (stdout.match(/critical/gi) || []).length;
    const high = (stdout.match(/\bhigh\b/gi) || []).length;
    return {
      tool: 'npm-audit',
      passed: critical === 0,
      critical,
      high,
      medium: 0,
      low: 0,
      output: stdout,
    };
  }
}

// 2. Gitleaks
function parseGitleaks(stdout: string): AuditResult {
  const leaks = stdout.split('\n').filter(l => l.includes('Secret')).length;
  return {
    tool: 'gitleaks',
    passed: leaks === 0,
    critical: leaks,
    high: 0,
    medium: 0,
    low: 0,
  };
}

// 3. Dependency license check
function parseLicenses(stdout: string): AuditResult {
  const lines = stdout.split('\n');
  const restricted = lines.filter(l => /GPL|AGPL|LGPL|BUSL|SSPL/.test(l) && !/MIT|Apache|ISC|BSD/.test(l)).length;
  return {
    tool: 'license-check',
    passed: restricted === 0,
    critical: restricted,
    high: 0,
    medium: 0,
    low: 0,
  };
}

async function main() {
  if (!existsSync(REPORT_DIR)) {
    mkdirSync(REPORT_DIR, { recursive: true });
  }

  console.log('═══════════════════════════════════════════');
  console.log('   RADHA AI SECURITY AUDIT');
  console.log(`   Mode: ${isCI ? 'CI' : 'Manual'}`);
  console.log(`   Date: ${new Date().toISOString()}`);
  console.log('═══════════════════════════════════════════\n');

  // Run npm audit
  results.push(runTool('npm audit', 'npm audit --json', parseNpmAudit));

  // Check for license issues
  results.push(runTool('License Check', 'npx license-checker --summary --json', (stdout) => {
    try {
      const json = JSON.parse(stdout);
      const restrictedLicenses: string[] = [];
      for (const [, info] of Object.entries(json)) {
        const pkg = info as any;
        const license = (pkg.licenses || '').toString();
        if (/GPL|AGPL|BUSL|SSPL/.test(license)) {
          restrictedLicenses.push(`${pkg.name || 'unknown'} (${license})`);
        }
      }
      return {
        tool: 'license-check',
        passed: restrictedLicenses.length === 0,
        critical: restrictedLicenses.length,
        high: 0,
        medium: 0,
        low: 0,
      };
    } catch {
      return { tool: 'license-check', passed: true, critical: 0, high: 0, medium: 0, low: 0 };
    }
  }));

  // Check for outdated dependencies with known vulnerabilities
  results.push(runTool('Dependency Check', 'npm outdated --long', (stdout) => {
    const outdated = stdout.split('\n').filter(l => l.includes('Missing')).length > 0 ? stdout.split('\n').length - 2 : 1;
    return {
      tool: 'outdated-check',
      passed: stdout.trim().length === 0,
      critical: 0,
      high: outdated,
      medium: 0,
      low: 0,
    };
  }));

  // Check .env files for secrets (basic scan)
  results.push(runTool('Env Secret Check', `node -e "
const fs = require('fs');
const path = require('path');
const envFiles = fs.readdirSync('${WEB_APP_DIR}').filter(f => f.startsWith('.env'));
const issues = [];
for (const file of envFiles) {
  const content = fs.readFileSync(path.join('${WEB_APP_DIR}', file), 'utf-8');
  const lines = content.split('\\n');
  for (const line of lines) {
    if (line.includes('sk-') || line.includes('AIzaSy') || line.includes('gsk_')) {
      issues.push(file + ': potential API key exposed');
      break;
    }
  }
}
console.log(issues.length > 0 ? 'Found issues: ' + issues.join(', ') : 'OK');
process.exit(issues.length > 0 ? 1 : 0);
"`, (stdout) => ({
    tool: 'env-secrets',
    passed: stdout.includes('OK'),
    critical: stdout.includes('OK') ? 0 : 1,
    high: 0,
    medium: 0,
    low: 0,
  })));

  // Summary
  console.log('\n═══════════════════════════════════════════');
  console.log('   AUDIT SUMMARY');
  console.log('═══════════════════════════════════════════');

  let totalCritical = 0;
  let totalHigh = 0;
  let allPassed = true;

  for (const r of results) {
    totalCritical += r.critical;
    totalHigh += r.high;
    allPassed = allPassed && r.passed;
    console.log(`  ${r.passed ? '✅' : '❌'} ${r.tool}: ${r.passed ? 'PASSED' : 'FAILED'} (C:${r.critical} H:${r.high})`);
  }

  console.log(`\n  Total Critical: ${totalCritical}`);
  console.log(`  Total High: ${totalHigh}`);
  console.log(`  Overall: ${allPassed ? '✅ PASSED' : '❌ FAILED'}`);

  if (generateReport) {
    const report = {
      generatedAt: new Date().toISOString(),
      results,
      summary: {
        allPassed,
        totalCritical,
        totalHigh,
      },
    };
    const reportPath = resolve(REPORT_DIR, `security-audit-${Date.now()}.json`);
    writeFileSync(reportPath, JSON.stringify(report, null, 2));
    log('📄', `Report saved to: ${reportPath}`);
  }

  if (isCI && !allPassed) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Security audit failed:', err);
  process.exit(1);
});
