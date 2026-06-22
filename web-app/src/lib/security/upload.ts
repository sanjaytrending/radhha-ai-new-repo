import { scanFileBuffer } from '../whatsapp/security';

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
  'audio/aac'
];

/**
 * Enterprise-grade multi-stage File Upload Security Pipeline.
 * Validates files sizes, mime checks, magic headers, executable binary block,
 * script block, and runs ClamAV daemon scanning.
 */
export async function validateFileUpload(
  buffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<void> {
  // 1. File size verification (Maximum 10MB)
  const MAX_SIZE = 10 * 1024 * 1024;
  if (buffer.length > MAX_SIZE) {
    throw new Error('Security Violation: File size exceeds the maximum 10MB limit.');
  }

  // 2. MIME type verification against restricted white list
  const cleanMime = mimeType.toLowerCase().trim();
  if (!ALLOWED_MIMES.includes(cleanMime)) {
    throw new Error(`Security Violation: File upload with MIME type "${mimeType}" is not allowed.`);
  }

  // 3. Magic header validations and executable code block
  if (buffer.length >= 2) {
    const magicHeader = buffer.toString('hex', 0, 4).toUpperCase();
    
    // MZ/PE signatures (DOS/Windows Executable, EXE, DLL)
    if (magicHeader.startsWith('4D5A')) {
      throw new Error('Security Violation: Executable binary files (MZ/PE) are strictly blocked.');
    }

    // ELF signatures (Linux Executable)
    if (magicHeader.startsWith('7F454C46')) {
      throw new Error('Security Violation: Executable binary files (ELF) are strictly blocked.');
    }

    // Shebang scripting signature (Shell scripts, Python, etc.)
    const firstTwoBytes = buffer.toString('utf8', 0, 2);
    if (firstTwoBytes === '#!') {
      throw new Error('Security Violation: Script files are strictly blocked.');
    }

    // Validate Content magic signatures to prevent extension spoofing
    if (cleanMime === 'application/pdf' && !magicHeader.startsWith('25504446')) {
      throw new Error('Security Violation: Extension spoofing detected. Content does not match PDF signature.');
    }

    if ((cleanMime === 'image/jpeg' || cleanMime === 'image/jpg') && !magicHeader.startsWith('FFD8FF')) {
      throw new Error('Security Violation: Extension spoofing detected. Content does not match JPEG signature.');
    }

    if (cleanMime === 'image/png' && !magicHeader.startsWith('89504E47')) {
      throw new Error('Security Violation: Extension spoofing detected. Content does not match PNG signature.');
    }

    if (cleanMime === 'image/gif' && !magicHeader.startsWith('47494638')) {
      throw new Error('Security Violation: Extension spoofing detected. Content does not match GIF signature.');
    }
  }

  // 4. Scan file buffer using EICAR signature and network ClamAV daemon
  await scanFileBuffer(buffer, mimeType, fileName);
}
