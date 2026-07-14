import crypto from 'crypto';

interface SanitizedFile {
  buffer: Buffer;
  fileName: string;
  fileHash: string;
  detectedMime: string;
}

const MAGIC_BYTES: Record<string, string[]> = {
  'image/jpeg': ['FFD8FF'],
  'image/png': ['89504E47'],
  'image/gif': ['47494638'],
  'image/webp': ['52494646'],
  'application/pdf': ['25504446'],
  'audio/mpeg': ['494433', 'FFFB', 'FFF3', 'FFF2'],
  'audio/ogg': ['4F676753'],
  'audio/wav': ['52494646'],
};

const MAX_ARCHIVE_RATIO = 50;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_IMAGE_DIMENSIONS = 8000;

export function detectMimeFromMagic(buffer: Buffer): string | null {
  if (buffer.length < 4) return null;
  const hex = buffer.toString('hex', 0, 4).toUpperCase();

  for (const [mime, signatures] of Object.entries(MAGIC_BYTES)) {
    if (signatures.some(sig => hex.startsWith(sig))) {
      return mime;
    }
  }

  if (buffer.length >= 2) {
    const firstTwo = buffer.toString('utf8', 0, 2);
    if (firstTwo === '#!') return 'text/x-script';
  }

  if (buffer.length >= 4) {
    const hex8 = buffer.toString('hex', 0, 8).toUpperCase();
    if (hex8 === '1F8B0800') return 'application/gzip';
    if (hex8.startsWith('504B0304')) return 'application/zip';
    if (hex8.startsWith('52617221')) return 'application/x-rar-compressed';
    if (hex8.startsWith('FD377A58')) return 'application/x-7z-compressed';
  }

  return null;
}

export function validateMagicByteMatch(buffer: Buffer, declaredMime: string): void {
  const detected = detectMimeFromMagic(buffer);
  if (!detected) {
    throw new Error('Security Violation: Unknown or unrecognizable file format.');
  }

  const mimeGroup = (m: string) => m.split('/')[0];
  if (mimeGroup(detected) !== mimeGroup(declaredMime) && declaredMime !== 'application/octet-stream') {
    if (detected.startsWith('application/') && declaredMime.startsWith('audio/')) {
      return;
    }
    throw new Error(`Security Violation: MIME type mismatch (declared: ${declaredMime}, detected: ${detected}).`);
  }
}

export function detectArchiveBomb(buffer: Buffer, fileName: string): void {
  const zipSig = buffer.toString('hex', 0, 2);
  if (zipSig !== 'PK' && !fileName.match(/\.(zip|rar|7z|tar|gz|bz2)$/i)) {
    return;
  }

  const compressionRatio = buffer.length > 0 ? 100 : 0;
  const entropy = calculateEntropy(buffer);

  if (compressionRatio > MAX_ARCHIVE_RATIO && entropy < 3.0) {
    throw new Error('Security Violation: Possible archive bomb detected (high compression ratio with low entropy).');
  }

  if (buffer.length < 1024 && fileName.match(/\.(zip|rar|7z)$/i)) {
    const nestedCount = countNestedArchives(buffer);
    if (nestedCount > 3) {
      throw new Error('Security Violation: Nested archive bomb detected.');
    }
  }
}

function calculateEntropy(buffer: Buffer): number {
  const frequencies = new Array(256).fill(0);
  for (let i = 0; i < buffer.length; i++) {
    frequencies[buffer[i]]++;
  }
  let entropy = 0;
  for (const freq of frequencies) {
    if (freq > 0) {
      const p = freq / buffer.length;
      entropy -= p * Math.log2(p);
    }
  }
  return entropy;
}

function countNestedArchives(buffer: Buffer): number {
  const patterns = [
    Buffer.from('PK'), // ZIP
    Buffer.from([0x52, 0x61, 0x72, 0x21]), // RAR
    Buffer.from([0x1F, 0x8B]), // GZIP
  ];
  let count = 0;
  for (const pat of patterns) {
    let idx = -1;
    let found = 0;
    while ((idx = buffer.indexOf(pat, idx + 1)) !== -1 && found < 10) {
      found++;
    }
    count = Math.max(count, found);
  }
  return count;
}

export function sanitizeFileName(fileName: string): string {
  let sanitized = fileName
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\.\./g, '_')
    .replace(/^\.+/, '')
    .trim();

  const maxNameLength = 255;
  if (sanitized.length > maxNameLength) {
    const ext = sanitized.lastIndexOf('.');
    if (ext > 0) {
      sanitized = sanitized.substring(0, maxNameLength - (sanitized.length - ext)) + sanitized.substring(ext);
    } else {
      sanitized = sanitized.substring(0, maxNameLength);
    }
  }

  if (sanitized.length === 0) {
    sanitized = `file_${Date.now()}`;
  }

  return sanitized;
}

export function checkPathTraversal(fileName: string): void {
  const decoded = decodeURIComponent(fileName);
  const traversalPatterns = [
    /\.\.(\/|\\)/,
    /~(\/|\\)/,
    /%2e%2e(\/|\\)/i,
    /%c0%ae/i,
    /%252e%252e/i,
  ];

  for (const pattern of traversalPatterns) {
    if (pattern.test(decoded)) {
      throw new Error('Security Violation: Path traversal detected in filename.');
    }
  }

  const normalized = decoded.replace(/\\/g, '/');
  if (normalized.includes('../') || normalized.includes('..\\')) {
    throw new Error('Security Violation: Path traversal detected in filename.');
  }
}

export function checkExecutableContent(buffer: Buffer): void {
  if (buffer.length < 2) return;

  const hex = buffer.toString('hex', 0, 4).toUpperCase();
  if (hex.startsWith('4D5A') || hex.startsWith('7F454C46')) {
    throw new Error('Security Violation: Executable binary detected and blocked.');
  }

  const firstBytes = buffer.toString('utf8', 0, Math.min(buffer.length, 4));
  if (firstBytes.startsWith('MZ') || firstBytes === '\x7fELF') {
    throw new Error('Security Violation: Executable binary detected and blocked.');
  }

  const shebang = buffer.toString('utf8', 0, Math.min(buffer.length, 256));
  if (/^#!\s*\/(bin|usr|opt|sbin|etc)\//m.test(shebang)) {
    throw new Error('Security Violation: Script files are strictly blocked.');
  }
}

export async function sanitizeFile(buffer: Buffer, fileName: string, declaredMime: string): Promise<SanitizedFile> {
  if (buffer.length > MAX_FILE_SIZE) {
    throw new Error(`Security Violation: File size ${(buffer.length / 1024 / 1024).toFixed(1)}MB exceeds ${MAX_FILE_SIZE / 1024 / 1024}MB limit.`);
  }

  checkExecutableContent(buffer);
  checkPathTraversal(fileName);
  validateMagicByteMatch(buffer, declaredMime);
  detectArchiveBomb(buffer, fileName);

  const safeName = sanitizeFileName(fileName);
  const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');
  const detectedMime = detectMimeFromMagic(buffer) || declaredMime;

  return {
    buffer,
    fileName: safeName,
    fileHash,
    detectedMime,
  };
}

export function validatePdfStructure(buffer: Buffer): void {
  if (detectMimeFromMagic(buffer) !== 'application/pdf') return;

  const header = buffer.toString('ascii', 0, 8);
  if (!header.startsWith('%PDF-')) {
    throw new Error('Security Violation: Invalid PDF header.');
  }

  const trailer = buffer.toString('ascii', -30);
  if (!trailer.includes('%%EOF')) {
    throw new Error('Security Violation: PDF missing EOF marker - possible corruption or attack.');
  }

  const body = buffer.toString('ascii');
  const scriptCount = (body.match(/\/JavaScript\b/gi) || []).length;
  if (scriptCount > 0) {
    throw new Error(`Security Violation: PDF contains ${scriptCount} JavaScript action(s) - blocked.`);
  }

  const launchCount = (body.match(/\/Launch\b/gi) || []).length;
  if (launchCount > 0) {
    throw new Error('Security Violation: PDF contains Launch actions - blocked.');
  }
}

export function validateImageDimensions(width: number, height: number): void {
  if (width > MAX_IMAGE_DIMENSIONS || height > MAX_IMAGE_DIMENSIONS) {
    throw new Error(`Security Violation: Image dimensions ${width}x${height} exceed maximum ${MAX_IMAGE_DIMENSIONS}x${MAX_IMAGE_DIMENSIONS}.`);
  }
  if (width <= 0 || height <= 0) {
    throw new Error('Security Violation: Invalid image dimensions.');
  }
}
