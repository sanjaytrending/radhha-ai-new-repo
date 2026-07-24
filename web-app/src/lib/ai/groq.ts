import OpenAI from 'openai';
import { ChatMessage, AIResponse, AIToolCall } from './openai';

/**
 * Calls the Groq API using the OpenAI SDK (OpenAI-compatible protocol).
 */
export async function callGroq(
  apiKey: string,
  model: string,
  messages: ChatMessage[],
  tools?: any[],
  signal?: AbortSignal
): Promise<AIResponse> {
  const groq = new OpenAI({
    apiKey,
    baseURL: 'https://api.groq.com/openai/v1',
  });

  const response = await groq.chat.completions.create({
    model: model || 'llama-3.3-70b-versatile',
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
          console.error('[Groq Tool Call Parse Error]:', e);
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
