/**
 * Security Analyzer — Shared Utilities
 * 
 * File walking, suppression checks, git integration, and snippet extraction.
 */

import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';
import type { SourceFile } from './types';

const SCANNABLE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);

/**
 * Recursively walk a directory and return all scannable source files.
 * Skips node_modules, .next, dist, .git, and test fixture directories.
 */
export function readSourceFiles(dir: string): SourceFile[] {
  const results: SourceFile[] = [];
  const SKIP_DIRS = new Set(['node_modules', '.next', 'dist', '.git', 'coverage', '__test_fixtures__']);

  function walk(currentDir: string) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return; // skip unreadable directories
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.') && entry.isDirectory()) continue;
      
      const fullPath = path.join(currentDir, entry.name);
      
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(fullPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!SCANNABLE_EXTENSIONS.has(ext)) continue;
        
        try {
          const content = fs.readFileSync(fullPath, 'utf-8');
          const lines = content.split('\n');
          // Normalize path to forward slashes for consistent display
          const normalizedPath = fullPath.replace(/\\/g, '/');
          results.push({ path: normalizedPath, content, lines });
        } catch {
          // skip unreadable files
        }
      }
    }
  }

  walk(dir);
  return results;
}

/**
 * Get list of changed files via git diff against a branch.
 * Returns absolute file paths, filtered to scannable extensions.
 */
export function getGitDiffFiles(repoRoot: string, branch: string = 'main'): string[] {
  try {
    const output = execSync(`git diff --name-only ${branch}`, {
      cwd: repoRoot,
      encoding: 'utf-8',
      timeout: 10000,
    });
    return output
      .split('\n')
      .map(f => f.trim())
      .filter(f => f.length > 0)
      .filter(f => SCANNABLE_EXTENSIONS.has(path.extname(f).toLowerCase()))
      .map(f => path.resolve(repoRoot, f));
  } catch {
    throw new Error('Git is not available or the repository is not a git workspace. Use full scan instead.');
  }
}

/**
 * Get current git branch and commit hash.
 */
export function getGitInfo(repoRoot: string): { branch: string; commit: string } {
  try {
    const branch = execSync('git rev-parse --abbrev-ref HEAD', {
      cwd: repoRoot,
      encoding: 'utf-8',
      timeout: 5000,
    }).trim();
    
    const commit = execSync('git rev-parse --short HEAD', {
      cwd: repoRoot,
      encoding: 'utf-8',
      timeout: 5000,
    }).trim();
    
    return { branch, commit };
  } catch {
    return { branch: 'unknown', commit: 'unknown' };
  }
}

/**
 * Check if a file is suppressed with `// jjnexus-ignore-file`.
 * Must appear in the first 5 lines of the file.
 */
export function isFileIgnored(lines: string[]): boolean {
  const headLines = lines.slice(0, 10);
  return headLines.some(line => /\/\/\s*(radha|jjnexus)-ignore-file/.test(line));
}

/**
 * Check if a specific line is suppressed with `// jjnexus-ignore-next-line RULE_ID`.
 * Checks the line immediately above the finding.
 */
export function isLineSuppressed(lines: string[], lineIndex: number, ruleId: string): boolean {
  if (lineIndex <= 0) return false;
  const prevLine = lines[lineIndex - 1];
  if (!prevLine) return false;
  // Match: // jjnexus-ignore-next-line RULE_ID or legacy // radha-ignore-next-line RULE_ID
  const pattern = new RegExp(`\\/\\/\\s*(radha|jjnexus)-ignore-next-line\\s+${escapeRegex(ruleId)}`, 'i');
  return pattern.test(prevLine);
}

/**
 * Extract a code snippet centered around a line number.
 * Returns up to `context` lines above and below.
 */
export function extractSnippet(lines: string[], lineIndex: number, context: number = 2): string {
  const start = Math.max(0, lineIndex - context);
  const end = Math.min(lines.length - 1, lineIndex + context);
  const snippetLines: string[] = [];
  for (let i = start; i <= end; i++) {
    const marker = i === lineIndex ? '>' : ' ';
    snippetLines.push(`${marker} ${i + 1} | ${lines[i]}`);
  }
  return snippetLines.join('\n');
}

/**
 * Make a relative path from the src directory for display.
 */
export function toRelativePath(filePath: string): string {
  const srcIndex = filePath.replace(/\\/g, '/').indexOf('/src/');
  if (srcIndex >= 0) {
    return filePath.replace(/\\/g, '/').substring(srcIndex + 1); // "src/..."
  }
  return filePath.replace(/\\/g, '/');
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
