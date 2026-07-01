import { callOpenAI, ChatMessage, AIResponse } from './openai';
import { callGemini } from './gemini';
import { callXAI } from './xai';
import { callGroq } from './groq';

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
  'gemini-2.0-flash': {
    input: 0.000000075, // $0.075 per 1M tokens
    output: 0.000000300, // $0.30 per 1M tokens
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
  const pricing = MODEL_PRICING[cleanModelName] || { input: 0, output: 0 };
  
  const inputCost = promptTokens * pricing.input;
  const outputCost = completionTokens * pricing.output;
  return Number((inputCost + outputCost).toFixed(6));
}

/**
 * Main routing prompt call to invoke the configured AI Provider.
 * Implements global fallback logic: Grok (xai) -> Groq -> Gemini -> OpenAI.
 */
export async function executeAIAgent(
  provider: 'openai' | 'gemini' | 'xai' | 'groq',
  model: string,
  apiKey: string,
  messages: ChatMessage[],
  tools?: any[]
): Promise<AIResponse> {
  const grokApiKey = process.env.XAI_API_KEY || '';
  const grokEnabled = process.env.GROK_ENABLED !== 'false';
  const groqApiKey = process.env.GROQ_API_KEY || '';
  const geminiApiKey = process.env.GEMINI_API_KEY || '';
  const openaiApiKey = process.env.OPENAI_API_KEY || '';

  // Construct the sequence of providers to try
  const queue: Array<{
    provider: 'openai' | 'gemini' | 'xai' | 'groq';
    model: string;
    apiKey: string;
  }> = [];

  // 1. Grok (Priority 1)
  if (grokApiKey && grokEnabled) {
    queue.push({
      provider: 'xai',
      model: provider === 'xai' ? model : 'grok-2-1212',
      apiKey: grokApiKey
    });
  }

  // 1b. Groq (Priority 1.5)
  if (groqApiKey) {
    queue.push({
      provider: 'groq',
      model: provider === 'groq' ? model : 'llama-3.3-70b-versatile',
      apiKey: groqApiKey
    });
  }

  // 2. Gemini (Priority 2)
  if (geminiApiKey || (provider === 'gemini' && apiKey)) {
    queue.push({
      provider: 'gemini',
      model: provider === 'gemini' ? model : 'gemini-2.0-flash',
      apiKey: provider === 'gemini' ? apiKey : geminiApiKey
    });
  }

  // 3. OpenAI (Priority 3)
  if (openaiApiKey || (provider === 'openai' && apiKey)) {
    queue.push({
      provider: 'openai',
      model: provider === 'openai' ? model : 'gpt-4o',
      apiKey: provider === 'openai' ? apiKey : openaiApiKey
    });
  }

  // 4. Any other configured provider or fallback check
  const isAlreadyQueued = queue.some(q => q.provider === provider);
  if (!isAlreadyQueued && apiKey) {
    queue.push({
      provider,
      model,
      apiKey
    });
  }

  // Dedup queue based on provider to avoid duplicate calls
  const uniqueQueue: typeof queue = [];
  const seenProviders = new Set<string>();
  for (const item of queue) {
    if (!seenProviders.has(item.provider)) {
      seenProviders.add(item.provider);
      uniqueQueue.push(item);
    }
  }

  let lastError: any = null;
  for (const item of uniqueQueue) {
    try {
      let result: AIResponse;
      if (item.provider === 'openai') {
        result = await callOpenAI(item.apiKey, item.model, messages, tools);
      } else if (item.provider === 'gemini') {
        result = await callGemini(item.apiKey, item.model, messages, tools);
      } else if (item.provider === 'xai') {
        result = await callXAI(item.apiKey, item.model, messages, tools);
      } else if (item.provider === 'groq') {
        result = await callGroq(item.apiKey, item.model, messages, tools);
      } else {
        throw new Error(`Unsupported AI Provider: ${item.provider}`);
      }

      // Attach the successfully used provider and model details
      result.provider = item.provider;
      result.model = item.model;
      return result;
    } catch (err: any) {
      console.error(`[AI Gateway Fallback] Provider ${item.provider} failed:`, err.message || err);
      lastError = err;
    }
  }

  throw lastError || new Error('All AI providers failed in fallback routing.');
}

export type { ChatMessage, AIResponse, AIToolCall } from './openai';
