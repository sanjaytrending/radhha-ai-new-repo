import OpenAI from 'openai';
import { GoogleGenerativeAI } from '@google/generative-ai';

export interface AIEmbeddingResponse {
  embedding: number[];
  tokens: number;
  cost: number;
}

// ── RAG Similarity & Retrieval Configuration ─────────────────────────────────

/**
 * Minimum cosine similarity score for a chunk to be considered relevant.
 * Only chunks with similarity >= MIN_SIMILARITY_SCORE will be returned to the LLM.
 * Range: 0.0 to 1.0. Default: 0.25 (reasonable for text embeddings).
 * Configure via MIN_SIMILARITY_SCORE env var.
 */
const MIN_SIMILARITY_SCORE = parseFloat(process.env.MIN_SIMILARITY_SCORE || '0.25');

/**
 * Maximum number of RAG chunks to return to the LLM.
 * Configure via MAX_RAG_RESULTS env var.
 */
const MAX_RAG_RESULTS = parseInt(process.env.MAX_RAG_RESULTS || '5', 10);

/**
 * Computes cosine similarity between two vectors.
 * Returns a value between -1 and 1 (higher = more similar).
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const magnitude = Math.sqrt(normA) * Math.sqrt(normB);
  return magnitude === 0 ? 0 : dotProduct / magnitude;
}

/**
 * Filters and ranks chunks by similarity score.
 * Returns only chunks above the MIN_SIMILARITY_SCORE threshold,
 * limited to MAX_RAG_RESULTS, sorted by relevance descending.
 */
export function filterRelevantChunks(
  queryEmbedding: number[],
  chunks: Array<{ text: string; embedding: number[] }>
): Array<{ text: string; similarity: number }> {
  // Compute similarity scores
  const scored = chunks.map((chunk) => ({
    text: chunk.text,
    similarity: cosineSimilarity(queryEmbedding, chunk.embedding),
  }));

  // Filter by threshold, sort descending, limit
  return scored
    .filter((c) => c.similarity >= MIN_SIMILARITY_SCORE)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, MAX_RAG_RESULTS);
}

// Pricing table (Cost per token in USD)
const EMBEDDING_PRICING = {
  'text-embedding-3-small': 0.00000002, // OpenAI: $0.02 per 1M tokens
  'text-embedding-004': 0.00000001,      // Gemini: $0.01 per 1M tokens (estimate)
};

/**
 * Generates a vector embedding from a text chunk.
 * Estimates or retrieves prompt tokens and calculates estimated cost in USD.
 */
export async function generateEmbedding(
  provider: 'openai' | 'gemini' | 'xai' | 'groq' | 'grok',
  model: string,
  apiKey: string,
  text: string
): Promise<AIEmbeddingResponse> {
  let cleanProvider = provider.toLowerCase().trim();
  let cleanModel = model.toLowerCase().trim();
  let cleanApiKey = apiKey;

  if (cleanProvider === 'xai' || cleanProvider === 'groq' || cleanProvider === 'grok') {
    if (process.env.GEMINI_API_KEY) {
      cleanProvider = 'gemini';
      cleanModel = 'text-embedding-004';
      cleanApiKey = process.env.GEMINI_API_KEY;
    } else if (process.env.OPENAI_API_KEY) {
      cleanProvider = 'openai';
      cleanModel = 'text-embedding-3-small';
      cleanApiKey = process.env.OPENAI_API_KEY;
    } else {
      throw new Error('No API key configured for embedding fallback.');
    }
  }

  if (cleanProvider === 'openai') {
    const openai = new OpenAI({ apiKey: cleanApiKey });
    const response = await openai.embeddings.create({
      model: cleanModel || 'text-embedding-3-small',
      input: text,
    });

    const embedding = response.data[0].embedding;
    const tokens = response.usage?.prompt_tokens || Math.ceil(text.length / 4);
    
    // Calculate cost
    const rate = cleanModel.includes('text-embedding-3-small')
      ? EMBEDDING_PRICING['text-embedding-3-small']
      : 0.00000002;
    const cost = Number((tokens * rate).toFixed(8));

    return { embedding, tokens, cost };
  } else if (cleanProvider === 'gemini') {
    const genAI = new GoogleGenerativeAI(cleanApiKey);
    const selectedModel = cleanModel || 'text-embedding-004';
    const modelInstance = genAI.getGenerativeModel({ model: selectedModel });
    
    const result = await modelInstance.embedContent(text);
    const embedding = result.embedding.values;
    
    // Gemini embedContent doesn't return usage directly, estimate it
    const tokens = Math.ceil(text.length / 4);
    const rate = EMBEDDING_PRICING['text-embedding-004'];
    const cost = Number((tokens * rate).toFixed(8));

    return { embedding, tokens, cost };
  } else {
    throw new Error(`Unsupported embedding provider: ${provider}`);
  }
}
