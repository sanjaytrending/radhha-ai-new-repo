import { describe, it, expect } from 'vitest';
import { calculateAICost } from './gateway';

describe('AI Gateway', () => {
  describe('calculateAICost', () => {
    it('should calculate GPT-4o cost correctly', () => {
      const cost = calculateAICost('gpt-4o', 1000, 500);
      // Input: 1000 * 0.0000025 = 0.0025
      // Output: 500 * 0.0000100 = 0.005
      // Total: 0.0075
      expect(cost).toBe(0.0075);
    });

    it('should calculate Gemini 2.5 Pro cost correctly', () => {
      const cost = calculateAICost('gemini-2.5-pro', 2000, 1000);
      // Input: 2000 * 0.00000125 = 0.0025
      // Output: 1000 * 0.00000500 = 0.005
      // Total: 0.0075
      expect(cost).toBe(0.0075);
    });

    it('should calculate Gemini 1.5 Flash cost correctly (cheapest)', () => {
      const cost = calculateAICost('gemini-1.5-flash', 5000, 2000);
      // Input: 5000 * 0.000000075 = 0.000375
      // Output: 2000 * 0.0000003 = 0.0006
      // Total: 0.000975
      expect(cost).toBe(0.000975);
    });

    it('should return 0 for unknown models', () => {
      const cost = calculateAICost('unknown-model', 1000, 500);
      expect(cost).toBe(0);
    });

    it('should be case-insensitive for model names', () => {
      const cost1 = calculateAICost('GPT-4O', 1000, 500);
      const cost2 = calculateAICost('gpt-4o', 1000, 500);
      expect(cost1).toBe(cost2);
    });

    it('should return 0 for zero tokens', () => {
      const cost = calculateAICost('gpt-4o', 0, 0);
      expect(cost).toBe(0);
    });

    it('should handle large token counts without overflow', () => {
      const cost = calculateAICost('gpt-4o', 100000, 50000);
      // Input: 100000 * 0.0000025 = 0.25
      // Output: 50000 * 0.0000100 = 0.5
      // Total: 0.75
      expect(cost).toBe(0.75);
    });

    it('should round to 6 decimal places', () => {
      const cost = calculateAICost('gpt-4o', 1, 1);
      expect(String(cost).split('.')[1]?.length || 0).toBeLessThanOrEqual(6);
    });

    it('should handle Gemini 1.5 Pro cost', () => {
      const cost = calculateAICost('gemini-1.5-pro', 1000, 500);
      expect(cost).toBeGreaterThan(0);
    });

    it('should trim whitespace in model names', () => {
      const cost = calculateAICost('  gpt-4o  ', 1000, 500);
      expect(cost).toBe(0.0075);
    });
  });
});
