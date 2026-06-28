import { describe, it, expect } from 'vitest';
import { generateBookingReference, calculatePricingDetails, calculateBookingPrice } from './index';

describe('Bookings Module', () => {
  describe('generateBookingReference', () => {
    it('should generate a reference starting with RDH-', () => {
      const ref = generateBookingReference();
      expect(ref).toMatch(/^RDH-/);
    });

    it('should generate a reference in the format RDH-YYYYMMDD-XXXXXXXX', () => {
      const ref = generateBookingReference();
      expect(ref).toMatch(/^RDH-\d{8}-[A-Z0-9]{8}$/);
    });

    it('should generate unique references on successive calls', () => {
      const ref1 = generateBookingReference();
      const ref2 = generateBookingReference();
      expect(ref1).not.toBe(ref2);
    });

    it('should include todays date in the reference', () => {
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const ref = generateBookingReference();
      expect(ref).toContain(today);
    });

    it('should produce alphanumeric random segment', () => {
      const ref = generateBookingReference();
      const segments = ref.split('-');
      const randomPart = segments[2];
      expect(randomPart).toMatch(/^[A-Z0-9]{8}$/);
    });
  });

  describe('calculatePricingDetails', () => {
    it('should calculate correct pricing for a single night', () => {
      const result = calculatePricingDetails(1000, '2026-06-01', '2026-06-02');
      expect(result.nights).toBe(1);
      expect(result.subtotal).toBe(1000);
      expect(result.taxAmount).toBe(180); // 18% of 1000
      expect(result.discountAmount).toBe(0);
      expect(result.totalAmount).toBe(1180); // 1000 + 180
    });

    it('should calculate correct pricing for multiple nights', () => {
      const result = calculatePricingDetails(1500, '2026-06-01', '2026-06-05');
      expect(result.nights).toBe(4);
      expect(result.subtotal).toBe(6000); // 1500 * 4
      expect(result.taxAmount).toBe(1080); // 18% of 6000
      expect(result.totalAmount).toBe(7080);
    });

    it('should apply discount correctly', () => {
      const result = calculatePricingDetails(2000, '2026-06-01', '2026-06-03', 500);
      expect(result.nights).toBe(2);
      expect(result.subtotal).toBe(4000);
      expect(result.taxAmount).toBe(720); // 18% of 4000
      expect(result.discountAmount).toBe(500);
      expect(result.totalAmount).toBe(4220); // 4000 + 720 - 500
    });

    it('should throw error when check-out is before check-in', () => {
      expect(() => {
        calculatePricingDetails(1000, '2026-06-05', '2026-06-01');
      }).toThrow('Check-out date must be after check-in date.');
    });

    it('should throw error when check-out equals check-in', () => {
      expect(() => {
        calculatePricingDetails(1000, '2026-06-01', '2026-06-01');
      }).toThrow('Check-out date must be after check-in date.');
    });

    it('should handle zero base price', () => {
      const result = calculatePricingDetails(0, '2026-06-01', '2026-06-02');
      expect(result.subtotal).toBe(0);
      expect(result.taxAmount).toBe(0);
      expect(result.totalAmount).toBe(0);
    });

    it('should handle high discount (more than subtotal)', () => {
      const result = calculatePricingDetails(1000, '2026-06-01', '2026-06-02', 5000);
      expect(result.totalAmount).toBe(0); // Should floor at 0
    });

    it('should round all monetary values to 2 decimal places', () => {
      const result = calculatePricingDetails(333.33, '2026-06-01', '2026-06-04');
      expect(result.subtotal).toBe(999.99); // 333.33 * 3
      expect(result.taxAmount).toBe(180); // 18% of 999.99 = 179.9982, rounds to 180
      expect(typeof result.subtotal).toBe('number');
      expect(String(result.subtotal)).toMatch(/^\d+\.?\d{0,2}$/);
    });

    it('should handle very long stays without overflow', () => {
      const result = calculatePricingDetails(500, '2026-01-01', '2026-12-31');
      expect(result.nights).toBe(364);
      expect(result.subtotal).toBe(500 * 364);
      expect(result.totalAmount).toBeGreaterThan(0);
    });
  });

  describe('calculatePricingDetails edge cases', () => {
    it('should handle same-month dates correctly', () => {
      const result = calculatePricingDetails(1200, '2026-03-15', '2026-03-18');
      expect(result.nights).toBe(3);
      expect(result.subtotal).toBe(3600);
    });

    it('should handle year-crossing dates', () => {
      const result = calculatePricingDetails(1000, '2026-12-30', '2027-01-02');
      expect(result.nights).toBe(3);
      expect(result.subtotal).toBe(3000);
    });

    it('should calculate tax at exactly 18%', () => {
      const result = calculatePricingDetails(2500, '2026-06-01', '2026-06-02');
      expect(result.taxAmount).toBe(450); // 18% of 2500
    });
  });
});
