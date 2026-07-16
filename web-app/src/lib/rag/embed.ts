import OpenAI from 'openai';
import { GoogleGenerativeAI } from '@google/generative-ai';

export interface AIEmbeddingResponse {
  embedding: number[];
  tokens: number;
  cost: number;
}

// Pricing table (Cost per token in USD)
const EMBEDDING_PRICING = {
  'text-embedding-3-small': 0.00000002, // OpenAI: $0.02 per 1M tokens
  'gemini-embedding-001': 0.00000001,      // Gemini: $0.01 per 1M tokens (estimate)
};

/**
 * Generates a vector embedding from a text chunk.
 * Estimates or retrieves prompt tokens and calculates estimated cost in USD.
 */
export async function generateEmbedding(
  provider: 'openai' | 'gemini' | 'xai' | 'groq' | 'grok',
  model: string,
  apiKey: string,
  text: string,
  dim: number = 1536
): Promise<AIEmbeddingResponse> {
  let cleanProvider = provider.toLowerCase().trim();
  let cleanModel = model.toLowerCase().trim();
  let cleanApiKey = apiKey;

  const mockAllowed =
    process.env.AI_ALLOW_MOCK_FALLBACK === 'true' ||
    (process.env.NODE_ENV === 'development' && process.env.AI_ALLOW_MOCK_FALLBACK !== 'false');

  const hasNoKeys = !cleanApiKey || cleanApiKey.trim() === '' || cleanApiKey === 'mock-key' || cleanApiKey.includes('placeholder') || cleanApiKey.includes('real-supabase-project-id');

  if (mockAllowed && hasNoKeys) {
    const mockEmbedding = Array.from({ length: dim }, () => Math.random() * 0.1);
    return {
      embedding: mockEmbedding,
      tokens: Math.ceil(text.length / 4),
      cost: 0,
    };
  }

  if (cleanProvider === 'xai' || cleanProvider === 'groq' || cleanProvider === 'grok') {
    if (process.env.GEMINI_API_KEY) {
      cleanProvider = 'gemini';
      cleanModel = 'gemini-embedding-001';
      cleanApiKey = process.env.GEMINI_API_KEY;
    } else if (process.env.OPENAI_API_KEY) {
      cleanProvider = 'openai';
      cleanModel = 'text-embedding-3-small';
      cleanApiKey = process.env.OPENAI_API_KEY;
    } else {
      throw new Error('No API key configured for embedding fallback.');
    }
  }

  let embedding: number[];
  let tokens: number;
  let cost: number;

  if (cleanProvider === 'openai') {
    const openai = new OpenAI({ apiKey: cleanApiKey });
    const response = await openai.embeddings.create({
      model: cleanModel || 'text-embedding-3-small',
      input: text,
      dimensions: dim,
    });

    embedding = response.data[0].embedding;
    tokens = response.usage?.prompt_tokens || Math.ceil(text.length / 4);

    // Calculate cost
    const rate = cleanModel.includes('text-embedding-3-small')
      ? EMBEDDING_PRICING['text-embedding-3-small']
      : 0.00000002;
    cost = Number((tokens * rate).toFixed(8));
  } else if (cleanProvider === 'gemini') {
    const genAI = new GoogleGenerativeAI(cleanApiKey);
    // NOTE: 'text-embedding-004' was removed from the Gemini API (404 on embedContent).
    // 'gemini-embedding-001' is the current replacement, but it returns 3072-dim
    // vectors by default while the `embeddings` table column is VECTOR(1536).
    // The model natively supports Matryoshka Representation Learning truncation via
    // `outputDimensionality`, so we request the configured dim directly instead of
    // embedding at full size and truncating client-side. Interface/retrieval/schema unchanged.
    const selectedModel = cleanModel || 'gemini-embedding-001';
    const modelInstance = genAI.getGenerativeModel({ model: selectedModel });

    const result = await modelInstance.embedContent({
      content: { role: 'user', parts: [{ text }] },
      outputDimensionality: dim,
    } as any);
    embedding = result.embedding.values;

    // Gemini embedContent doesn't return usage directly, estimate it
    tokens = Math.ceil(text.length / 4);
    const rate = EMBEDDING_PRICING['gemini-embedding-001'];
    cost = Number((tokens * rate).toFixed(8));
  } else {
    throw new Error(`Unsupported embedding provider: ${provider}`);
  }

  // Reject mismatched vectors before they ever reach an INSERT — a silent
  // dimension mismatch here would either fail the pgvector column constraint
  // loudly (fine) or, on a mock/permissive vector domain, corrupt the index
  // silently (not fine). Fail fast and let the caller mark the document failed.
  if (embedding.length !== dim) {
    throw new Error(
      `Embedding dimension mismatch: provider ${cleanProvider} returned ${embedding.length}-dim vector, expected ${dim}-dim (EMBEDDING_DIM).`
    );
  }

  return { embedding, tokens, cost };
}
