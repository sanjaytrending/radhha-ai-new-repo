import OpenAI from 'openai';

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface AIToolCall {
  id: string;
  name: string;
  arguments: any;
}

export interface AIResponse {
  text: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
  };
  toolCalls?: AIToolCall[];
  provider?: 'openai' | 'gemini' | 'xai' | 'groq' | 'grok';
  model?: string;
  responseTimeMs?: number;
  ttftMs?: number;
  fallbackCount?: number;
}

export async function callOpenAI(
  apiKey: string,
  model: string,
  messages: ChatMessage[],
  tools?: any[],
  signal?: AbortSignal
): Promise<AIResponse> {
  const isOpenRouter = apiKey.startsWith('sk-or-');
  const baseURL = isOpenRouter ? 'https://openrouter.ai/api/v1' : (process.env.OPENAI_BASE_URL || undefined);
  const openai = new OpenAI({ apiKey, baseURL });

  let targetModel = model || 'gpt-4o';
  if (isOpenRouter && targetModel === 'gpt-4o') {
    targetModel = 'openai/gpt-4o';
  }

  const startTime = Date.now();
  const response = await openai.chat.completions.create({
    model: targetModel,
    messages: messages.map(m => ({
      role: m.role,
      content: m.content,
    })),
    tools: tools,
    tool_choice: tools ? 'auto' : undefined,
    max_tokens: isOpenRouter ? 2048 : undefined,
  }, { signal });
  const ttftMs = Date.now() - startTime;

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
          console.error('[OpenAI Tool Call Parse Error]:', e);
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
    ttftMs,
  };
}
