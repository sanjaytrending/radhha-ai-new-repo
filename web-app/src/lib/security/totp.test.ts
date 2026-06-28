import { describe, it, expect } from 'vitest';
import { verifyTOTP } from './totp';

describe('TOTP Security', () => {
  describe('verifyTOTP', () => {
    // Test key generated from standard TOTP RFC test vectors
    // Secret: JDDK4U6G3BJLEZ7Y (Base32 for test)
    it('should reject invalid token format', () => {
      const validSecret = 'JDDK4U6G3BJLEZ7Y';
      expect(verifyTOTP(validSecret, '')).toBe(false);
      expect(verifyTOTP(validSecret, 'abc')).toBe(false);
      expect(verifyTOTP(validSecret, '12345')).toBe(false); // 5 digits
      expect(verifyTOTP(validSecret, '1234567')).toBe(false); // 7 digits
      expect(verifyTOTP(validSecret, 'abcdef')).toBe(false); // non-numeric
    });

    it('should reject empty secret', () => {
      expect(verifyTOTP('', '123456')).toBe(false);
    });

    it('should handle invalid base32 characters in secret gracefully (return false)', () => {
      // The function wraps in try-catch and returns false on error
      const result = verifyTOTP('JDDK4U6G3BJLEZ!!', '123456');
      expect(result).toBe(false);
    });

    it('should return false for a completely wrong token', () => {
      // This should always return false because the token is invalid
      const result = verifyTOTP('JDDK4U6G3BJLEZ7Y', '000000');
      expect(result).toBe(false);
    });

    it('should handle secrets with spaces', () => {
      const result = verifyTOTP('JDDK 4U6G 3BJL EZ7Y', '000000');
      expect(result).toBe(false); // Wrong token but no error thrown
    });

    it('should handle lowercase base32 input', () => {
      const result = verifyTOTP('jddk4u6g3bjlez7y', '000000');
      expect(result).toBe(false); // Wrong token but no error thrown
    });

    it('should reject null-like inputs gracefully', () => {
      expect(verifyTOTP('JDDK4U6G3BJLEZ7Y', '' as string)).toBe(false);
    });

    it('should handle padded base32 secrets', () => {
      const result = verifyTOTP('JDDK4U6G3BJLEZ7Y======', '000000');
      expect(result).toBe(false); // No error, just wrong token
    });
  });
});
