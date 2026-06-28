import { describe, it, expect } from 'vitest';
import { verifyOrigin } from './csrf';

describe('CSRF Security', () => {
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
