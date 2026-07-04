/**
 * Security Analyzer — Scan Engine
 * 
 * Orchestrates file loading, rule execution, suppression filtering,
 * and progress reporting.
 */

import * as path from 'path';
import type { SecurityRule, Finding, ScanConfig, ScanResult, ScanProgress, SourceFile } from './types';
import { readSourceFiles, getGitDiffFiles, getGitInfo, isFileIgnored, isLineSuppressed } from './utils';

// Import all rules
import { sqlInjectionRule } from './rules/sqlInjection';
import { noSqlInjectionRule } from './rules/noSqlInjection';
import { secretLeakRule } from './rules/secretLeak';
import { jwtSecretsRule } from './rules/jwtSecrets';
import { evalUsageRule } from './rules/evalUsage';
import { childProcessRule } from './rules/childProcess';
import { xssRule } from './rules/xss';
import { dangerouslySetInnerHTMLRule } from './rules/dangerouslySetInnerHTML';
import { sstiRule } from './rules/ssti';
import { redosRule } from './rules/redos';
import { pathTraversalRule } from './rules/pathTraversal';
import { prototypePollutionRule } from './rules/prototypePollution';
import { weakCryptoRule } from './rules/weakCrypto';
import { corsRule } from './rules/cors';
import { csrfRule } from './rules/csrf';
import { rateLimitRule } from './rules/rateLimit';

/** Complete rule registry. */
export const ALL_RULES: SecurityRule[] = [
  sqlInjectionRule,
  noSqlInjectionRule,
  secretLeakRule,
  jwtSecretsRule,
  evalUsageRule,
  childProcessRule,
  xssRule,
  dangerouslySetInnerHTMLRule,
  sstiRule,
  redosRule,
  pathTraversalRule,
  prototypePollutionRule,
  weakCryptoRule,
  corsRule,
  csrfRule,
  rateLimitRule,
];

export const SCANNER_VERSION = '1.0.0';
export const RULES_VERSION = '1.0.0';

/**
 * Run a full security scan.
 * 
 * @param config Scan configuration (mode, target path, etc.)
 * @param onProgress Optional progress callback
 * @returns Scan results with all findings
 */
export async function runScan(
  config: ScanConfig,
  onProgress?: (progress: ScanProgress) => void
): Promise<ScanResult> {
  const startedAt = new Date();
  const startMs = Date.now();

  // 1. Determine source root
  const srcRoot = config.targetPath || path.resolve(process.cwd(), 'src');

  // 2. Load files based on scan mode
  let files: SourceFile[];

  switch (config.mode) {
    case 'git-diff': {
      const repoRoot = path.resolve(srcRoot, '..');
      const changedPaths = getGitDiffFiles(repoRoot, config.branch || 'main');
      files = [];
      for (const filePath of changedPaths) {
        try {
          const fs = await import('fs');
          const content = fs.readFileSync(filePath, 'utf-8');
          files.push({
            path: filePath.replace(/\\/g, '/'),
            content,
            lines: content.split('\n'),
          });
        } catch {
          // skip unreadable files
        }
      }
      break;
    }
    case 'folder':
    case 'full':
    default:
      files = readSourceFiles(srcRoot);
      break;
  }

  // 3. Get git info
  let gitInfo = { branch: 'unknown', commit: 'unknown' };
  try {
    const repoRoot = path.resolve(srcRoot, '..');
    gitInfo = getGitInfo(repoRoot);
  } catch {
    // git not available
  }

  // 4. Run rules against each file
  const allFindings: Finding[] = [];
  let scannedFiles = 0;

  for (const file of files) {
    // Check file-level suppression
    if (isFileIgnored(file.lines)) {
      scannedFiles++;
      continue;
    }

    for (const rule of ALL_RULES) {
      // Report progress
      if (onProgress) {
        onProgress({
          totalFiles: files.length,
          scannedFiles,
          currentRule: rule.name,
          currentFile: file.path,
          findings: allFindings.length,
        });
      }

      // Run rule detection
      const ruleFindings = rule.detect(file.path, file.content, file.lines);

      // Filter out suppressed findings
      for (const finding of ruleFindings) {
        const lineIndex = finding.line - 1; // convert to 0-indexed
        if (!isLineSuppressed(file.lines, lineIndex, finding.ruleId)) {
          allFindings.push(finding);
        }
      }
    }

    scannedFiles++;
  }

  // 5. Compute summary
  const summary = {
    total: allFindings.length,
    critical: allFindings.filter(f => f.severity === 'critical').length,
    high: allFindings.filter(f => f.severity === 'high').length,
    medium: allFindings.filter(f => f.severity === 'medium').length,
    low: allFindings.filter(f => f.severity === 'low').length,
  };

  const completedAt = new Date();
  const durationMs = Date.now() - startMs;

  return {
    startedAt,
    completedAt,
    totalFiles: files.length,
    findings: allFindings,
    summary,
    durationMs,
    branch: gitInfo.branch,
    gitCommit: gitInfo.commit,
  };
}
