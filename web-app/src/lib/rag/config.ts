import { getHotelConfig } from '@/lib/db';

export interface ResolvedEmbeddingConfig {
  provider: 'openai' | 'gemini';
  model: string;
  apiKey: string;
  dim: number;
}

function defaultModelFor(provider: 'openai' | 'gemini'): string {
  return provider === 'openai' ? 'text-embedding-3-small' : 'gemini-embedding-001';
}

/**
 * Single source of truth for which embedding provider/model/key/dimension to use.
 * Replaces the duplicated provider-fallback blocks that used to be copy-pasted
 * across every ingestion/search/correction call site.
 *
 * Resolution order:
 * 1. EMBEDDING_PROVIDER env var, if set and its API key is configured — a deployment-wide pin.
 * 2. The hotel's own chat provider, if it's natively an embedding provider (openai).
 * 3. Gemini (if GEMINI_API_KEY set) — matches the resilience behavior already relied on
 *    for xai/groq/grok hotels, which aren't real embedding providers.
 * 4. OpenAI (if OPENAI_API_KEY set).
 */
export async function resolveEmbeddingConfig(hotelId: string): Promise<ResolvedEmbeddingConfig> {
  const dim = parseInt(process.env.EMBEDDING_DIM || '1536', 10);
  const envProvider = (process.env.EMBEDDING_PROVIDER || '').toLowerCase().trim() as 'openai' | 'gemini' | '';
  const envModel = process.env.EMBEDDING_MODEL;

  if (envProvider === 'openai' && process.env.OPENAI_API_KEY) {
    return { provider: 'openai', model: envModel || defaultModelFor('openai'), apiKey: process.env.OPENAI_API_KEY, dim };
  }
  if (envProvider === 'gemini' && process.env.GEMINI_API_KEY) {
    return { provider: 'gemini', model: envModel || defaultModelFor('gemini'), apiKey: process.env.GEMINI_API_KEY, dim };
  }

  const hotel = await getHotelConfig(hotelId);
  const hotelProvider = hotel?.model_config?.provider;

  if (hotelProvider === 'openai' && process.env.OPENAI_API_KEY) {
    return { provider: 'openai', model: envModel || defaultModelFor('openai'), apiKey: process.env.OPENAI_API_KEY, dim };
  }
  if (process.env.GEMINI_API_KEY) {
    return { provider: 'gemini', model: envModel || defaultModelFor('gemini'), apiKey: process.env.GEMINI_API_KEY, dim };
  }
  if (process.env.OPENAI_API_KEY) {
    return { provider: 'openai', model: envModel || defaultModelFor('openai'), apiKey: process.env.OPENAI_API_KEY, dim };
  }

  throw new Error('No embedding-capable API key configured (need GEMINI_API_KEY or OPENAI_API_KEY).');
}
