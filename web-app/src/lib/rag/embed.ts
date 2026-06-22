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
  'text-embedding-004': 0.00000001,      // Gemini: $0.01 per 1M tokens (estimate)
};

/**
 * Generates a vector embedding from a text chunk.
 * Estimates or retrieves prompt tokens and calculates estimated cost in USD.
 */
export async function generateEmbedding(
  provider: 'openai' | 'gemini',
  model: string,
  apiKey: string,
  text: string
): Promise<AIEmbeddingResponse> {
  const cleanProvider = provider.toLowerCase().trim();
  const cleanModel = model.toLowerCase().trim();

  if (cleanProvider === 'openai') {
    const openai = new OpenAI({ apiKey });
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
    const genAI = new GoogleGenerativeAI(apiKey);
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
