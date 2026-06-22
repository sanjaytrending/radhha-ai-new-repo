import fs from 'fs';
import path from 'path';
import OpenAI from 'openai';

/**
 * Downloads voice note audio and transcribes it using OpenAI Whisper API.
 * Cleans up local temp files afterward.
 */
export async function transcribeVoiceNote(
  mediaUrl: string,
  hotelId: string
): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey || apiKey === 'sk-proj-...' || apiKey.trim() === '') {
    console.log(`[Whisper STT Bypass] OpenAI Key not set. Simulating transcript for: ${mediaUrl}`);
    // Mock response for testing RAG flows
    return 'Hello, I would like to request late check-out for room 402 if possible.';
  }

  // Create temporary directory in workspace
  const tempDir = path.join(process.cwd(), 'tmp');
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }

  // Deduce or default to ogg file extension (standard WhatsApp voice note format)
  const fileExt = mediaUrl.split('?')[0].split('.').pop() || 'ogg';
  const tempFilePath = path.join(tempDir, `voice_${hotelId}_${Date.now()}.${fileExt}`);

  try {
    console.log(`[Whisper STT] Downloading audio for transcription: ${mediaUrl}`);
    
    // Resolve absolute path if local storage simulation is used
    let absoluteUrl = mediaUrl;
    let fileBuffer: Buffer;

    if (mediaUrl.startsWith('/storage/')) {
      const fullPath = path.join(process.cwd(), 'public', mediaUrl);
      if (fs.existsSync(fullPath)) {
        fileBuffer = fs.readFileSync(fullPath);
      } else {
        throw new Error(`Local media file not found at path: ${fullPath}`);
      }
    } else {
      const response = await fetch(absoluteUrl);
      if (!response.ok) {
        throw new Error(`Failed to download audio object (status: ${response.status})`);
      }
      const arrayBuffer = await response.arrayBuffer();
      fileBuffer = Buffer.from(arrayBuffer);
    }

    // Write buffer to local temp file to satisfy createReadStream constraint
    fs.writeFileSync(tempFilePath, fileBuffer);

    console.log(`[Whisper STT] Dispatching audio file stream to OpenAI Whisper API...`);
    const openai = new OpenAI({ apiKey });
    
    const response = await openai.audio.transcriptions.create({
      file: fs.createReadStream(tempFilePath),
      model: 'whisper-1',
    });

    console.log(`[Whisper STT] Completed. Transcript: "${response.text}"`);
    return response.text;

  } catch (err: any) {
    console.error('[Whisper STT Transcription Error]:', err.message);
    throw new Error(`Voice transcription failed: ${err.message}`);
  } finally {
    // Standard cleanup of temp audio files
    try {
      if (fs.existsSync(tempFilePath)) {
        fs.unlinkSync(tempFilePath);
      }
    } catch (cleanupErr) {
      console.warn('[Whisper STT Cleanup Warn] Could not remove temp file:', cleanupErr);
    }
  }
}
