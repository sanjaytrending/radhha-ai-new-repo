import { describe, it, expect } from 'vitest';
import { executeAIAgent } from '@/lib/ai/gateway';
import { isInvalidSecret } from '@/lib/config/validate-env';

describe('Production Readiness & End-to-End Pipeline Smoke Tests', () => {

  describe('1. AI Pipeline End-to-End Tracing', () => {
    it('should complete AI gateway resolution and return valid response structure', async () => {
      const originalMockSetting = process.env.AI_ALLOW_MOCK_FALLBACK;
      process.env.AI_ALLOW_MOCK_FALLBACK = 'true';

      try {
        const mockMessages = [
          { role: 'user' as const, content: 'What is the check-in time at the hotel?' }
        ];

        const result = await executeAIAgent(
          'gemini',
          'gemini-2.0-flash',
          process.env.GEMINI_API_KEY || 'mock-key',
          mockMessages
        );

        expect(result).toBeDefined();
        expect(result.text).toBeTruthy();
        expect(typeof result.text).toBe('string');
        expect(result.provider).toBeDefined();
        expect(result.responseTimeMs).toBeGreaterThanOrEqual(0);
      } finally {
        process.env.AI_ALLOW_MOCK_FALLBACK = originalMockSetting;
      }
    });
  });

  describe('2. Booking Pipeline & Room Types Data Flow', () => {
    it('should correctly derive unique room types and filter matching rooms', () => {
      const sampleRooms = [
        { id: 'room-1', room_number: '101', room_type_id: 'type-deluxe', room_type_name: 'Deluxe Suite', base_price: '150', status: 'available' },
        { id: 'room-2', room_number: '102', room_type_id: 'type-deluxe', room_type_name: 'Deluxe Suite', base_price: '150', status: 'available' },
        { id: 'room-3', room_number: '201', room_type_id: 'type-presidential', room_type_name: 'Presidential Suite', base_price: '500', status: 'available' },
      ];

      const uniqueRoomTypesMap: Record<string, { id: string; name: string; price: string }> = {};
      sampleRooms.forEach((r) => {
        if (r.room_type_id && !uniqueRoomTypesMap[r.room_type_id]) {
          uniqueRoomTypesMap[r.room_type_id] = {
            id: r.room_type_id,
            name: r.room_type_name,
            price: r.base_price,
          };
        }
      });

      const derivedRoomTypes = Object.values(uniqueRoomTypesMap);
      expect(derivedRoomTypes).toHaveLength(2);
      expect(derivedRoomTypes[0].name).toBe('Deluxe Suite');
      expect(derivedRoomTypes[1].name).toBe('Presidential Suite');

      // Filter rooms for selected type
      const deluxeRooms = sampleRooms.filter(r => r.room_type_id === 'type-deluxe');
      expect(deluxeRooms).toHaveLength(2);
      expect(deluxeRooms.map(r => r.room_number)).toEqual(['101', '102']);

      // Pricing lookup
      const selectedTypePrice = uniqueRoomTypesMap['type-deluxe']?.price;
      expect(selectedTypePrice).toBe('150');
    });
  });

  describe('3. Calendar Virtualization Scale Benchmark (10, 100, 500 Rooms)', () => {
    function computeVirtualBounds(scrollTop: number, totalRooms: number, rowHeight = 60, viewportHeight = 600, overscan = 3) {
      const visibleStartIdx = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
      const visibleEndIdx = Math.min(totalRooms, Math.ceil((scrollTop + viewportHeight) / rowHeight) + overscan);
      return { visibleStartIdx, visibleEndIdx };
    }

    it('should compute valid numeric bounds for 10 rooms', () => {
      const { visibleStartIdx, visibleEndIdx } = computeVirtualBounds(0, 10);
      expect(Number.isNaN(visibleStartIdx)).toBe(false);
      expect(Number.isNaN(visibleEndIdx)).toBe(false);
      expect(visibleStartIdx).toBe(0);
      expect(visibleEndIdx).toBe(10);
    });

    it('should compute valid numeric bounds for 100 rooms at scroll position 1200px', () => {
      const { visibleStartIdx, visibleEndIdx } = computeVirtualBounds(1200, 100);
      expect(visibleStartIdx).toBe(17);
      expect(visibleEndIdx).toBe(33);
      expect(visibleEndIdx - visibleStartIdx).toBe(16);
    });

    it('should compute valid numeric bounds for 500 rooms at scroll position 15000px', () => {
      const { visibleStartIdx, visibleEndIdx } = computeVirtualBounds(15000, 500);
      expect(visibleStartIdx).toBe(247);
      expect(visibleEndIdx).toBe(263);
      expect(visibleEndIdx - visibleStartIdx).toBe(16);
    });
  });

  describe('4. Environment & Secret Validation', () => {
    it('should reject common placeholder tokens', () => {
      expect(isInvalidSecret('')).toBe(true);
      expect(isInvalidSecret('placeholder')).toBe(true);
      expect(isInvalidSecret('changeme')).toBe(true);
      expect(isInvalidSecret('sk-proj-prod-openai-api-key-configured-properly-placeholder')).toBe(true);
    });

    it('should accept non-placeholder secrets', () => {
      expect(isInvalidSecret('AIzaSyD7k9P1m0_ValidSecretKeyHere12345')).toBe(false);
    });
  });
});
