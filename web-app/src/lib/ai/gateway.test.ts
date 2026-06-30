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
      // Input: 1000000 * 0.00000059 = 0.59
      // Output: 1000000 * 0.00000079 = 0.79
      // Total: 1.38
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

    it('should call Grok first if configured and enabled', async () => {
      const mockResponse = { text: 'grok success', usage: { promptTokens: 10, completionTokens: 10 } };
      vi.mocked(callXAI).mockResolvedValueOnce(mockResponse);

      const result = await executeAIAgent('gemini', 'gemini-2.0-flash', 'some-key', []);

      expect(callXAI).toHaveBeenCalledWith('mock-xai-key', 'grok-2-1212', [], undefined);
      expect(callGroq).not.toHaveBeenCalled();
      expect(callGemini).not.toHaveBeenCalled();
      expect(result.text).toBe('grok success');
      expect(result.provider).toBe('xai');
      expect(result.model).toBe('grok-2-1212');
    });

    it('should fall back to Groq if Grok fails', async () => {
      vi.mocked(callXAI).mockRejectedValueOnce(new Error('Grok error'));
      const mockGroqResponse = { text: 'groq success', usage: { promptTokens: 8, completionTokens: 8 } };
      vi.mocked(callGroq).mockResolvedValueOnce(mockGroqResponse);

      const result = await executeAIAgent('openai', 'gpt-4o', 'some-key', []);

      expect(callXAI).toHaveBeenCalled();
      expect(callGroq).toHaveBeenCalledWith('mock-groq-key', 'llama-3.3-70b-versatile', [], undefined);
      expect(callGemini).not.toHaveBeenCalled();
      expect(result.provider).toBe('groq');
      expect(result.model).toBe('llama-3.3-70b-versatile');
    });

    it('should fall back to Gemini if Grok and Groq fail', async () => {
      vi.mocked(callXAI).mockRejectedValueOnce(new Error('Grok error'));
      vi.mocked(callGroq).mockRejectedValueOnce(new Error('Groq error'));
      const mockGeminiResponse = { text: 'gemini success', usage: { promptTokens: 5, completionTokens: 5 } };
      vi.mocked(callGemini).mockResolvedValueOnce(mockGeminiResponse);

      const result = await executeAIAgent('openai', 'gpt-4o', 'some-key', []);

      expect(callXAI).toHaveBeenCalled();
      expect(callGroq).toHaveBeenCalled();
      expect(callGemini).toHaveBeenCalledWith('mock-gemini-key', 'gemini-2.0-flash', [], undefined);
      expect(callOpenAI).not.toHaveBeenCalled();
      expect(result.provider).toBe('gemini');
      expect(result.model).toBe('gemini-2.0-flash');
    });

    it('should throw last error if all providers fail', async () => {
      vi.mocked(callXAI).mockRejectedValueOnce(new Error('Grok error'));
      vi.mocked(callGroq).mockRejectedValueOnce(new Error('Groq error'));
      vi.mocked(callGemini).mockRejectedValueOnce(new Error('Gemini error'));
      vi.mocked(callOpenAI).mockRejectedValueOnce(new Error('OpenAI error'));

      await expect(executeAIAgent('openai', 'gpt-4o', 'some-key', [])).rejects.toThrow('OpenAI error');
    });
  });
});
