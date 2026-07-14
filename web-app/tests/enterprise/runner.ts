import { spawn } from "child_process";
import path from "path";
import fs from "fs";

const RESULTS_DIR = path.join(__dirname, "results");

interface ModuleResult {
  module: string;
  testFile: string;
  passed: boolean;
  durationMs: number;
  error?: string;
}

function runModule(moduleDir: string): Promise<ModuleResult> {
  const runnerPath = path.join(__dirname, moduleDir, "runner.ts");
  const startTime = Date.now();

  return new Promise((resolve) => {
    const proc = spawn("npx", ["tsx", runnerPath], {
      stdio: "pipe",
      env: { ...process.env, NODE_ENV: "test" },
    });

    let stderr = "";
    proc.stderr.on("data", (data) => (stderr += data.toString()));

    proc.on("close", (code) => {
      resolve({
        module: moduleDir,
        testFile: `${moduleDir}/runner.ts`,
        passed: code === 0,
        durationMs: Date.now() - startTime,
        error: code !== 0 ? stderr.slice(0, 500) : undefined,
      });
    });

    proc.on("error", (err) => {
      resolve({
        module: moduleDir,
        testFile: `${moduleDir}/runner.ts`,
        passed: false,
        durationMs: Date.now() - startTime,
        error: err.message,
      });
    });
  });
}

async function runAll() {
  console.log("═══════════════════════════════════════════");
  console.log("  Radha AI — Enterprise Certification Suite");
  console.log("═══════════════════════════════════════════\n");

  fs.mkdirSync(RESULTS_DIR, { recursive: true });

  const modules = [
    { dir: "load", name: "Module 3A — Load Testing" },
    { dir: "chaos", name: "Module 3B — Chaos Engineering" },
    { dir: "security", name: "Module 3C — Security Validation" },
    { dir: "ai", name: "Module 3D — AI Quality Certification" },
    { dir: "dr", name: "Module 3E — Disaster Recovery Validation" },
    { dir: "compliance", name: "Module 3F — Compliance Validation" },
    { dir: "operations", name: "Module 3F — Operations Validation" },
  ];

  const results: ModuleResult[] = [];

  for (const mod of modules) {
    console.log(`\n━━━ ${mod.name} ━━━\n`);
    const result = await runModule(mod.dir);
    results.push(result);
    console.log(
      `\n${result.passed ? "✓" : "✗"} ${mod.name}: ${result.passed ? "PASSED" : "FAILED"} (${(result.durationMs / 1000).toFixed(1)}s)`
    );
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;

  console.log("\n═══════════════════════════════════════════");
  console.log("  Module Summary");
  console.log("═══════════════════════════════════════════\n");

  for (const r of results) {
    const icon = r.passed ? "✓" : "✗";
    console.log(`  ${icon} ${r.module}: ${r.passed ? "PASS" : "FAIL"} (${(r.durationMs / 1000).toFixed(1)}s)`);
  }

  console.log(`\n  Total: ${passed}/${results.length} modules passed`);

  const modulesPassed = failed === 0;

  const summary = {
    testSuite: "Radha AI Enterprise Certification Suite",
    timestamp: new Date().toISOString(),
    modules: modules.map((m) => m.name),
    totalModules: results.length,
    passed,
    failed,
    results,
    overallPassed: modulesPassed,
  };

  const reportPath = path.join(RESULTS_DIR, "enterprise-suite-summary.json");
  fs.writeFileSync(reportPath, JSON.stringify(summary, null, 2));
  console.log(`\nSuite summary: ${reportPath}`);

  // Generate certification report from accumulated results
  console.log("\n\n━━━ Module 3G — Generating Certification Report ━━━\n");
  const certRunner = path.join(__dirname, "certification", "runner.ts");
  const certProc = spawn("npx", ["tsx", certRunner], {
    stdio: "inherit",
    env: { ...process.env, NODE_ENV: "test" },
  });

  await new Promise<void>((resolve) => {
    certProc.on("close", () => resolve());
    certProc.on("error", () => resolve());
  });

  console.log("\n═══════════════════════════════════════════");
  console.log("  Enterprise Certification Suite Complete");
  console.log("═══════════════════════════════════════════\n");

  process.exit(modulesPassed ? 0 : 1);
}

runAll().catch((err) => {
  console.error("Enterprise suite failed:", err);
  process.exit(1);
});
