import net from 'net';
import { getChildLogger } from '../logger';

const logger = getChildLogger('whatsapp-security');

// Supported audio formats for guest voice note processing
const SUPPORTED_AUDIO_EXTENSIONS = ['.ogg', '.opus', '.mp3', '.wav', '.m4a'];
const SUPPORTED_AUDIO_MIMES = [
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

const EICAR_SIGNATURE = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

/**
 * Validates audio file extension and MIME type.
 * Rejects unsupported audio types.
 */
export function validateAudioFormat(fileName: string, mimeType: string): void {
  const fileExt = fileName.substring(fileName.lastIndexOf('.')).toLowerCase();
  const cleanMime = mimeType.toLowerCase().trim();

  const isExtSupported = SUPPORTED_AUDIO_EXTENSIONS.includes(fileExt);
  const isMimeSupported = SUPPORTED_AUDIO_MIMES.includes(cleanMime);

  if (!isExtSupported && !isMimeSupported) {
    console.error(`[Audio Validation Blocked] File: ${fileName}, MIME: ${mimeType}`);
    throw new Error(
      `Format Validation Error: Audio format (MIME: ${mimeType}, Ext: ${fileExt}) is not supported. ` +
      `Supported audio formats: ${SUPPORTED_AUDIO_EXTENSIONS.join(', ')}`
    );
  }
}

/**
 * Scans a file buffer for malware using local signature checking and remote ClamAV TCP daemon scans.
 */
export async function scanFileBuffer(
  buffer: Buffer,
  mimeType: string,
  fileName: string
): Promise<void> {
  // 1. EICAR Test Signature Check
  const textSample = buffer.toString('utf8');
  if (textSample.includes(EICAR_SIGNATURE)) {
    logger.error({ fileName }, '[Malware Alert] EICAR Antivirus Test Signature detected in file');
    throw new Error('Security Violation: Malware/Virus Signature Detected (EICAR Test File)');
  }

  // 2. Resolve ClamAV configuration
  const host = process.env.CLAMAV_HOST;
  const portStr = process.env.CLAMAV_PORT || '3310';
  const port = parseInt(portStr);
  
  const isDev = process.env.WHATSAPP_DEV_MODE === 'true' || process.env.NODE_ENV !== 'production';

  if (!host) {
    logger.info({ fileName }, '[ClamAV Scan Bypass] No CLAMAV_HOST configured. Local dev bypass');
    return;
  }

  logger.info({ fileName, length: buffer.length, host, port }, '[ClamAV Scan] Scanning file via daemon');

  try {
    const result = await scanViaClamAVDaemon(host, port, buffer);
    if (!result.ok) {
      logger.error({ virus: result.virus }, '[Malware Alert] ClamAV detected thread');
      throw new Error(`Security Violation: Malware/Virus Signature Detected (${result.virus})`);
    }
    logger.info({ fileName }, '[ClamAV Scan Clean] File passed malware checks');
  } catch (err: any) {
    logger.error({ err: err?.message || String(err) }, '[ClamAV Daemon Connect Error]');
    
    const isStrictMode = process.env.CLAMAV_STRICT_MODE === 'true';
    if (!isDev && isStrictMode) {
      throw new Error(`Security system offline: Could not connect to ClamAV network scanner. Upload rejected.`);
    }
    
    logger.warn({ fileName }, '[ClamAV Scan Warning] ClamAV scanner unavailable. Proceeding with static signature checks.');
  }
}

interface ClamScanResult {
  ok: boolean;
  virus?: string;
}

/**
 * Connects to ClamAV clamd TCP socket and streams buffer using the INSTREAM command.
 */
function scanViaClamAVDaemon(
  host: string,
  port: number,
  buffer: Buffer
): Promise<ClamScanResult> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    socket.setTimeout(10000); // 10s scanner timeout

    let responseBuffer = '';

    socket.on('connect', () => {
      // ClamAV expects 'nINSTREAM\n' or 'zINSTREAM\0'
      socket.write('nINSTREAM\n');

      // Stream the buffer in chunks
      const chunkSize = 8192;
      let position = 0;

      while (position < buffer.length) {
        const remaining = buffer.length - position;
        const currentChunkSize = Math.min(chunkSize, remaining);
        const chunk = buffer.subarray(position, position + currentChunkSize);

        // Header for chunk: 4-byte big-endian integer representing chunk size
        const sizeHeader = Buffer.alloc(4);
        sizeHeader.writeUInt32BE(currentChunkSize, 0);

        socket.write(sizeHeader);
        socket.write(chunk);

        position += currentChunkSize;
      }

      // Signal end of stream by sending a 4-byte zero length header
      const endHeader = Buffer.alloc(4);
      endHeader.writeUInt32BE(0, 0);
      socket.write(endHeader);
    });

    socket.on('data', (data) => {
      responseBuffer += data.toString();
    });

    socket.on('end', () => {
      socket.destroy();
      
      const response = responseBuffer.trim();
      // ClamAV responses are in format: stream: OK or stream: <virus name> FOUND
      if (response.includes('OK')) {
        resolve({ ok: true });
      } else if (response.includes('FOUND')) {
        const virusName = response.replace('stream: ', '').replace(' FOUND', '');
        resolve({ ok: false, virus: virusName });
      } else {
        reject(new Error(`Unexpected ClamAV daemon reply: ${response}`));
      }
    });

    socket.on('error', (err) => {
      socket.destroy();
      reject(err);
    });

    socket.on('timeout', () => {
      socket.destroy();
      reject(new Error('ClamAV network scanning connection timed out'));
    });
  });
}
