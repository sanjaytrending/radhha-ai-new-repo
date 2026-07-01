import { describe, it, expect } from 'vitest';
import { verifyOrigin, generateCsrfToken, verifyCsrfToken } from './csrf';

describe('CSRF Security', () => {
  describe('token generation & verification', () => {
    const sessionToken = 'test-session-token-123456';

    it('should generate a 64-char hex token', async () => {
      const token = await generateCsrfToken(sessionToken);
      expect(token).toHaveLength(64);
      expect(/^[0-9a-f]{64}$/.test(token)).toBe(true);
    });

    it('should verify a valid token', async () => {
      const token = await generateCsrfToken(sessionToken);
      const isValid = await verifyCsrfToken(sessionToken, token);
      expect(isValid).toBe(true);
    });

    it('should reject invalid token lengths', async () => {
      const isValid = await verifyCsrfToken(sessionToken, 'invalid-token');
      expect(isValid).toBe(false);
    });

    it('should reject a token generated for a different sessionToken', async () => {
      const token = await generateCsrfToken(sessionToken);
      const isValid = await verifyCsrfToken('different-session-token', token);
      expect(isValid).toBe(false);
    });

    it('should reject undefined/null parameters', async () => {
      // @ts-expect-error - testing invalid null parameter
      expect(await verifyCsrfToken(null, 'token')).toBe(false);
      // @ts-expect-error - testing invalid null parameter
      expect(await verifyCsrfToken('session', null)).toBe(false);
    });
  });
  describe('verifyOrigin', () => {
    it('should return true when origin matches host', () => {
      expect(verifyOrigin('https://example.com', 'example.com')).toBe(true);
    });

    it('should return true when origin matches host with port', () => {
      expect(verifyOrigin('https://example.com:3000', 'example.com:3000')).toBe(true);
    });

    it('should return false when origin does not match host', () => {
      expect(verifyOrigin('https://evil.com', 'example.com')).toBe(false);
    });

    it('should return true when origin is null (fallback allowed)', () => {
      expect(verifyOrigin(null, 'example.com')).toBe(true);
    });

    it('should return true when host is null (fallback allowed)', () => {
      expect(verifyOrigin('https://example.com', null)).toBe(true);
    });

    it('should return true when both are null', () => {
      expect(verifyOrigin(null, null)).toBe(true);
    });

    it('should handle subdomain origin correctly', () => {
      expect(verifyOrigin('https://app.example.com', 'app.example.com')).toBe(true);
    });

    it('should catch subdomain mismatch', () => {
      expect(verifyOrigin('https://evil.example.com', 'example.com')).toBe(false);
    });

    it('should handle origin with http protocol', () => {
      expect(verifyOrigin('http://localhost:3000', 'localhost:3000')).toBe(true);
    });

    it('should return false for invalid origin URL', () => {
      expect(verifyOrigin('not-a-url', 'example.com')).toBe(false);
    });

    it('should return false when origin hostname differs from host', () => {
      expect(verifyOrigin('https://example.com:3000', 'other.com:3000')).toBe(false);
    });

    it('should handle trailing ports in origin', () => {
      expect(verifyOrigin('https://example.com:8080', 'example.com:8080')).toBe(true);
    });
  });
});
