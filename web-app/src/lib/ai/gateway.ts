import { callOpenAI, ChatMessage, AIResponse } from './openai';
import { callGemini } from './gemini';
import { callXAI } from './xai';
import { callGroq } from './groq';
import { logger } from '@/lib/logger';

/**
 * Provider Health & Reliability Layer
 * -----------------------------------
 * Each provider is tracked in-memory with a circuit-breaker-style health state.
 * Failed calls trip the breaker; successful calls reset it. When a provider is
 * "unhealthy" it is skipped in the fallback queue so the gateway never wastes
 * latency on a provider that is known to be down. State is per-process (Node
 * serverless instance) with a short TTL so it recovers automatically.
 */

interface ProviderHealth {
  state: 'healthy' | 'degraded' | 'unhealthy';
  consecutiveFailures: number;
  lastFailureAt: number;
  lastSuccessAt: number;
}

const providerHealth: Record<string, ProviderHealth> = {};
const HEALTH_TTL_MS = 60_000; // re-attempt after 60s
const FAILURE_THRESHOLD = 3;

function getHealth(provider: string): ProviderHealth {
  if (!providerHealth[provider]) {
    providerHealth[provider] = {
      state: 'healthy',
      consecutiveFailures: 0,
      lastFailureAt: 0,
      lastSuccessAt: Date.now(),
    };
  }
  return providerHealth[provider];
}

function isProviderHealthy(provider: string): boolean {
  const h = getHealth(provider);
  if (h.state === 'healthy') return true;
  // Allow a retry after TTL elapsed (half-open probe)
  if (Date.now() - h.lastFailureAt >= HEALTH_TTL_MS) {
    h.state = 'healthy';
    h.consecutiveFailures = 0;
    return true;
  }
  return false;
}

/**
 * Snapshot of the in-memory circuit-breaker state for every provider tracked in
 * this process. Read-only; used by health/observability endpoints to surface
 * whether the gateway is currently skipping a provider in the fallback queue.
 */
export interface ProviderHealthSnapshot extends ProviderHealth {
  provider: string;
  isHealthy: boolean;
}

export function getProviderHealthSnapshot(): ProviderHealthSnapshot[] {
  return Object.keys(providerHealth).map((provider) => {
    const h = providerHealth[provider];
    const isHealthy =
      h.state === 'healthy' || (Date.now() - h.lastFailureAt >= HEALTH_TTL_MS);
    return { provider, ...h, isHealthy };
  });
}

function recordProviderSuccess(provider: string): void {
  const h = getHealth(provider);
  h.state = 'healthy';
  h.consecutiveFailures = 0;
  h.lastSuccessAt = Date.now();
}

function recordProviderFailure(provider: string): void {
  const h = getHealth(provider);
  h.consecutiveFailures += 1;
  h.lastFailureAt = Date.now();
  if (h.consecutiveFailures >= FAILURE_THRESHOLD) {
    h.state = 'unhealthy';
    logger.warn({ type: 'ai_provider_unhealthy', provider }, `Provider ${provider} marked unhealthy after ${h.consecutiveFailures} consecutive failures`);
  } else if (h.consecutiveFailures >= 1) {
    h.state = 'degraded';
  }
}

/** Per-call retry with exponential backoff + jitter (only on transient errors). */
async function withRetry<T>(
  fn: () => Promise<T>,
  provider: string,
  opts: { retries?: number; baseDelayMs?: number; timeoutMs?: number } = {}
): Promise<T> {
  const retries = opts.retries ?? 2;
  const baseDelay = opts.baseDelayMs ?? 400;
  let lastErr: any;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const result = await fn();
      recordProviderSuccess(provider);
      return result;
    } catch (err: any) {
      lastErr = err;
      const isTransient =
        err?.code === 'ECONNRESET' ||
        err?.code === 'ETIMEDOUT' ||
        err?.code === 'ENOTFOUND' ||
        err?.message?.includes('timeout') ||
        err?.message?.includes('network') ||
        err?.status === 429 ||
        (err?.status >= 500 && err?.status < 600);
      if (!isTransient || attempt === retries) {
        recordProviderFailure(provider);
        throw err;
      }
      const jitter = Math.random() * 100;
      const backoff = baseDelay * Math.pow(2, attempt) + jitter;
      logger.warn({ type: 'ai_provider_retry', provider, attempt: attempt + 1, backoffMs: Math.round(backoff) }, `Retrying provider ${provider} after transient error`);
      await new Promise((r) => setTimeout(r, backoff));
    }
  }
  throw lastErr;
}

// Pricing table (Cost per token in USD)
const MODEL_PRICING: Record<string, { input: number; output: number }> = {
  'gpt-4o': {
    input: 0.0000025, // $2.50 per 1M tokens
    output: 0.0000100, // $10.00 per 1M tokens
  },
  'gemini-2.5-pro': {
    input: 0.00000125, // $1.25 per 1M tokens (estimate)
    output: 0.00000500, // $5.00 per 1M tokens (estimate)
  },
  'gemini-2.0-pro': {
    input: 0.00000125, // $1.25 per 1M tokens
    output: 0.00000500, // $5.00 per 1M tokens
  },
  'gemini-1.5-pro': {
    input: 0.00000125,
    output: 0.00000500,
  },
  'gemini-3.6-flash': {
    input: 0.000000150, // $0.15 per 1M tokens
    output: 0.000000600, // $0.60 per 1M tokens
  },
  'gemini-2.5-flash': {
    input: 0.000000150,
    output: 0.000000600,
  },
  'gemini-2.0-flash': {
    // DEPRECATED — gemini-2.0-flash was removed by Google; kept for cost-log compatibility only
    input: 0.000000075,
    output: 0.000000300,
  },
  'gemini-1.5-flash': {
    input: 0.000000075, // $0.075 per 1M tokens
    output: 0.0000003, // $0.30 per 1M tokens
  },
  'grok-2-1212': {
    input: 0.0000020, // $2.00 per 1M tokens
    output: 0.0000100, // $10.00 per 1M tokens
  },
  'grok-beta': {
    input: 0.0000020, // $2.00 per 1M tokens
    output: 0.0000100, // $10.00 per 1M tokens
  },
  'llama-3.3-70b-versatile': {
    input: 0.00000059, // $0.59 per 1M tokens
    output: 0.00000079, // $0.79 per 1M tokens
  },
  'llama-3.1-8b-instant': {
    input: 0.00000005, // $0.05 per 1M tokens
    output: 0.00000008, // $0.08 per 1M tokens
  }
};

/**
 * Calculates estimated USD cost of an LLM transaction.
 */
export function calculateAICost(
  model: string,
  promptTokens: number,
  completionTokens: number
): number {
  const cleanModelName = model.toLowerCase().trim();
  const pricing = MODEL_PRICING[cleanModelName];
  if (!pricing) {
    logger.warn({ type: 'ai_cost_no_pricing', model }, `No pricing entry for model "${model}"`);
    return 0;
  }

  const inputCost = promptTokens * pricing.input;
  const outputCost = completionTokens * pricing.output;
  return Number((inputCost + outputCost).toFixed(6));
}

/**
 * Detects common placeholder/dummy API key patterns that will never authenticate.
 */
export function isPlaceholderKey(key: string): boolean {
  if (process.env.NODE_ENV === 'test') return false;
  if (!key || key.length < 20) return true;
  const lower = key.toLowerCase();
  // Common placeholder patterns
  if (/^sk-proj-[a-z]\d[a-z]\d[a-z]\d/.test(lower)) return true; // sk-proj-a1b2c3d4...
  if (lower.includes('placeholder')) return true;
  if (lower.includes('your-') || lower.includes('replace')) return true;
  if (lower.includes('mock') || lower.includes('fake')) return true;
  if (/^sk-\.{3}$/.test(key)) return true; // sk-...
  return false;
}

/**
 * Main routing prompt call to invoke the configured AI Provider.
 * Implements global fallback logic: Groq -> Gemini -> OpenAI -> Grok (xAI).
 */
export async function executeAIAgent(
  provider: 'openai' | 'gemini' | 'xai' | 'groq' | 'grok',
  model: string,
  apiKey: string,
  messages: ChatMessage[],
  tools?: any[],
  priorityOrder?: string[]
): Promise<AIResponse> {
  const grokApiKey = process.env.XAI_API_KEY || '';
  const grokEnabled = process.env.GROK_ENABLED !== 'false';
  const groqApiKey = process.env.GROQ_API_KEY || '';
  const geminiApiKey = process.env.GEMINI_API_KEY || '';
  let openaiApiKey = process.env.OPENAI_API_KEY || '';
  if (!openaiApiKey || isPlaceholderKey(openaiApiKey)) {
    openaiApiKey = process.env.OPENROUTER_API_KEY || '';
  }

  // Use hotel priority order if provided, otherwise default priority order:
  // 1. Gemini, 2. OpenAI, 3. Groq, 4. Grok (xAI)
  const defaultOrder = ['gemini', 'openai', 'groq', 'grok'];
  const finalOrder = (priorityOrder && priorityOrder.length > 0) ? priorityOrder : defaultOrder;

  const queue: Array<{
    provider: 'openai' | 'gemini' | 'xai' | 'groq' | 'grok';
    model: string;
    apiKey: string;
  }> = [];

  for (const prov of finalOrder) {
    const cleanProv = prov.toLowerCase().trim();
    const providerKey = cleanProv === 'grok' ? 'xai' : cleanProv;

    // Skip providers that are currently marked unhealthy (circuit-breaker half-open
    // probe window). This avoids wasting latency on a known-down provider.
    if (!isProviderHealthy(providerKey)) {
      logger.warn({ type: 'ai_gateway_provider_skipped', provider: providerKey }, `Skipping ${providerKey} — currently unhealthy`);
      continue;
    }

    if (cleanProv === 'groq' && groqApiKey && !isPlaceholderKey(groqApiKey)) {
      queue.push({
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        apiKey: groqApiKey
      });
    } else if (cleanProv === 'gemini' && geminiApiKey && !isPlaceholderKey(geminiApiKey)) {
      queue.push({
        provider: 'gemini',
        model: 'gemini-3.6-flash',
        apiKey: geminiApiKey
      });
    } else if (cleanProv === 'openai' && openaiApiKey && !isPlaceholderKey(openaiApiKey)) {
      queue.push({
        provider: 'openai',
        model: 'gpt-4o',
        apiKey: openaiApiKey
      });
    } else if ((cleanProv === 'grok' || cleanProv === 'xai') && grokApiKey && grokEnabled && !isPlaceholderKey(grokApiKey)) {
      queue.push({
        provider: 'xai',
        model: 'grok-2-1212',
        apiKey: grokApiKey
      });
    } else if (cleanProv === 'openai' && openaiApiKey && isPlaceholderKey(openaiApiKey)) {
      logger.warn({ type: 'ai_gateway_placeholder_key', provider: 'openai' }, 'OpenAI key detected as placeholder — skipping.');
    }
  }

  // Filter out any default instance of the requested provider from the fallback queue
  // so we can prepend the custom model/provider configuration at the head of the queue.
  const targetProvider = provider === 'grok' ? 'xai' : provider;
  const filteredQueue = queue.filter(q => q.provider !== targetProvider);

  const resolvedApiKey = apiKey || (
    targetProvider === 'gemini' ? geminiApiKey :
    targetProvider === 'openai' ? openaiApiKey :
    targetProvider === 'groq' ? groqApiKey :
    targetProvider === 'xai' ? grokApiKey : ''
  );

  if (resolvedApiKey && !isPlaceholderKey(resolvedApiKey)) {
    filteredQueue.unshift({
      provider: targetProvider,
      model,
      apiKey: resolvedApiKey
    });
  }

  // Dedup queue based on provider to avoid duplicate calls
  const uniqueQueue: typeof queue = [];
  const seenProviders = new Set<string>();
  for (const item of filteredQueue) {
    const key = item.provider === 'xai' ? 'grok' : item.provider;
    if (!seenProviders.has(key)) {
      seenProviders.add(key);
      uniqueQueue.push(item);
    }
  }

  const startTime = Date.now();
  let fallbackCount = 0;
  let lastError: any = null;

  // Provider timeout: configurable via AI_GATEWAY_TIMEOUT_MS, default 8000ms (5–8s range).
  const timeoutMs = parseInt(process.env.AI_GATEWAY_TIMEOUT_MS || '8000', 10);

  if (uniqueQueue.length > 0) {
    logger.info({ type: 'ai_gateway_queue', queue: uniqueQueue.map(q => q.provider).join(' -> ') }, 'Provider queue selected');
  }

  for (const item of uniqueQueue) {
    // AbortController cancels the underlying provider fetch on timeout so requests
    // never hang after the gateway has already moved on to the next provider.
    const controller = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          controller.abort();
          reject(new Error(`Timeout: Provider ${item.provider} exceeded ${timeoutMs}ms`));
        }, timeoutMs);
      });

      logger.info({ type: 'ai_gateway_request', provider: item.provider, model: item.model }, `Sending request to ${item.provider}`);

      const callPromise = withRetry(
        () => {
          if (item.provider === 'openai') {
            return callOpenAI(item.apiKey, item.model, messages, tools, controller.signal);
          } else if (item.provider === 'gemini') {
            return callGemini(item.apiKey, item.model, messages, tools, controller.signal);
          } else if (item.provider === 'xai' || item.provider === 'grok') {
            return callXAI(item.apiKey, item.model, messages, tools, controller.signal);
          } else if (item.provider === 'groq') {
            return callGroq(item.apiKey, item.model, messages, tools, controller.signal);
          } else {
            throw new Error(`Unsupported AI Provider: ${item.provider}`);
          }
        },
        item.provider === 'xai' ? 'grok' : item.provider,
        { retries: 2, baseDelayMs: 400, timeoutMs }
      );

      const result = await Promise.race([callPromise, timeoutPromise]);

      const totalLatency = Date.now() - startTime;

      result.provider = item.provider === 'xai' ? 'grok' : item.provider;
      result.model = item.model;
      result.responseTimeMs = totalLatency;
      if (!result.ttftMs) {
        result.ttftMs = totalLatency;
      }
      result.fallbackCount = fallbackCount;

      logger.info({
        type: 'ai_gateway_result',
        provider: result.provider,
        model: result.model,
        totalLatencyMs: totalLatency,
        ttftMs: result.ttftMs,
        fallbackCount,
        promptTokens: result.usage?.promptTokens,
        completionTokens: result.usage?.completionTokens,
      }, `AI gateway success: ${result.provider}/${result.model} in ${totalLatency}ms`);

      return result;
    } catch (err: any) {
      logger.error({ type: 'ai_gateway_fallback', provider: item.provider, error: err.message || String(err) }, `Provider ${item.provider} failed, fallback #${fallbackCount + 1}`);
      lastError = err;
      fallbackCount++;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      // Cancel any still-pending underlying request (no-op if already settled).
      if (!controller.signal.aborted) controller.abort();
    }
  }

  // ── Honest failure handling (Item 3a) ──
  // The "Mock Mode" canned reply is a DEVELOPMENT-ONLY convenience. In production
  // (and test) we must never fabricate an AI answer and persist it as a real reply.
  // Throw instead so the caller can surface a real error / escalate to a human.
  // Set AI_ALLOW_MOCK_FALLBACK=false to force-disable the mock even in development.
  const mockAllowed =
    process.env.AI_ALLOW_MOCK_FALLBACK === 'true' ||
    (process.env.NODE_ENV === 'development' && process.env.AI_ALLOW_MOCK_FALLBACK !== 'false');

  if (!mockAllowed) {
    throw lastError || new Error('All AI providers failed and mock fallback is disabled outside development.');
  }

  logger.warn({ type: 'ai_gateway_mock_fallback' }, 'All AI providers failed. Falling back to Mock Mode (development only).');

  // Realistic mock response matching the hotel context
  const mockResponse = `Running in Mock Mode.\n\nHello! I am JJ Nexus. I'm currently running in offline mock mode, so I cannot check live availability or make real bookings right now. However, I can help answer general questions about the hotel, our room types (like Deluxe, Suite), and our policies.\n\nHow can I assist you today?`;

  const mockLatency = Date.now() - startTime;
  return {
    text: mockResponse,
    usage: { promptTokens: 10, completionTokens: 50 },
    provider: 'mock' as any,
    model: 'mock-fallback',
    responseTimeMs: mockLatency,
    ttftMs: mockLatency,
    fallbackCount
  };
}

export type { ChatMessage, AIResponse, AIToolCall } from './openai';
