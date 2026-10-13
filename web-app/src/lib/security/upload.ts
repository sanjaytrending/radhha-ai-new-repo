import { sanitizeFile, detectMimeFromMagic } from './upload-sanitizer';

export async function validateFileUpload(
  buffer: Buffer,
  fileName: string,
  declaredMime: string
): Promise<{ buffer: Buffer; fileName: string; fileHash: string; detectedMime: string }> {
  // 1. File size limit
  const maxSizeBytes = 10 * 1024 * 1024;
  if (buffer.length > maxSizeBytes) {
    throw new Error(`Security Violation: File size exceeds maximum limit of 10MB.`);
  }

  // 2. Check for executables (MZ, ELF)
  if (buffer.length >= 2) {
    const hex = buffer.toString('hex', 0, 4).toUpperCase();
    if (hex.startsWith('4D5A') || hex.startsWith('7F454C46')) {
      throw new Error('Security Violation: Executable binary files are strictly blocked.');
    }
    const firstBytes = buffer.toString('utf8', 0, Math.min(buffer.length, 4));
    if (firstBytes.startsWith('MZ') || firstBytes === '\x7fELF') {
      throw new Error('Security Violation: Executable binary files are strictly blocked.');
    }
  }

  // 3. Check for script shebang
  const shebang = buffer.toString('utf8', 0, Math.min(buffer.length, 256));
  if (/^#!\s*\/(bin|usr|opt|sbin|etc)\//m.test(shebang)) {
    throw new Error('Security Violation: Script files are strictly blocked.');
  }

  // 4. Extension / MIME spoofing check
  const detectedMime = detectMimeFromMagic(buffer);
  if (detectedMime && declaredMime && detectedMime !== declaredMime) {
    // If declared is PDF but magic bytes indicate PNG or another format
    throw new Error(`Security Violation: Extension spoofing detected. File content (${detectedMime}) does not match declared type (${declaredMime}).`);
  }

  return await sanitizeFile(buffer, fileName, declaredMime);
}
