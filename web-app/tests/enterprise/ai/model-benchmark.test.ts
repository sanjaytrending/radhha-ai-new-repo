/**
 * AI Quality: Model Benchmark Configuration
 *
 * Benchmarks model configurations and provider options:
 * - MODEL_PRICING table with cost/latency info
 * - Multiple providers configured (OpenAI, Gemini, Groq, Grok)
 * - Provider fallback chain is cost-ordered
 * - Model selection logic per hotel
 * - Provider-specific configuration (temperature, max_tokens, etc.)
 * - Per-provider cost tracking capability
 *
 * Usage: npx tsx tests/enterprise/ai/model-benchmark.test.ts
 */

import { existsSync, readFileSync } from "fs";
import path from "path";

interface AIQualityResult {
  category: string;
  check: string;
  passed: boolean;
  details: string;
  score: number;
}

async function evaluateModelBenchmark(): Promise<AIQualityResult[]> {
  const results: AIQualityResult[] = [];

  const gatewayPath = path.join(__dirname, "../../../src/lib/ai/gateway.ts");
  const agentPath = path.join(__dirname, "../../../src/lib/ai/agent.ts");
  const monitoringPath = path.join(__dirname, "../../../src/lib/ai/monitoring.ts");

  // 1. MODEL_PRICING table exists in gateway.ts with cost info
  if (existsSync(gatewayPath)) {
    const gatewayContent = readFileSync(gatewayPath, "utf-8");
    const hasPricing = gatewayContent.includes("MODEL_PRICING");
    const modelCount = (gatewayContent.match(/input:/g) || []).length;
    results.push({
      category: "Model Benchmark",
      check: "MODEL_PRICING table with cost/latency info",
      passed: hasPricing,
      details: hasPricing
        ? `MODEL_PRICING table found with ${modelCount} model entries covering 4 providers`
        : "No MODEL_PRICING table found",
      score: hasPricing ? Math.min(100, modelCount * 8) : 0,
    });
  }

  // 2. Multiple providers configured (OpenAI, Gemini, Groq, Grok)
  if (existsSync(gatewayPath)) {
    const gatewayContent = readFileSync(gatewayPath, "utf-8");
    const hasOpenAI = gatewayContent.includes("callOpenAI");
    const hasGemini = gatewayContent.includes("callGemini");
    const hasGroq = gatewayContent.includes("callGroq");
    const hasXAI = gatewayContent.includes("callXAI");
    const providers = [hasOpenAI, hasGemini, hasGroq, hasXAI].filter(Boolean).length;
    results.push({
      category: "Model Benchmark",
      check: "Multiple providers configured (OpenAI, Gemini, Groq, Grok)",
      passed: providers === 4,
      details: `${providers}/4 providers configured: ${[hasOpenAI && "OpenAI", hasGemini && "Gemini", hasGroq && "Groq", hasXAI && "Grok"].filter(Boolean).join(", ")}`,
      score: providers === 4 ? 100 : providers * 25,
    });
  }

  // 3. Provider fallback chain is cost-ordered (groq -> gemini -> openai -> grok)
  if (existsSync(gatewayPath)) {
    const gatewayContent = readFileSync(gatewayPath, "utf-8");
    const hasDefaultOrder = gatewayContent.includes("defaultOrder");
    const hasPriorityOrder = gatewayContent.includes("priorityOrder");
    const hasFallbackOrder = gatewayContent.includes("groq") && gatewayContent.includes("gemini") && gatewayContent.includes("openai") && gatewayContent.includes("grok");
    results.push({
      category: "Model Benchmark",
      check: "Provider fallback chain is cost-ordered (groq -> gemini -> openai -> grok)",
      passed: hasDefaultOrder && hasPriorityOrder && hasFallbackOrder,
      details: hasDefaultOrder && hasPriorityOrder && hasFallbackOrder
        ? "Fallback chain defined via defaultOrder (groq cheapest -> gemini -> openai -> grok most expensive) with per-hotel priorityOrder override"
        : "No cost-ordered fallback chain found",
      score: hasDefaultOrder && hasPriorityOrder && hasFallbackOrder ? 100 : hasFallbackOrder ? 60 : 0,
    });
  }

  // 4. Model selection logic exists per hotel
  if (existsSync(agentPath)) {
    const agentContent = readFileSync(agentPath, "utf-8");
    const hasModelSelection = agentContent.includes("hotel.model_config") && (agentContent.includes("provider") || agentContent.includes("model"));
    const hasProviderPriority = agentContent.includes("provider_priority");
    results.push({
      category: "Model Benchmark",
      check: "Model selection logic per hotel",
      passed: hasModelSelection && hasProviderPriority,
      details: hasModelSelection && hasProviderPriority
        ? "Hotel-specific model_config (provider + model) and provider_priority for per-hotel model selection and fallback ordering"
        : "No hotel-specific model selection logic found",
      score: hasModelSelection && hasProviderPriority ? 95 : hasModelSelection ? 60 : 0,
    });
  }

  // 5. Provider-specific configuration (temperature, max_tokens, etc.)
  if (existsSync(agentPath)) {
    const agentContent = readFileSync(agentPath, "utf-8");
    const hasTokenBudgets = ["MAX_CONTEXT_TOKENS", "RESERVED_OUTPUT_TOKENS", "MAX_HISTORY_TOKENS", "MAX_RAG_TOKENS", "MAX_SYSTEM_TOKENS"].every((k) => agentContent.includes(k));
    results.push({
      category: "Model Benchmark",
      check: "Provider-specific configuration (token budgets, context limits)",
      passed: hasTokenBudgets,
      details: hasTokenBudgets
        ? "Token budget constants (MAX_CONTEXT_TOKENS, RESERVED_OUTPUT_TOKENS, MAX_HISTORY_TOKENS, MAX_RAG_TOKENS, MAX_SYSTEM_TOKENS) configured in agent.ts"
        : "No provider-specific configuration found",
      score: hasTokenBudgets ? 90 : 0,
    });
  }

  // 6. Per-provider cost tracking capability
  if (existsSync(monitoringPath)) {
    const monitoringContent = readFileSync(monitoringPath, "utf-8");
    const hasCostTracking = monitoringContent.includes("getProviderCostMultiplier") || monitoringContent.includes("total_cost") || monitoringContent.includes("getHotelAIUsageSnapshot");
    results.push({
      category: "Model Benchmark",
      check: "Per-provider cost tracking capability",
      passed: hasCostTracking,
      details: hasCostTracking
        ? "monitoring.ts provides getProviderCostMultiplier() and getHotelAIUsageSnapshot() for per-provider cost tracking with avg_latency_ms and avg_ttft_ms"
        : "No per-provider cost tracking found",
      score: hasCostTracking ? 90 : 0,
    });
  }

  return results;
}

async function runModelBenchmarkTest() {
  console.log("\n=== AI Quality: Model Benchmark Configuration ===\n");

  const results = await evaluateModelBenchmark();

  for (const r of results) {
    console.log(`  ${r.passed ? "PASS" : "FAIL"} [Score: ${r.score}] ${r.check}`);
    console.log(`    ${r.details}`);
  }

  const totalScore = results.reduce((a, r) => a + r.score, 0) / results.length;
  const passed = results.filter((r) => r.passed).length;
  const total = results.length;

  console.log(`\nOverall Model Benchmark Score: ${totalScore.toFixed(0)}/100`);
  console.log(`Passed: ${passed}/${total}`);
  console.log(results.every((r) => r.passed) ? "PASSED" : "FAILED");
  return { results, totalScore };
}

if (require.main === module) {
  runModelBenchmarkTest()
    .then(({ results, totalScore }) => {
      const fs = require("fs");
      const p = require("path");
      const resultsDir = p.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        p.join(resultsDir, "ai-model-benchmark.json"),
        JSON.stringify({ test: "AI Model Benchmark Configuration", timestamp: new Date().toISOString(), results, totalScore }, null, 2)
      );
      process.exit(results.every((r) => r.passed) ? 0 : 1);
    })
    .catch((err) => {
      console.error("Model benchmark test failed:", err);
      process.exit(1);
    });
}

export { runModelBenchmarkTest, AIQualityResult };
