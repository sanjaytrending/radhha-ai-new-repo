import { z } from 'zod';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface ValidationRule {
  schema: z.ZodType<any>;
  source: 'body' | 'query' | 'params' | 'headers';
  required?: boolean;
}

interface RouteValidationConfig {
  [method: string]: ValidationRule[];
}

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export const commonValidators = {
  uuid: z.string().regex(UUID_REGEX, 'Invalid UUID format'),
  uuidOptional: z.string().regex(UUID_REGEX, 'Invalid UUID format').optional(),
  email: z.string().email('Invalid email format').max(255),
  dateString: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD format'),
  dateTimeString: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)),
  phoneE164: z.string().regex(/^\+?[1-9]\d{1,14}$/, 'Must be E.164 format'),
  positiveInt: z.number().int().positive(),
  nonNegativeInt: z.number().int().nonnegative(),
  positiveDecimal: z.number().positive(),
  isoCurrency: z.string().length(3).toUpperCase(),
  url: z.string().url().max(2000),
  boolean: z.boolean().or(z.string().transform(v => v === 'true')).or(z.number().transform(v => v === 1)),
  pagination: z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    sort: z.string().max(100).optional(),
    order: z.enum(['asc', 'desc']).default('desc'),
  }),
  safeString: (maxLen: number = 4096) =>
    z.string().max(maxLen).refine(v => !/[<>]|javascript:|on\w+\s*=/i.test(v), 'Potentially malicious content detected'),
};

export const apiValidators = {
  booking: z.object({
    hotel_id: commonValidators.uuid,
    guest_id: commonValidators.uuid,
    room_id: commonValidators.uuid,
    check_in: commonValidators.dateString,
    check_out: commonValidators.dateString,
    subtotal: commonValidators.positiveDecimal,
    tax_amount: commonValidators.positiveDecimal.optional().default(0),
    discount_amount: commonValidators.positiveDecimal.optional().default(0),
    total_amount: commonValidators.positiveDecimal,
    source: z.enum(['website', 'whatsapp', 'staff', 'walk_in', 'phone_call', 'ota']),
    special_requests: commonValidators.safeString(1000).optional(),
  }),

  guest: z.object({
    name: commonValidators.safeString(255),
    email: commonValidators.email.optional(),
    phone: commonValidators.phoneE164,
    nationality: z.string().length(2).optional(),
    date_of_birth: commonValidators.dateString.optional(),
    id_document_type: z.enum(['passport', 'driver_license', 'national_id', 'other']).optional(),
    id_document_number: commonValidators.safeString(100).optional(),
  }),

  room: z.object({
    room_number: commonValidators.safeString(20),
    room_type_id: commonValidators.uuid,
    floor: z.number().int().nonnegative().optional(),
    status: z.enum(['available', 'occupied', 'maintenance', 'cleaning', 'out_of_order']).optional(),
    notes: commonValidators.safeString(500).optional(),
  }),

  conversation: z.object({
    guest_id: commonValidators.uuid,
    source: z.enum(['web', 'whatsapp', 'line', 'facebook', 'email']),
    metadata: z.record(z.string(), z.unknown()).optional(),
  }),

  message: z.object({
    conversation_id: commonValidators.uuid,
    content: commonValidators.safeString(5000),
    media_url: commonValidators.url.optional(),
    message_type: z.enum(['text', 'image', 'audio', 'video', 'file']).optional().default('text'),
  }),

  knowledgeDocument: z.object({
    title: commonValidators.safeString(255),
    description: commonValidators.safeString(1000).optional(),
    category: z.string().max(100).optional(),
    tags: z.array(z.string().max(50)).max(20).optional(),
  }),

  whatsappAccount: z.object({
    phone_number_id: commonValidators.safeString(100),
    waba_id: commonValidators.safeString(100).optional(),
    phone_number: commonValidators.phoneE164,
    display_name: commonValidators.safeString(255).optional(),
    verify_token: commonValidators.safeString(255),
    access_token: commonValidators.safeString(2048),
  }),

  analyticsQuery: z.object({
    start_date: commonValidators.dateString,
    end_date: commonValidators.dateString,
    granularity: z.enum(['hour', 'day', 'week', 'month']).optional().default('day'),
    metrics: z.array(z.string().max(100)).max(20).optional(),
  }),

  campaign: z.object({
    name: commonValidators.safeString(255),
    type: z.enum(['email', 'whatsapp', 'sms', 'push']),
    audience_filter: z.record(z.string(), z.unknown()).optional(),
    content: z.record(z.string(), z.unknown()),
    schedule_at: commonValidators.dateTimeString.optional(),
    is_active: z.boolean().optional().default(true),
  }),

  automation: z.object({
    name: commonValidators.safeString(255),
    trigger_type: z.enum(['booking_created', 'booking_cancelled', 'check_in', 'check_out', 'guest_arrival', 'no_show', 'review_received', 'special_request', 'custom']),
    conditions: z.record(z.string(), z.unknown()).optional(),
    actions: z.array(z.record(z.string(), z.unknown())).min(1),
    is_active: z.boolean().optional().default(true),
  }),
};

export function validateRequest(
  method: HttpMethod,
  validationConfig: RouteValidationConfig,
  requestParts: { body?: any; query?: any; params?: any; headers?: any }
): { valid: boolean; errors: string[]; data: Record<string, any> } {
  const rules = validationConfig[method];
  if (!rules) return { valid: true, errors: [], data: {} };

  const errors: string[] = [];
  const data: Record<string, any> = {};

  for (const rule of rules) {
    const sourceData = requestParts[rule.source];
    if (!sourceData && rule.required) {
      errors.push(`Missing ${rule.source}: required validation failed`);
      continue;
    }
    if (!sourceData) continue;

    const result = rule.schema.safeParse(sourceData);
    if (!result.success) {
      errors.push(
        ...result.error.issues.map(i =>
          `[${rule.source}] ${i.path.join('.')}: ${i.message}`
        )
      );
    } else {
      data[rule.source] = result.data;
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    data,
  };
}

export function sanitizeForLogging(data: any): any {
  if (!data) return data;
  const sensitiveKeys = ['password', 'token', 'secret', 'key', 'authorization', 'cookie', 'access_token', 'refresh_token'];
  const sanitize = (obj: any): any => {
    if (typeof obj !== 'object' || obj === null) return obj;
    if (Array.isArray(obj)) return obj.map(sanitize);
    const result: Record<string, any> = {};
    for (const [key, value] of Object.entries(obj)) {
      if (sensitiveKeys.some(k => key.toLowerCase().includes(k))) {
        result[key] = '[REDACTED]';
      } else if (typeof value === 'object') {
        result[key] = sanitize(value);
      } else {
        result[key] = value;
      }
    }
    return result;
  };
  return sanitize(data);
}
