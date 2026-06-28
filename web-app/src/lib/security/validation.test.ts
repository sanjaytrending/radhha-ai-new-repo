import { describe, it, expect } from 'vitest';
import {
  credentialsSchema,
  bookingSchema,
  messageSchema,
  whatsappAccountSchema,
  fileMetadataSchema,
  validatePayload,
  secureString,
} from './validation';
import { z } from 'zod';

describe('Security Validation', () => {
  describe('credentialsSchema', () => {
    it('should validate correct credentials', () => {
      const result = credentialsSchema.safeParse({
        email: 'user@example.com',
        password: 'password123',
      });
      expect(result.success).toBe(true);
    });

    it('should reject invalid email', () => {
      const result = credentialsSchema.safeParse({
        email: 'not-an-email',
        password: 'password123',
      });
      expect(result.success).toBe(false);
    });

    it('should reject short password', () => {
      const result = credentialsSchema.safeParse({
        email: 'user@example.com',
        password: '1234567', // 7 chars
      });
      expect(result.success).toBe(false);
    });

    it('should accept 8 character password', () => {
      const result = credentialsSchema.safeParse({
        email: 'user@example.com',
        password: '12345678',
      });
      expect(result.success).toBe(true);
    });

    it('should accept optional mfaToken with 6 digits', () => {
      const result = credentialsSchema.safeParse({
        email: 'user@example.com',
        password: 'password123',
        mfaToken: '123456',
      });
      expect(result.success).toBe(true);
    });

    it('should reject mfaToken with non-digits', () => {
      const result = credentialsSchema.safeParse({
        email: 'user@example.com',
        password: 'password123',
        mfaToken: '12345a',
      });
      expect(result.success).toBe(false);
    });

    it('should reject mfaToken with wrong length', () => {
      const result = credentialsSchema.safeParse({
        email: 'user@example.com',
        password: 'password123',
        mfaToken: '12345',
      });
      expect(result.success).toBe(false);
    });

    it('should reject email exceeding max length', () => {
      const longEmail = 'a'.repeat(300) + '@example.com';
      const result = credentialsSchema.safeParse({
        email: longEmail,
        password: 'password123',
      });
      expect(result.success).toBe(false);
    });
  });

  describe('bookingSchema', () => {
    const validBooking = {
      hotel_id: '550e8400-e29b-41d4-a716-446655440000',
      guest_id: '550e8400-e29b-41d4-a716-446655440001',
      room_id: '550e8400-e29b-41d4-a716-446655440002',
      check_in: '2026-06-01',
      check_out: '2026-06-05',
      subtotal: 4000,
      tax_amount: 720,
      discount_amount: 0,
      total_amount: 4720,
      source: 'website',
    };

    it('should validate correct booking', () => {
      const result = bookingSchema.safeParse(validBooking);
      expect(result.success).toBe(true);
    });

    it('should reject invalid hotel UUID', () => {
      const result = bookingSchema.safeParse({
        ...validBooking,
        hotel_id: 'not-a-uuid',
      });
      expect(result.success).toBe(false);
    });

    it('should reject invalid date format', () => {
      const result = bookingSchema.safeParse({
        ...validBooking,
        check_in: '01-06-2026', // DD-MM-YYYY instead of YYYY-MM-DD
      });
      expect(result.success).toBe(false);
    });

    it('should reject negative subtotal', () => {
      const result = bookingSchema.safeParse({
        ...validBooking,
        subtotal: -100,
      });
      expect(result.success).toBe(false);
    });

    it('should reject invalid source', () => {
      const result = bookingSchema.safeParse({
        ...validBooking,
        source: 'invalid_source',
      });
      expect(result.success).toBe(false);
    });

    it('should accept all valid sources', () => {
      const sources = ['website', 'whatsapp', 'staff', 'walk_in', 'phone_call', 'ota'];
      for (const source of sources) {
        const result = bookingSchema.safeParse({ ...validBooking, source });
        expect(result.success).toBe(true);
      }
    });

    it('should set default values for optional numeric fields', () => {
      const { tax_amount, discount_amount, ...required } = validBooking;
      const result = bookingSchema.safeParse(required);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.tax_amount).toBe(0);
        expect(result.data.discount_amount).toBe(0);
      }
    });
  });

  describe('messageSchema', () => {
    it('should validate correct message', () => {
      const result = messageSchema.safeParse({
        conversation_id: '550e8400-e29b-41d4-a716-446655440000',
        message: 'Hello, I would like to book a room.',
      });
      expect(result.success).toBe(true);
    });

    it('should reject XSS in message', () => {
      const result = messageSchema.safeParse({
        conversation_id: '550e8400-e29b-41d4-a716-446655440000',
        message: '<script>alert("xss")</script>',
      });
      expect(result.success).toBe(false);
    });

    it('should reject message exceeding max length', () => {
      const result = messageSchema.safeParse({
        conversation_id: '550e8400-e29b-41d4-a716-446655440000',
        message: 'x'.repeat(1001),
      });
      expect(result.success).toBe(false);
    });
  });

  describe('whatsappAccountSchema', () => {
    it('should validate correct whatsapp account', () => {
      const result = whatsappAccountSchema.safeParse({
        hotel_id: '550e8400-e29b-41d4-a716-446655440000',
        phone_number_id: '123456789',
        phone_number: '+919876543210',
        verify_token: 'my_verify_token_123',
        access_token: 'EAAC...long_token_string...',
      });
      expect(result.success).toBe(true);
    });

    it('should reject invalid phone number format', () => {
      const result = whatsappAccountSchema.safeParse({
        hotel_id: '550e8400-e29b-41d4-a716-446655440000',
        phone_number_id: '123456789',
        phone_number: 'not-a-phone',
        verify_token: 'token',
        access_token: 'token',
      });
      expect(result.success).toBe(false);
    });
  });

  describe('fileMetadataSchema', () => {
    it('should validate correct file metadata', () => {
      const result = fileMetadataSchema.safeParse({
        hotel_id: '550e8400-e29b-41d4-a716-446655440000',
        fileName: 'menu.pdf',
        mimeType: 'application/pdf',
        fileSize: 1024,
      });
      expect(result.success).toBe(true);
    });

    it('should reject files exceeding 10MB', () => {
      const result = fileMetadataSchema.safeParse({
        hotel_id: '550e8400-e29b-41d4-a716-446655440000',
        fileName: 'large.pdf',
        mimeType: 'application/pdf',
        fileSize: 15 * 1024 * 1024, // 15MB
      });
      expect(result.success).toBe(false);
    });
  });

  describe('secureString', () => {
    it('should reject XSS patterns', () => {
      const schema = secureString();
      expect(schema.safeParse('<script>alert(1)</script>').success).toBe(false);
      expect(schema.safeParse('javascript:alert(1)').success).toBe(false);
    });

    it('should reject strings exceeding max length', () => {
      const schema = secureString(10);
      expect(schema.safeParse('this is too long').success).toBe(false);
    });

    it('should accept normal strings', () => {
      const schema = secureString();
      expect(schema.safeParse('Hello World').success).toBe(true);
    });

    it('should accept strings with safe HTML characters', () => {
      const schema = secureString();
      expect(schema.safeParse('5 > 3 and 2 < 4').success).toBe(true);
      expect(schema.safeParse('Use the & symbol for and').success).toBe(true);
    });
  });

  describe('validatePayload', () => {
    it('should return parsed data for valid input', () => {
      const data = validatePayload(credentialsSchema, {
        email: 'test@example.com',
        password: 'password123',
      });
      expect(data.email).toBe('test@example.com');
      expect(data.password).toBe('password123');
    });

    it('should throw error for invalid input', () => {
      expect(() => {
        validatePayload(credentialsSchema, {
          email: 'invalid',
          password: 'short',
        });
      }).toThrow('[Validation Error]');
    });

    it('should throw specific error messages', () => {
      expect(() => {
        validatePayload(credentialsSchema, {
          email: 'not-email',
          password: '123',
        });
      }).toThrow(/Invalid email|at least 8/);
    });
  });
});
