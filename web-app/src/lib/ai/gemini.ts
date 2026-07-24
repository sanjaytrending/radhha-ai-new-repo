import { GoogleGenerativeAI } from '@google/generative-ai';
import { ChatMessage, AIResponse, AIToolCall } from './openai';

export async function callGemini(
  apiKey: string,
  modelName: string,
  messages: ChatMessage[],
  tools?: any[],
  signal?: AbortSignal
): Promise<AIResponse> {
  const genAI = new GoogleGenerativeAI(apiKey);

  // Extract system message if present
  const systemMessage = messages.find(m => m.role === 'system');
  const systemInstruction = systemMessage ? systemMessage.content : undefined;

  // Filter out system message and format history for Gemini
  const chatHistory = messages
    .filter(m => m.role !== 'system')
    .map(m => {
      // Map 'assistant' role to 'model' for Gemini compatibility
      const role = m.role === 'assistant' ? 'model' : 'user';
      return {
        role,
        parts: [{ text: m.content }],
      };
    });

  // Setup Gemini tools configuration if tools are provided
  const geminiTools = tools ? [{
    functionDeclarations: tools.map((t: any) => ({
      name: t.function.name,
      description: t.function.description,
      parameters: t.function.parameters
    }))
  }] : undefined;

  const model = genAI.getGenerativeModel({
    model: modelName || 'gemini-2.0-flash',
    systemInstruction: systemInstruction,
  });

  const result = await model.generateContent(
    {
      contents: chatHistory,
      tools: geminiTools as any,
    },
    { signal }
  );

  let text = '';
  try {
    text = result.response.text() || '';
  } catch (err) {
    // If Gemini returns pure tool declarations without text, calling .text() throws.
    // Set text to "" to allow tool execution metadata to proceed.
    text = '';
  }
  
  // Extract usage metadata
  const usageMetadata = result.response.usageMetadata || {
    promptTokenCount: 0,
    candidatesTokenCount: 0,
  };

  // Parse function calls if triggered
  const toolCalls: AIToolCall[] = [];
  const functionCalls = result.response.functionCalls();
  if (functionCalls && functionCalls.length > 0) {
    for (const fc of functionCalls) {
      toolCalls.push({
        id: fc.name, // Gemini functions do not have custom call IDs, map name directly
        name: fc.name,
        arguments: fc.args,
      });
    }
  }

  return {
    text,
    usage: {
      promptTokens: usageMetadata.promptTokenCount,
      completionTokens: usageMetadata.candidatesTokenCount,
    },
    toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
  };
}
