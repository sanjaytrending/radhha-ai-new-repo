import { describe, it, expect } from 'vitest';
import { RADHA_AGENT_TOOLS } from './agent';

describe('AI Agent', () => {
  describe('RADHA_AGENT_TOOLS', () => {
    it('should define the correct number of tools', () => {
      // 10 tools: check_room_availability, create_reservation, cancel_booking,
      // escalate_to_human, send_room_photos, query_room_allocations,
      // get_document_by_id, review_document, summarize_document, trigger_workflow.
      expect(RADHA_AGENT_TOOLS.length).toBe(10);
    });

    it('should include trigger_workflow tool (agent → workflow trigger)', () => {
      const tool = RADHA_AGENT_TOOLS.find((t) => t.function.name === 'trigger_workflow');
      expect(tool).toBeDefined();
      expect(tool!.function.parameters.required).toContain('workflow_id');
    });

    it('should include query_room_allocations tool', () => {
      const tool = RADHA_AGENT_TOOLS.find(t => t.function.name === 'query_room_allocations');
      expect(tool).toBeDefined();
    });

    it('should include check_room_availability tool', () => {
      const tool = RADHA_AGENT_TOOLS.find(t => t.function.name === 'check_room_availability');
      expect(tool).toBeDefined();
      expect(tool!.function.parameters.required).toContain('check_in');
      expect(tool!.function.parameters.required).toContain('check_out');
    });

    it('should include create_reservation tool with all required params', () => {
      const tool = RADHA_AGENT_TOOLS.find(t => t.function.name === 'create_reservation');
      expect(tool).toBeDefined();
      expect(tool!.function.parameters.required).toContain('room_type_id');
      expect(tool!.function.parameters.required).toContain('check_in');
      expect(tool!.function.parameters.required).toContain('check_out');
      expect(tool!.function.parameters.required).toContain('guest_name');
      expect(tool!.function.parameters.required).toContain('guest_phone');
    });

    it('should include cancel_booking tool', () => {
      const tool = RADHA_AGENT_TOOLS.find(t => t.function.name === 'cancel_booking');
      expect(tool).toBeDefined();
      expect(tool!.function.parameters.required).toContain('booking_reference');
    });

    it('should include escalate_to_human tool', () => {
      const tool = RADHA_AGENT_TOOLS.find(t => t.function.name === 'escalate_to_human');
      expect(tool).toBeDefined();
      expect(tool!.function.parameters.required).toContain('reason');
    });

    it('should include send_room_photos tool', () => {
      const tool = RADHA_AGENT_TOOLS.find(t => t.function.name === 'send_room_photos');
      expect(tool).toBeDefined();
      expect(tool!.function.parameters.properties.room_type_id).toBeDefined();
      expect(tool!.function.parameters.properties.room_type_name).toBeDefined();
    });

    it('should have type function for all tools', () => {
      for (const tool of RADHA_AGENT_TOOLS) {
        expect(tool.type).toBe('function');
      }
    });

    it('should have descriptions for all tools', () => {
      for (const tool of RADHA_AGENT_TOOLS) {
        expect(tool.function.description).toBeTruthy();
        expect(typeof tool.function.description).toBe('string');
        expect(tool.function.description!.length).toBeGreaterThan(10);
      }
    });

    it('should define send_room_photos with optional room_type_id', () => {
      const tool = RADHA_AGENT_TOOLS.find(t => t.function.name === 'send_room_photos');
      // room_type_id is optional (not in required array)
      const required = tool!.function.parameters.required;
      if (required) {
        expect(required).not.toContain('room_type_id');
      } else {
        expect(required).toBeUndefined();
      }
    });
  });
});
