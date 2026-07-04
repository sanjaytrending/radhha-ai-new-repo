/**
 * Security Analyzer — Core Type Definitions
 * 
 * Shared types for the SAST engine, rules, findings, and scan configuration.
 */

/** A single security finding produced by a rule. */
export interface Finding {
  ruleId: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  confidence: 'high' | 'medium' | 'low';
  category: string;
  message: string;
  recommendation: string;
  cwe: string;
  owasp: string;
  file: string;
  line: number;
  snippet: string;
}

/** Interface that every security detection rule must implement. */
export interface SecurityRule {
  id: string;
  name: string;
  description: string;
  category: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  confidence: 'high' | 'medium' | 'low';
  cwe: string;
  owasp: string;
  /** Detect vulnerabilities in a single file. */
  detect(filePath: string, content: string, lines: string[]): Finding[];
}

/** Scan mode configuration. */
export interface ScanConfig {
  mode: 'full' | 'incremental' | 'git-diff' | 'folder';
  /** Absolute path to target directory (for folder mode) */
  targetPath?: string;
  /** Git branch for diff comparison */
  branch?: string;
  /** Current git commit hash */
  gitCommit?: string;
  /** Triggered by (user email) */
  triggeredBy?: string;
}

/** Real-time scan progress event. */
export interface ScanProgress {
  totalFiles: number;
  scannedFiles: number;
  currentRule: string;
  currentFile: string;
  findings: number;
}

/** Final scan result returned by the engine. */
export interface ScanResult {
  scanId?: string;
  startedAt: Date;
  completedAt: Date;
  totalFiles: number;
  findings: Finding[];
  summary: {
    total: number;
    critical: number;
    high: number;
    medium: number;
    low: number;
  };
  durationMs: number;
  branch?: string;
  gitCommit?: string;
}

/** Source file loaded for scanning. */
export interface SourceFile {
  path: string;
  content: string;
  lines: string[];
}
