import { z } from 'zod';

// Helper pattern to block standard HTML tags, scripts, and javascript: links to prevent XSS payloads
const XSS_PATTERN = /<[^>]*>|javascript:|on\w+\s*=/i;

// Custom Zod string check to validate and block XSS patterns
export const secureString = (maxLength: number = 4096) => 
  z.string()
    .max(maxLength, { message: `String exceeds maximum length of ${maxLength} characters.` })
    .refine((val) => !XSS_PATTERN.test(val), {
      message: 'Potential XSS or HTML injection detected in input field.',
    });

// 1. Credentials validation schema
export const credentialsSchema = z.object({
  email: z.string().email({ message: 'Invalid email address format.' }).max(255),
  password: z.string().min(8, { message: 'Password must be at least 8 characters long.' }).max(128),
  mfaToken: z.string().length(6, { message: 'MFA token must be exactly 6 digits.' }).regex(/^\d+$/).optional(),
});

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

// 2. Booking creation validation schema
export const bookingSchema = z.object({
  hotel_id: z.string().regex(uuidRegex, { message: 'Invalid hotel ID format.' }),
  guest_id: z.string().regex(uuidRegex, { message: 'Invalid guest ID format.' }),
  room_id: z.string().regex(uuidRegex, { message: 'Invalid room ID format.' }),
  check_in: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Check-in must be formatted as YYYY-MM-DD.' }),
  check_out: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Check-out must be formatted as YYYY-MM-DD.' }),
  subtotal: z.number().nonnegative({ message: 'Subtotal cannot be negative.' }),
  tax_amount: z.number().nonnegative({ message: 'Tax amount cannot be negative.' }).default(0),
  discount_amount: z.number().nonnegative({ message: 'Discount amount cannot be negative.' }).default(0),
  total_amount: z.number().nonnegative({ message: 'Total amount cannot be negative.' }),
  source: z.enum(['website', 'whatsapp', 'staff', 'walk_in', 'phone_call', 'ota'] as const),
});

// 3. Message/Chat payload schema
export const messageSchema = z.object({
  conversation_id: z.string().regex(uuidRegex, { message: 'Invalid conversation ID format.' }),
  message: secureString(1000),
  media_url: z.string().url().max(1000).optional().nullable(),
});

// 4. WhatsApp Configuration/Account schema
export const whatsappAccountSchema = z.object({
  hotel_id: z.string().regex(uuidRegex, { message: 'Invalid hotel ID format.' }),
  phone_number_id: secureString(100),
  waba_id: secureString(100).optional(),
  phone_number: secureString(50).regex(/^\+?[1-9]\d{1,14}$/, { message: 'Phone number must follow E.164 conventions.' }),
  display_name: secureString(255).optional(),
  verify_token: secureString(255),
  access_token: secureString(2048),
});

// 5. File upload metadata schema
export const fileMetadataSchema = z.object({
  hotel_id: z.string().regex(uuidRegex, { message: 'Invalid hotel ID format.' }),

  fileName: secureString(255),
  mimeType: z.string().max(100),
  fileSize: z.number().max(10 * 1024 * 1024, { message: 'File size exceeds maximum limit of 10MB.' }),
});

/**
 * Validates request payload against a Zod schema.
 * Throws clean error message on fail.
 */
export function validatePayload<T>(schema: z.Schema<T>, data: any): T {
  const parseResult = schema.safeParse(data);
  if (!parseResult.success) {
    const errorDetails = parseResult.error.issues.map((err: any) => err.message).join(', ');
    throw new Error(`[Validation Error]: ${errorDetails}`);
  }
  return parseResult.data;
}
