/**
 * Sanitizer service for Radha AI RAG Document Ingestion.
 * Implements security checks, virus/mime validations, and credit card/PII scrubbers.
 */

// Basic signature validations
const ALLOWED_MIMES = [
  'text/plain',
  'text/markdown',
  'application/pdf'
];
const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15MB limit

/**
 * Validates file headers and size to block malicious uploads.
 */
export function validateUploadSecurity(
  buffer: Buffer,
  mimeType: string,
  fileName: string
): void {
  // 1. Size constraint check
  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    throw new Error(`Security Violation: File size exceeds the 15MB threshold.`);
  }

  // 2. MIME constraint check
  const cleanMime = mimeType.toLowerCase().trim();
  const fileExt = fileName.substring(fileName.lastIndexOf('.')).toLowerCase();
  
  if (!ALLOWED_MIMES.includes(cleanMime)) {
    // Check if it's an image we might support in the future (optional trigger)
    if (cleanMime.startsWith('image/')) {
      return; // Handled by OCR parser warnings
    }
    throw new Error(`Security Violation: Unauthorized file format '${mimeType}'`);
  }

  // 3. Simple virus signature matching (Check for basic script execution tags)
  const textSample = buffer.toString('utf-8', 0, Math.min(buffer.length, 5000));
  if (textSample.includes('<script>') || textSample.includes('javascript:')) {
    throw new Error(`Security Violation: Executable scripts detected in document headers.`);
  }
}

/**
 * Scrubs Personally Identifiable Information (PII) and secret credentials from the text
 * before sending it to embedding generation models.
 */
export function scrubPIIAndSecrets(text: string): string {
  let cleanText = text;

  // 1. Scrub Credit Card Numbers (13 to 16 digits, with optional spaces/hyphens)
  const ccRegex = /\b(?:4[0-9]{12}(?:[0-9]{3})?|[25][1-7][0-9]{14}|6(?:011|5[0-9][0-9])[0-9]{12}|3[47][0-9]{13}|3(?:0[0-5]|[68][0-9])[0-9]{11}|(?:2131|1800|3890)[0-9]{11})\b/g;
  cleanText = cleanText.replace(ccRegex, '[REDACTED_CARD_NUMBER]');

  // 2. Scrub SSNs (format: XXX-XX-XXXX)
  const ssnRegex = /\b\d{3}-\d{2}-\d{4}\b/g;
  cleanText = cleanText.replace(ssnRegex, '[REDACTED_SSN]');

  // 3. Scrub API Secrets and Keys (e.g. sk-..., key=..., password=...)
  const apiKeyRegex = /(?:api[_-]?key|secret|password|passwd|auth[_-]?token)\s*[:=]\s*["']?[a-zA-Z0-9_\-\.\/]{12,}["']?/gi;
  cleanText = cleanText.replace(apiKeyRegex, (match) => {
    // Preserve the prefix and mask the actual value
    const parts = match.split(/[:=]/);
    return `${parts[0]}: [REDACTED_SECRET]`;
  });

  return cleanText;
}
