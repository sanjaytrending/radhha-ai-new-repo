import * as fs from "fs";
import * as path from "path";

const RESULTS_DIR = path.join(__dirname, "../results");

interface TestResultItem {
  module?: string;
  testFile?: string;
  passed?: boolean;
  durationMs?: number;
  error?: string;
  category?: string;
  check?: string;
  details?: string;
  severity?: string;
  score?: number;
  phase?: string;
  observed?: string;
  expected?: string;
}

interface ModuleSummary {
  module: string;
  totalTests: number;
  passed: number;
  failed: number;
  score: number;
  details: string[];
}

interface Evidence {
  category: string;
  item: string;
  status: "passed" | "failed" | "warning";
  detail: string;
}

interface Risk {
  category: string;
  risk: string;
  severity: "critical" | "high" | "medium" | "low";
  impact: string;
  mitigation: string;
}

interface CertificationReport {
  title: string;
  timestamp: string;
  version: string;
  executiveSummary: string;
  scores: {
    productionReadiness: number;
    security: number;
    scalability: number;
    reliability: number;
    compliance: number;
    aiQuality: number;
    performance: number;
    operationalReadiness: number;
    overall: number;
  };
  moduleResults: {
    module3A: ModuleSummary;
    module3B: ModuleSummary;
    module3C: ModuleSummary;
    module3D: ModuleSummary;
    module3E: ModuleSummary;
    module3F: ModuleSummary;
  };
  evidence: Evidence[];
  remainingRisks: Risk[];
  futureRoadmap: string[];
}

const MODULE_PATTERNS: Array<{ prefix: string; moduleKey: string; moduleLabel: string }> = [
  { prefix: "load", moduleKey: "module3A", moduleLabel: "Module 3A — Performance (Load Testing)" },
  { prefix: "chaos", moduleKey: "module3B", moduleLabel: "Module 3B — Reliability (Chaos Engineering)" },
  { prefix: "security", moduleKey: "module3C", moduleLabel: "Module 3C — Security Validation" },
  { prefix: "ai", moduleKey: "module3D", moduleLabel: "Module 3D — AI Quality Certification" },
  { prefix: "dr", moduleKey: "module3E", moduleLabel: "Module 3E — Disaster Recovery" },
  { prefix: "compliance", moduleKey: "module3F", moduleLabel: "Module 3F — Compliance & Operations" },
  { prefix: "operations", moduleKey: "module3F", moduleLabel: "Module 3F — Operations Validation" },
];

const SEVERITY_WEIGHTS: Record<string, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

function classifyFile(file: string): { moduleKey: string; moduleLabel: string } | null {
  const lower = file.toLowerCase();
  for (const mp of MODULE_PATTERNS) {
    if (lower.startsWith(mp.prefix + "-") || lower.startsWith(mp.prefix + "_") || lower === mp.prefix + "-summary.json" || lower === mp.prefix + "-test-summary.json") {
      return { moduleKey: mp.moduleKey, moduleLabel: mp.moduleLabel };
    }
  }
  return null;
}

function getJsonFiles(): string[] {
  if (!fs.existsSync(RESULTS_DIR)) {
    return [];
  }
  const allFiles = fs.readdirSync(RESULTS_DIR).filter((f) => f.endsWith(".json"));
  const skipFiles = ["certification-report.json"];
  return allFiles.filter((f) => !skipFiles.includes(f));
}

function readJsonFile(filePath: string): any {
  try {
    const content = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(content);
  } catch {
    return null;
  }
}

function extractItems(data: any): TestResultItem[] {
  if (!data) return [];

  if (Array.isArray(data.results)) {
    return data.results;
  }

  if (Array.isArray(data)) {
    return data;
  }

  return [];
}

function computeModuleScore(items: TestResultItem[]): { score: number; passed: number; failed: number; total: number } {
  if (items.length === 0) return { score: 0, passed: 0, failed: 0, total: 0 };

  let scoreSum = 0;
  let scoreCount = 0;
  let passed = 0;
  let failed = 0;

  for (const item of items) {
    const isPassed = item.passed === true;
    if (isPassed) passed++;
    else failed++;

    if (item.score !== undefined && item.score !== null) {
      const sev = item.severity ? SEVERITY_WEIGHTS[item.severity.toLowerCase()] || 1 : 1;
      scoreSum += (item.score / 100) * sev;
      scoreCount += sev;
    } else {
      const sev = item.severity ? SEVERITY_WEIGHTS[item.severity.toLowerCase()] || 1 : 1;
      scoreSum += (isPassed ? 1 : 0) * sev;
      scoreCount += sev;
    }
  }

  const total = items.length;
  const rawScore = scoreCount > 0 ? (scoreSum / scoreCount) * 100 : 0;
  const score = Math.round(rawScore * 10) / 10;

  return { score, passed, failed, total };
}

function getModuleSummary(moduleKey: string, moduleLabel: string, allItems: Map<string, TestResultItem[]>): ModuleSummary {
  const items = allItems.get(moduleKey) || [];
  const { score, passed, failed, total } = computeModuleScore(items);

  const itemChecks = items.slice(0, 10).map((i) => {
    const status = i.passed ? "PASS" : "FAIL";
    const label = i.check || i.phase || i.testFile || "Unknown check";
    return `[${status}] ${label}`;
  });
  if (items.length > 10) {
    itemChecks.push(`...and ${items.length - 10} more checks`);
  }

  return {
    module: moduleLabel,
    totalTests: total,
    passed,
    failed,
    score,
    details: itemChecks.length > 0 ? itemChecks : ["No test data available"],
  };
}

function extractEvidence(items: Map<string, TestResultItem[]>): Evidence[] {
  const evidence: Evidence[] = [];
  for (const [moduleKey, testItems] of Array.from(items.entries())) {
    for (const item of testItems) {
      if (item.passed && item.details) {
        evidence.push({
          category: item.category || item.check || moduleKey,
          item: item.check || item.phase || "Test check",
          status: "passed",
          detail: item.details,
        });
      }
    }
  }
  return evidence.slice(0, 50);
}

function extractRisks(items: Map<string, TestResultItem[]>): Risk[] {
  const risks: Risk[] = [];
  for (const [moduleKey, testItems] of Array.from(items.entries())) {
    for (const item of testItems) {
      if (item.passed === false) {
        const severity = (item.severity?.toLowerCase() as Risk["severity"]) || "medium";
        risks.push({
          category: item.category || item.check || moduleKey,
          risk: item.check || item.phase || "Unknown issue",
          severity,
          impact: item.details || "No details available",
          mitigation: `Address ${item.category || "this"} check to ensure compliance`,
        });
      }
    }
  }

  risks.sort((a, b) => {
    const order: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
    return (order[a.severity] ?? 99) - (order[b.severity] ?? 99);
  });

  return risks.slice(0, 30);
}

function generateExecutiveSummary(scores: CertificationReport["scores"], moduleResults: CertificationReport["moduleResults"]): string {
  const overall = scores.overall;
  const overallScore = overall;

  let grade = "FAILED";
  let verdict = "";
  let color = "red";

  if (overall >= 90) {
    grade = "PLATINUM";
    verdict = "JJ Nexus has achieved Platinum Enterprise Certification with exceptional scores across all dimensions. The system demonstrates production-grade readiness for multi-tenant hotel deployments at scale.";
    color = "emerald";
  } else if (overallScore >= 80) {
    grade = "GOLD";
    verdict = "JJ Nexus has earned Gold Enterprise Certification. The platform is production-ready with strong security, performance, and hospitality technology quality. Minor improvements identified in the risk register will elevate to Platinum status.";
    color = "amber";
  } else if (overallScore >= 70) {
    grade = "SILVER";
    verdict = "JJ Nexus has achieved Silver Enterprise Certification. Core systems are functional and secure, but several areas require attention before full production deployment, particularly in higher-scoring modules.";
    color = "slate";
  } else if (overallScore >= 60) {
    grade = "BRONZE";
    verdict = "JJ Nexus has obtained Bronze Enterprise Certification. While foundational capabilities exist, significant improvements are needed across multiple modules to meet enterprise-grade reliability and compliance standards.";
    color = "orange";
  } else {
    grade = "NOT CERTIFIED";
    verdict = "JJ Nexus has not yet met the minimum Enterprise Certification threshold. Critical gaps exist and a structured remediation program is required before production deployment.";
  }

  const strongModules: string[] = [];
  const weakModules: string[] = [];
  const entries: Array<[string, ModuleSummary]> = Object.entries(moduleResults) as any;
  for (const [, summary] of entries) {
    if (summary.score >= 75) strongModules.push(summary.module);
    else weakModules.push(summary.module);
  }

  let summary = `**Certification Grade: ${grade}** (Overall Score: ${overall}/100)\n\n`;
  summary += `${verdict}\n\n`;
  summary += `The certification evaluated ${Object.values(moduleResults).reduce((a, m) => a + m.totalTests, 0)} test cases across 8 quality dimensions. `;

  if (strongModules.length > 0) {
    summary += `Strongest areas: ${strongModules.join(", ")}. `;
  }
  if (weakModules.length > 0) {
    summary += `Areas requiring attention: ${weakModules.join(", ")}. `;
  }

  const totalPassed = Object.values(moduleResults).reduce((a, m) => a + m.passed, 0);
  const totalTests = Object.values(moduleResults).reduce((a, m) => a + m.totalTests, 0);
  const passRate = totalTests > 0 ? Math.round((totalPassed / totalTests) * 100) : 0;
  summary += `\n\nOverall pass rate: ${passRate}% (${totalPassed}/${totalTests} checks passed). `;

  summary += `This report was generated as part of the Stream 3 Enterprise Certification process for the JJ Nexus hotel technology platform.`;

  return summary;
}

function generateRoadmap(moduleResults: CertificationReport["moduleResults"], risks: Risk[]): string[] {
  const roadmap: string[] = [];
  const entries: Array<[string, ModuleSummary]> = Object.entries(moduleResults) as any;
  const sorted = [...entries].sort(([, a], [, b]) => a.score - b.score);

  for (const [, summary] of sorted) {
    if (summary.score < 70) {
      roadmap.push(`Improve ${summary.module}: Current score is ${summary.score}/100. Target: 80+.`);
    }
  }

  const criticalRisks = risks.filter((r) => r.severity === "critical");
  if (criticalRisks.length > 0) {
    roadmap.push(`Remediate ${criticalRisks.length} critical risk(s) identified during certification.`);
  }

  const highRisks = risks.filter((r) => r.severity === "high");
  if (highRisks.length > 0) {
    roadmap.push(`Address ${highRisks.length} high-severity findings within the next release cycle.`);
  }

  roadmap.push("Establish continuous certification pipeline — run full test suite on every major release.");
  roadmap.push("Define RTO/RPO SLAs with hotel partners and align DR drills to contractual targets.");
  roadmap.push("Implement automated regression gates for AI quality (hallucination rate, golden answers).");
  roadmap.push("Expand penetration testing to include annual third-party security audits.");
  roadmap.push("Achieve SOC 2 Type II compliance within 12 months of initial certification.");

  return roadmap;
}

function computeScalabilityScore(module3A: ModuleSummary, module3B: ModuleSummary): number {
  return Math.round((module3A.score * 0.6 + module3B.score * 0.4) * 10) / 10;
}

function computeReliabilityScore(module3B: ModuleSummary, module3E: ModuleSummary): number {
  return Math.round((module3B.score * 0.5 + module3E.score * 0.5) * 10) / 10;
}

function loadAndClassifyResults(): Map<string, TestResultItem[]> {
  const files = getJsonFiles();
  const moduleItems = new Map<string, TestResultItem[]>();
  moduleItems.set("module3A", []);
  moduleItems.set("module3B", []);
  moduleItems.set("module3C", []);
  moduleItems.set("module3D", []);
  moduleItems.set("module3E", []);
  moduleItems.set("module3F", []);

  for (const file of files) {
    const classification = classifyFile(file);
    if (!classification) continue;

    const filePath = path.join(RESULTS_DIR, file);
    const data = readJsonFile(filePath);
    if (!data) continue;

    const items = extractItems(data);
    const existing = moduleItems.get(classification.moduleKey) || [];
    existing.push(...items);
    moduleItems.set(classification.moduleKey, existing);
  }

  return moduleItems;
}

function flattenModuleItems(allItems: Map<string, TestResultItem[]>): Map<string, TestResultItem[]> {
  return allItems;
}

async function generateCertificationReport(): Promise<CertificationReport> {
  const allItems = loadAndClassifyResults();
  const moduleItems = flattenModuleItems(allItems);

  const module3A = getModuleSummary("module3A", "Module 3A — Performance (Load Testing)", moduleItems);
  const module3B = getModuleSummary("module3B", "Module 3B — Reliability (Chaos Engineering)", moduleItems);
  const module3C = getModuleSummary("module3C", "Module 3C — Security Validation", moduleItems);
  const module3D = getModuleSummary("module3D", "Module 3D — AI Quality Certification", moduleItems);
  const module3E = getModuleSummary("module3E", "Module 3E — Disaster Recovery", moduleItems);
  const module3F = getModuleSummary("module3F", "Module 3F — Compliance & Operations", moduleItems);

  const allEvidence = extractEvidence(moduleItems);
  const risks = extractRisks(moduleItems);

  const performance = module3A.score;
  const security = module3C.score;
  const scalability = computeScalabilityScore(module3A, module3B);
  const reliability = computeReliabilityScore(module3B, module3E);
  const compliance = module3F.score;
  const aiQuality = module3D.score;
  const operationalReadiness = module3F.score;

  const scores = {
    productionReadiness: Math.round(((performance + security + scalability + reliability + compliance + aiQuality + operationalReadiness) / 7) * 10) / 10,
    security,
    scalability,
    reliability,
    compliance,
    aiQuality,
    performance,
    operationalReadiness,
    overall: 0,
  };
  scores.overall = scores.productionReadiness;

  const executiveSummary = generateExecutiveSummary(scores, { module3A, module3B, module3C, module3D, module3E, module3F });
  const futureRoadmap = generateRoadmap({ module3A, module3B, module3C, module3D, module3E, module3F }, risks);

  return {
    title: "JJ Nexus — Stream 3 Enterprise Certification Report",
    timestamp: new Date().toISOString(),
    version: "1.0.0",
    executiveSummary,
    scores,
    moduleResults: { module3A, module3B, module3C, module3D, module3E, module3F },
    evidence: allEvidence,
    remainingRisks: risks,
    futureRoadmap,
  };
}

function generateMarkdownReport(report: CertificationReport): string {
  const timestamp = new Date(report.timestamp);
  const dateStr = timestamp.toISOString().split("T")[0];
  const timeStr = timestamp.toISOString().split("T")[1].split(".")[0];

  const scoreIcon = (score: number) => {
    if (score >= 85) return "🟢";
    if (score >= 65) return "🟡";
    if (score >= 50) return "🟠";
    return "🔴";
  };

  const scoreBar = (score: number, width: number = 20) => {
    const filled = Math.round((score / 100) * width);
    const empty = width - filled;
    return "█".repeat(filled) + "░".repeat(empty) + ` ${score.toFixed(1)}%`;
  };

  let md = `# JJ Nexus — Stream 3 Enterprise Certification Report\n\n`;
  md += `**Date:** ${dateStr} at ${timeStr} UTC  \n`;
  md += `**Version:** ${report.version}  \n`;
  md += `**Report ID:** \`cert-${dateStr}-${report.version.replace(/\./g, "")}\`  \n\n`;
  md += `---\n\n`;

  md += `## Executive Summary\n\n`;
  md += `${report.executiveSummary.replace(/\*\*/g, "**")}\n\n`;
  md += `---\n\n`;

  md += `## Scorecard\n\n`;
  md += `| Dimension | Score | Rating |\n`;
  md += `|-----------|:-----:|:------:|\n`;

  const dimensionOrder: Array<{ key: keyof typeof report.scores; label: string }> = [
    { key: "performance", label: "Performance" },
    { key: "security", label: "Security" },
    { key: "scalability", label: "Scalability" },
    { key: "reliability", label: "Reliability" },
    { key: "compliance", label: "Compliance" },
    { key: "aiQuality", label: "AI Quality" },
    { key: "operationalReadiness", label: "Operational Readiness" },
    { key: "productionReadiness", label: "Production Readiness" },
    { key: "overall", label: "**Overall**" },
  ];

  for (const dim of dimensionOrder) {
    const score = report.scores[dim.key];
    const icon = scoreIcon(score);
    md += `| ${dim.label} | ${score.toFixed(1)}/100 | ${icon} |\n`;
  }

  md += `\n### Score Distribution\n\n`;
  md += `\`\`\`\n`;
  for (const dim of dimensionOrder) {
    const score = report.scores[dim.key];
    const label = dim.label.padEnd(22);
    md += `${label} ${scoreBar(score)}\n`;
  }
  md += `\`\`\`\n\n`;
  md += `---\n\n`;

  md += `## Module Results\n\n`;

  const moduleOrder: Array<[string, ModuleSummary]> = [
    ["Module 3A — Performance", report.moduleResults.module3A],
    ["Module 3B — Reliability", report.moduleResults.module3B],
    ["Module 3C — Security", report.moduleResults.module3C],
    ["Module 3D — AI Quality", report.moduleResults.module3D],
    ["Module 3E — Disaster Recovery", report.moduleResults.module3E],
    ["Module 3F — Compliance & Operations", report.moduleResults.module3F],
  ];

  for (const [label, summary] of moduleOrder) {
    const icon = scoreIcon(summary.score);
    md += `### ${label}\n\n`;
    md += `| Metric | Value |\n`;
    md += `|--------|:-----:|\n`;
    md += `| Score | ${summary.score.toFixed(1)}/100 ${icon} |\n`;
    md += `| Tests | ${summary.totalTests} |\n`;
    md += `| Passed | ${summary.passed} |\n`;
    md += `| Failed | ${summary.failed} |\n`;
    md += `| Pass Rate | ${summary.totalTests > 0 ? Math.round((summary.passed / summary.totalTests) * 100) : 0}% |\n\n`;

    if (summary.details.length > 0) {
      md += `**Key Findings:**\n\n`;
      for (const detail of summary.details.slice(0, 15)) {
        md += `- ${detail}\n`;
      }
      md += `\n`;
    }
  }

  md += `---\n\n`;

  md += `## Evidence\n\n`;
  if (report.evidence.length === 0) {
    md += `*No evidence items recorded.*\n\n`;
  } else {
    md += `| # | Category | Check | Detail |\n`;
    md += `|---|----------|-------|--------|\n`;
    report.evidence.slice(0, 40).forEach((ev, i) => {
      const detail = ev.detail.length > 80 ? ev.detail.substring(0, 77) + "..." : ev.detail;
      md += `| ${i + 1} | ${ev.category} | ${ev.item} | ${detail} |\n`;
    });
    if (report.evidence.length > 40) {
      md += `| ... | *${report.evidence.length - 40} more items* | | |\n`;
    }
    md += `\n`;
  }

  md += `---\n\n`;

  md += `## Remaining Risks\n\n`;
  if (report.remainingRisks.length === 0) {
    md += `*No remaining risks identified.*\n\n`;
  } else {
    md += `| # | Category | Risk | Severity | Impact |\n`;
    md += `|---|----------|------|:--------:|--------|\n`;
    report.remainingRisks.forEach((risk, i) => {
      const sevIcon = risk.severity === "critical" ? "🔴" : risk.severity === "high" ? "🟠" : risk.severity === "medium" ? "🟡" : "🔵";
      const impact = risk.impact.length > 80 ? risk.impact.substring(0, 77) + "..." : risk.impact;
      md += `| ${i + 1} | ${risk.category} | ${risk.risk} | ${sevIcon} ${risk.severity} | ${impact} |\n`;
    });
    md += `\n`;
  }

  md += `---\n\n`;

  md += `## Future Roadmap\n\n`;
  for (let i = 0; i < report.futureRoadmap.length; i++) {
    md += `${i + 1}. ${report.futureRoadmap[i]}\n`;
  }
  md += `\n---\n\n`;

  md += `## Methodology\n\n`;
  md += `This certification report aggregates results from six test modules (3A–3F) executed as part of the JJ Nexus Stream 3 Enterprise Certification program. `;
  md += `Each module evaluates a specific quality dimension through automated test suites. `;
  md += `Scores are calculated using weighted pass/fail analysis across all test checks, with severity-based weighting for security and compliance domains. `;
  md += `The overall score represents the Production Readiness index, computed as the arithmetic mean of all 7 dimension scores.\n\n`;
  md += `**Test Sources:**\n`;
  md += `- Module 3A: \`tests/enterprise/load/\` — API throughput, database concurrency, Redis performance, queue throughput, WebSocket throughput, AI throughput\n`;
  md += `- Module 3B: \`tests/enterprise/chaos/\` — Database failure, provider outage, WebSocket failure, Redis outage, worker crash, network latency\n`;
  md += `- Module 3C: \`tests/enterprise/security/\` — RLS verification, dependency scan, auth review, secret scanning, penetration test, container scan\n`;
  md += `- Module 3D: \`tests/enterprise/ai/\` — Golden answer regression, cost efficiency, hallucination rate, prompt regression, model benchmark, human handoff\n`;
  md += `- Module 3E: \`tests/enterprise/dr/\` — Database restore drill, failover testing, service restoration, point-in-time recovery\n`;
  md += `- Module 3F: \`tests/enterprise/compliance/\` + \`tests/enterprise/operations/\` — GDPR, data retention, privacy documentation, incident response, on-call procedures\n\n`;

  md += `---\n\n`;
  md += `*Report generated by Radha AI Enterprise Certification Pipeline*  \n`;
  md += `*© ${timestamp.getFullYear()} Radha AI. All rights reserved.*\n`;

  return md;
}

async function generateAndSave(): Promise<CertificationReport> {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const report = await generateCertificationReport();

  const jsonPath = path.join(RESULTS_DIR, "certification-report.json");
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));
  console.log(`JSON report saved: ${jsonPath}`);

  const mdContent = generateMarkdownReport(report);
  const mdPath = path.join(RESULTS_DIR, "certification-report.md");
  fs.writeFileSync(mdPath, mdContent, "utf-8");
  console.log(`Markdown report saved: ${mdPath}`);

  return report;
}

if (require.main === module) {
  generateAndSave()
    .then((report) => {
      console.log(`\nCertification report generated`);
      console.log(`Overall Score: ${report.scores.overall}/100`);
      process.exit(0);
    })
    .catch((err) => {
      console.error("Report generation failed:", err);
      process.exit(1);
    });
}

export { generateCertificationReport, generateAndSave, generateMarkdownReport };
export type { CertificationReport, ModuleSummary, Evidence, Risk };
