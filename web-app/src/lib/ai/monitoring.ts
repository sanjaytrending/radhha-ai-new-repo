import { db } from "@/lib/db/client";
import { logger } from "@/lib/logger";

export interface AIBudgetConfig {
  hotelId: string;
  monthlyBudgetUsd: number;
  alertThreshold: number;
}

export interface AILatencyRecord {
  hotelId: string;
  provider: string;
  model: string;
  ttftMs: number;
  totalLatencyMs: number;
  promptTokens: number;
  completionTokens: number;
  cost: number;
  fallbackCount: number;
}

export interface AIBudgetStatus {
  hotelId: string;
  monthlyBudgetUsd: number;
  currentSpendUsd: number;
  usagePercent: number;
  remainingUsd: number;
  overBudget: boolean;
}

const BUDGET_CACHE = new Map<string, AIBudgetConfig>();
const BUDGET_CACHE_TTL = 5 * 60 * 1000;
let lastBudgetFetch = 0;

export async function loadBudgetConfigs(): Promise<AIBudgetConfig[]> {
  try {
    const res = await db.query(
      `SELECT hotel_id, 
              COALESCE(ai_monthly_budget, 100) as monthly_budget,
              COALESCE(ai_budget_alert_threshold, 80) as alert_threshold
       FROM hotels WHERE ai_monthly_budget IS NOT NULL`
    );
    return res.rows.map((r: any) => ({
      hotelId: r.hotel_id,
      monthlyBudgetUsd: Number(r.monthly_budget),
      alertThreshold: Number(r.alert_threshold),
    }));
  } catch {
    return [];
  }
}

export async function checkHotelBudget(hotelId: string): Promise<AIBudgetStatus | null> {
  const now = Date.now();
  if (now - lastBudgetFetch > BUDGET_CACHE_TTL) {
    const configs = await loadBudgetConfigs();
    BUDGET_CACHE.clear();
    for (const c of configs) {
      BUDGET_CACHE.set(c.hotelId, c);
    }
    lastBudgetFetch = now;
  }

  const config = BUDGET_CACHE.get(hotelId);
  if (!config) return null;

  const res = await db.tenantQuery(
    hotelId,
    `SELECT COALESCE(SUM(cost), 0) as monthly_cost
     FROM ai_token_logs
     WHERE created_at >= date_trunc('month', NOW())`,
    undefined,
    undefined,
    "system"
  );

  const currentSpendUsd = Number(res.rows[0]?.monthly_cost ?? 0);
  const usagePercent = (currentSpendUsd / config.monthlyBudgetUsd) * 100;

  if (usagePercent >= config.alertThreshold) {
    logger.warn({
      type: "ai_budget_alert",
      hotel_id: hotelId,
      current_spend: currentSpendUsd,
      budget: config.monthlyBudgetUsd,
      usage_percent: usagePercent,
    }, `AI budget alert for hotel ${hotelId}: ${usagePercent.toFixed(1)}% used`);
  }

  return {
    hotelId,
    monthlyBudgetUsd: config.monthlyBudgetUsd,
    currentSpendUsd,
    usagePercent,
    remainingUsd: Math.max(0, config.monthlyBudgetUsd - currentSpendUsd),
    overBudget: currentSpendUsd >= config.monthlyBudgetUsd,
  };
}

export async function recordAILatency(record: AILatencyRecord): Promise<void> {
  try {
    await db.tenantQuery(
      record.hotelId,
      `UPDATE ai_token_logs
       SET response_time_ms = $1,
           ttft_ms = $2,
           fallback_count = $3
       WHERE hotel_id = $4
         AND created_at >= NOW() - INTERVAL '1 minute'
         AND provider = $5
         AND model = $6
         AND prompt_tokens = $7
         AND completion_tokens = $8
       ORDER BY created_at DESC
       LIMIT 1`,
      [
        record.totalLatencyMs,
        record.ttftMs,
        record.fallbackCount,
        record.hotelId,
        record.provider,
        record.model,
        record.promptTokens,
        record.completionTokens,
      ],
      undefined,
      "system"
    );
  } catch (err) {
    logger.error({ type: "ai_latency_record_error", error: String(err) }, "Failed to record AI latency");
  }
}

export function getProviderCostMultiplier(provider: string): number {
  const multipliers: Record<string, number> = {
    openai: 1.0,
    gemini: 0.3,
    groq: 0.2,
    grok: 2.0,
    xai: 2.0,
  };
  return multipliers[provider] ?? 1.0;
}

export async function getHotelAIUsageSnapshot(hotelId: string, days: number = 30) {
  try {
    const res = await db.tenantQuery(
      hotelId,
      `SELECT provider,
              model_name,
              COUNT(*) as request_count,
              SUM(prompt_tokens) as total_prompt_tokens,
              SUM(completion_tokens) as total_completion_tokens,
              SUM(cost) as total_cost,
              AVG(response_time_ms) as avg_latency_ms,
              AVG(ttft_ms) as avg_ttft_ms
       FROM ai_token_logs
       WHERE created_at >= NOW() - ($1 || ' days')::INTERVAL
       GROUP BY provider, model_name
       ORDER BY total_cost DESC`,
      [String(days)],
      undefined,
      "system"
    );
    return res.rows;
  } catch {
    return [];
  }
}
