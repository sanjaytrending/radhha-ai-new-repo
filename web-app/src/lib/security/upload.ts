import { scanFileBuffer } from '../whatsapp/security';
import { sanitizeFile, validatePdfStructure } from './upload-sanitizer';

const ALLOWED_MIMES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'audio/ogg',
  'audio/opus',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/m4a',
  'audio/x-m4a',
  'audio/mp4',
  'audio/aac',
];

export async function validateFileUpload(
  buffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<void> {
  // 1. Run full sanitization pipeline
  const sanitized = await sanitizeFile(buffer, fileName, mimeType);

  // 2. MIME type verification against whitelist
  const cleanMime = mimeType.toLowerCase().trim();
  if (!ALLOWED_MIMES.includes(cleanMime)) {
    throw new Error(`Security Violation: File upload with MIME type "${mimeType}" is not allowed.`);
  }

  // 3. Validate magic byte match against declared MIME
  if (!ALLOWED_MIMES.some(m => m === cleanMime || sanitized.detectedMime === m)) {
    throw new Error(`Security Violation: Detected MIME "${sanitized.detectedMime}" does not match any allowed type.`);
  }

  // 4. PDF-specific structural validation
  if (sanitized.detectedMime === 'application/pdf') {
    validatePdfStructure(buffer);
  }

  // 5. Scan file buffer using EICAR signature and network ClamAV daemon
  await scanFileBuffer(buffer, cleanMime, sanitized.fileName);
}
