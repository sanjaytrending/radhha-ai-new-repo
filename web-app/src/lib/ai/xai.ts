import OpenAI from 'openai';
import { ChatMessage, AIResponse, AIToolCall } from './openai';

/**
 * Calls the xAI Grok API using the OpenAI SDK (OpenAI-compatible protocol).
 */
export async function callXAI(
  apiKey: string,
  model: string,
  messages: ChatMessage[],
  tools?: any[],
  signal?: AbortSignal
): Promise<AIResponse> {
  // Initialize OpenAI client with xAI base URL
  const xai = new OpenAI({
    apiKey,
    baseURL: 'https://api.x.ai/v1',
  });

  const response = await xai.chat.completions.create({
    model: model || 'grok-2-1212',
    messages: messages.map(m => ({
      role: m.role,
      content: m.content,
    })),
    tools: tools,
    tool_choice: tools ? 'auto' : undefined,
  }, { signal });

  const choice = response.choices[0];
  const text = choice.message.content || '';
  const usage = response.usage || { prompt_tokens: 0, completion_tokens: 0 };

  const toolCalls: AIToolCall[] = [];
  if (choice.message.tool_calls) {
    for (const tc of choice.message.tool_calls) {
      if (tc.type === 'function') {
        try {
          toolCalls.push({
            id: tc.id,
            name: tc.function.name,
            arguments: JSON.parse(tc.function.arguments),
          });
        } catch (e) {
          console.error('[xAI Tool Call Parse Error]:', e);
        }
      }
    }
  }

  return {
    text,
    usage: {
      promptTokens: usage.prompt_tokens,
      completionTokens: usage.completion_tokens,
    },
    toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
  };
}
