#!/usr/bin/env node

/**
 * Documentation Generator
 *
 * Generates consolidated documentation from context files, skills, and codebase.
 *
 * Usage:
 *   node docs/generate-docs.mjs              # Generate all docs
 *   node docs/generate-docs.mjs --check      # Check if docs are up-to-date
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const docsDir = __dirname;
const contextDir = path.resolve(rootDir, "context");
const skillsDir = path.resolve(rootDir, "skills");

const args = process.argv.slice(2);
const checkMode = args.includes("--check");

function readFileSafe(filePath) {
  try {
    return readFileSync(filePath, "utf-8");
  } catch {
    return "";
  }
}

function writeFileSafe(filePath, content) {
  const dir = path.dirname(filePath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(filePath, content, "utf-8");
}

function findFiles(dir, pattern) {
  const results = [];
  try {
    if (!existsSync(dir)) return results;
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        results.push(...findFiles(fullPath, pattern));
      } else if (entry.isFile() && pattern.test(entry.name)) {
        results.push(fullPath);
      }
    }
  } catch {
    // skip
  }
  return results;
}

// Generate Developer Handbook
function generateDeveloperHandbook() {
  console.log("  Generating Developer Handbook...");

  const sections = [];

  const projectMd = readFileSafe(path.join(contextDir, "PROJECT.md"));
  if (projectMd) sections.push(projectMd);

  const archMd = readFileSafe(path.join(contextDir, "ARCHITECTURE.md"));
  if (archMd) sections.push(archMd);

  const standardsMd = readFileSafe(path.join(contextDir, "CODE_STANDARDS.md"));
  if (standardsMd) sections.push(standardsMd);

  const aiWorkflowMd = readFileSafe(path.join(docsDir, "ai-workflow-standards.md"));
  if (aiWorkflowMd) sections.push(aiWorkflowMd);

  const uiMd = readFileSafe(path.join(contextDir, "UI_DESIGN_SYSTEM.md"));
  if (uiMd) sections.push(uiMd);

  const content = sections.join("\n\n---\n\n");
  const handbookPath = path.join(docsDir, "developer-handbook.md");
  writeFileSafe(handbookPath, content);
  return true;
}

// Generate Skills Index
function generateSkillsIndex() {
  console.log("  Generating Skills Index...");

  const skillFiles = findFiles(skillsDir, /\.SKILL\.md$/);
  const lines = ["# Agent Skills Library\n"];
  lines.push("| Skill | Description |\n|------|-------------|");

  for (const skillFile of skillFiles) {
    const content = readFileSafe(skillFile);
    const nameMatch = content.match(/# (.+)/);
    const descMatch = content.match(/## Trigger\s*\n(.+)/);
    const name = nameMatch ? nameMatch[1] : path.basename(skillFile).replace(".SKILL.md", "");
    const desc = descMatch ? descMatch[1].trim() : "";
    const relPath = path.relative(rootDir, skillFile).replace(/\\/g, "/");
    lines.push(`| [${name}](../${relPath}) | ${desc} |`);
  }

  const indexPath = path.join(docsDir, "skills-index.md");
  writeFileSafe(indexPath, lines.join("\n"));
  return true;
}

// Generate Architecture Reference
function generateArchitectureReference() {
  console.log("  Generating Architecture Reference...");

  const archMd = readFileSafe(path.join(contextDir, "ARCHITECTURE.md"));
  const projectMd = readFileSafe(path.join(contextDir, "PROJECT.md"));

  const content = [
    "# Architecture Reference\n",
    "_Auto-generated from context/ — do not edit directly_\n",
    "## Project Overview\n",
    projectMd,
    "\n## Architecture\n",
    archMd,
    "\n---\n",
    "_Generated on " + new Date().toISOString().split("T")[0] + "_\n",
  ].join("\n");

  writeFileSafe(path.join(docsDir, "architecture-reference.md"), content);
  return true;
}

// Generate ADR Index
function generateADRIndex() {
  console.log("  Generating ADR Index...");

  const adrDir = path.resolve(rootDir, ".planning", "adr");
  if (!existsSync(adrDir)) {
    console.log("  Skipping ADR index (no .planning/adr directory)");
    return false;
  }

  const adrFiles = findFiles(adrDir, /\.md$/).sort();
  if (adrFiles.length === 0) {
    console.log("  No ADRs found");
    return false;
  }

  const lines = ["# Architecture Decision Records\n"];
  lines.push("| # | Title | Date |\n|---|-------|------|");

  for (const adrFile of adrFiles) {
    const content = readFileSafe(adrFile);
    const titleMatch = content.match(/^#\s+(.+)/m);
    const dateMatch = content.match(/Date:\s*(.+)/i);
    const basename = path.basename(adrFile);
    const num = basename.match(/^(\d+)/)?.[1] || "?";
    const title = titleMatch ? titleMatch[1] : basename;
    const date = dateMatch ? dateMatch[1].trim() : "";
    const relPath = path.relative(rootDir, adrFile).replace(/\\/g, "/");
    lines.push(`| ${num} | [${title}](../${relPath}) | ${date} |`);
  }

  writeFileSafe(path.join(docsDir, "adr-index.md"), lines.join("\n"));
  return true;
}

// Check if docs need regeneration
function checkStatus() {
  let needsUpdate = false;

  const generatedDocs = [
    path.join(docsDir, "developer-handbook.md"),
    path.join(docsDir, "skills-index.md"),
    path.join(docsDir, "architecture-reference.md"),
  ];
  if (existsSync(path.resolve(rootDir, ".planning", "adr"))) {
    generatedDocs.push(path.join(docsDir, "adr-index.md"));
  }

  for (const doc of generatedDocs) {
    if (!existsSync(doc)) {
      console.log(`  MISSING: ${doc}`);
      needsUpdate = true;
    }
  }

  if (!needsUpdate) {
    console.log("  All generated docs exist.");
  }

  return !needsUpdate;
}

// Main
function main() {
  console.log("Radha AI Documentation Generator\n");

  if (checkMode) {
    const ok = checkStatus();
    console.log(ok ? "\nDocs check passed." : "\nDocs need regeneration. Run: node docs/generate-docs.mjs");
    process.exit(ok ? 0 : 1);
  }

  generateDeveloperHandbook();
  generateSkillsIndex();
  generateArchitectureReference();
  generateADRIndex();

  console.log("\nGenerated:");
  console.log("  docs/developer-handbook.md");
  console.log("  docs/skills-index.md");
  console.log("  docs/architecture-reference.md");
  if (existsSync(path.resolve(rootDir, ".planning", "adr"))) {
    console.log("  docs/adr-index.md");
  }
}

main();
