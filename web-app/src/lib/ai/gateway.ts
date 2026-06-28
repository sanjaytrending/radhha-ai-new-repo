import { callOpenAI, ChatMessage, AIResponse } from './openai';
import { callGemini } from './gemini';
import { callXAI } from './xai';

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
 */
export async function executeAIAgent(
  provider: 'openai' | 'gemini' | 'xai',
  model: string,
  apiKey: string,
  messages: ChatMessage[],
  tools?: any[]
): Promise<AIResponse> {
  const cleanProvider = provider.toLowerCase().trim();
  
  if (cleanProvider === 'openai') {
    return callOpenAI(apiKey, model, messages, tools);
  } else if (cleanProvider === 'gemini') {
    return callGemini(apiKey, model, messages, tools);
  } else if (cleanProvider === 'xai') {
    return callXAI(apiKey, model, messages, tools);
  } else {
    throw new Error(`Unsupported AI Provider: ${provider}`);
  }
}
export type { ChatMessage, AIResponse, AIToolCall } from './openai';
