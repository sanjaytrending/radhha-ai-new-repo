import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { calculateAICost, executeAIAgent } from './gateway';
import { callOpenAI } from './openai';
import { callGemini } from './gemini';
import { callXAI } from './xai';
import { callGroq } from './groq';

vi.mock('./openai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./openai')>();
  return {
    ...actual,
    callOpenAI: vi.fn(),
  };
});

vi.mock('./gemini', () => ({
  callGemini: vi.fn(),
}));

vi.mock('./xai', () => ({
  callXAI: vi.fn(),
}));

vi.mock('./groq', () => ({
  callGroq: vi.fn(),
}));

describe('AI Gateway', () => {
  describe('calculateAICost', () => {
    it('should calculate GPT-4o cost correctly', () => {
      const cost = calculateAICost('gpt-4o', 1000, 500);
      expect(cost).toBe(0.0075);
    });

    it('should calculate Gemini 2.5 Pro cost correctly', () => {
      const cost = calculateAICost('gemini-2.5-pro', 2000, 1000);
      expect(cost).toBe(0.0075);
    });

    it('should calculate Gemini 1.5 Flash cost correctly (cheapest)', () => {
      const cost = calculateAICost('gemini-1.5-flash', 5000, 2000);
      expect(cost).toBe(0.000975);
    });

    it('should calculate Groq Llama 3.3 70B cost correctly', () => {
      const cost = calculateAICost('llama-3.3-70b-versatile', 1000000, 1000000);
      expect(cost).toBe(1.38);
    });

    it('should return 0 for unknown models', () => {
      const cost = calculateAICost('unknown-model', 1000, 500);
      expect(cost).toBe(0);
    });
  });

  describe('executeAIAgent Fallback Chain', () => {
    const originalEnv = { ...process.env };

    beforeEach(() => {
      vi.clearAllMocks();
      process.env.XAI_API_KEY = 'mock-xai-key';
      process.env.GROQ_API_KEY = 'mock-groq-key';
      process.env.GEMINI_API_KEY = 'mock-gemini-key';
      process.env.OPENAI_API_KEY = 'mock-openai-key';
      process.env.GROK_ENABLED = 'true';
    });

    afterEach(() => {
      process.env = { ...originalEnv };
    });

    it('should call Groq first by default (Priority 1)', async () => {
      const mockResponse = { text: 'groq success', usage: { promptTokens: 10, completionTokens: 10 } };
      vi.mocked(callGroq).mockResolvedValueOnce(mockResponse);

      const result = await executeAIAgent('groq', 'llama-3.3-70b-versatile', 'some-key', []);

      expect(callGroq).toHaveBeenCalledWith('some-key', 'llama-3.3-70b-versatile', [], undefined, expect.anything());
      expect(callGemini).not.toHaveBeenCalled();
      expect(callOpenAI).not.toHaveBeenCalled();
      expect(callXAI).not.toHaveBeenCalled();
      expect(result.text).toBe('groq success');
      expect(result.provider).toBe('groq');
      expect(result.model).toBe('llama-3.3-70b-versatile');
    });

    it('should fall back to Gemini if Groq fails', async () => {
      vi.mocked(callGroq).mockRejectedValueOnce(new Error('Groq error'));
      const mockGeminiResponse = { text: 'gemini success', usage: { promptTokens: 8, completionTokens: 8 } };
      vi.mocked(callGemini).mockResolvedValueOnce(mockGeminiResponse);

      const result = await executeAIAgent('groq', 'llama-3.3-70b-versatile', 'some-key', []);

      expect(callGroq).toHaveBeenCalled();
      expect(callGemini).toHaveBeenCalledWith('mock-gemini-key', 'gemini-3.6-flash', [], undefined, expect.anything());
      expect(callOpenAI).not.toHaveBeenCalled();
      expect(result.provider).toBe('gemini');
      expect(result.model).toBe('gemini-3.6-flash');
    });

    it('should fall back to OpenAI if Groq and Gemini fail', async () => {
      vi.mocked(callGroq).mockRejectedValueOnce(new Error('Groq error'));
      vi.mocked(callGemini).mockRejectedValueOnce(new Error('Gemini error'));
      const mockOpenAIResponse = { text: 'openai success', usage: { promptTokens: 5, completionTokens: 5 } };
      vi.mocked(callOpenAI).mockResolvedValueOnce(mockOpenAIResponse);

      const result = await executeAIAgent('groq', 'llama-3.3-70b-versatile', 'some-key', []);

      expect(callGroq).toHaveBeenCalled();
      expect(callGemini).toHaveBeenCalled();
      expect(callOpenAI).toHaveBeenCalledWith('mock-openai-key', 'gpt-4o', [], undefined, expect.anything());
      expect(callXAI).not.toHaveBeenCalled();
      expect(result.provider).toBe('openai');
      expect(result.model).toBe('gpt-4o');
    });

    it('should respect custom priorityOrder parameter if provided', async () => {
      const mockXAIResponse = { text: 'grok success', usage: { promptTokens: 4, completionTokens: 4 } };
      vi.mocked(callXAI).mockResolvedValueOnce(mockXAIResponse);

      const result = await executeAIAgent('openai', 'gpt-4o', 'some-key', [], undefined, ['grok', 'groq']);

      expect(callXAI).toHaveBeenCalledWith('mock-xai-key', 'grok-2-1212', [], undefined, expect.anything());
      expect(callGroq).not.toHaveBeenCalled();
      expect(result.provider).toBe('grok');
      expect(result.model).toBe('grok-2-1212');
    });

    it('should throw last error if all providers fail', async () => {
      vi.mocked(callGroq).mockRejectedValueOnce(new Error('Groq error'));
      vi.mocked(callGemini).mockRejectedValueOnce(new Error('Gemini error'));
      vi.mocked(callOpenAI).mockRejectedValueOnce(new Error('OpenAI error'));
      vi.mocked(callXAI).mockRejectedValueOnce(new Error('Grok error'));

      await expect(executeAIAgent('openai', 'gpt-4o', 'some-key', [])).rejects.toThrow('Grok error');
    });
  });
});
