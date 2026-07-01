import mammoth from 'mammoth';
import { GoogleGenerativeAI } from '@google/generative-ai';

/**
 * Parses file buffers depending on their MIME type.
 * Supports PDF, DOCX, TXT, and Image OCR via Gemini.
 */
export async function parseDocument(
  buffer: Buffer,
  mimeType: string,
  fileName: string
): Promise<string> {
  const cleanMime = mimeType.toLowerCase().trim();

  // 1. Plain Text / Markdown files
  if (
    cleanMime === 'text/plain' ||
    cleanMime === 'text/markdown' ||
    fileName.endsWith('.txt') ||
    fileName.endsWith('.md')
  ) {
    return buffer.toString('utf-8');
  }

  // 2. DOCX files
  if (
    cleanMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    fileName.endsWith('.docx')
  ) {
    try {
      const result = await mammoth.extractRawText({ buffer });
      return result.value || '';
    } catch (e) {
      console.error(`[RAG DOCX Parse Error] failed to parse: ${fileName}`, e);
      throw new Error(`Failed to parse DOCX document structure: ${e instanceof Error ? e.message : 'Unknown error'}`);
    }
  }

  // 3. PDF files
  if (cleanMime === 'application/pdf' || fileName.endsWith('.pdf')) {
    try {
      const pdf = require('pdf-parse');
      const data = await pdf(buffer);
      return data.text || '';
    } catch (e) {
      console.error(`[RAG PDF Parse Error] failed to parse: ${fileName}`, e);
      throw new Error(`Failed to parse PDF document structure: ${e instanceof Error ? e.message : 'Unknown error'}`);
    }
  }

  // 4. Image OCR via Gemini
  if (
    cleanMime.startsWith('image/') ||
    fileName.endsWith('.png') ||
    fileName.endsWith('.jpg') ||
    fileName.endsWith('.jpeg')
  ) {
    console.log(`[RAG OCR Ingestion] Processing image document: ${fileName} via Gemini 2.0 Flash...`);
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error('GEMINI_API_KEY is not configured on the server.');
      }
      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });
      
      const result = await model.generateContent([
        {
          inlineData: {
            data: buffer.toString('base64'),
            mimeType: cleanMime.startsWith('image/') ? cleanMime : 'image/png'
          }
        },
        'Transcribe all text from this document image accurately. Maintain tables, lists, headers, and structure as best as possible. Do not include any explanations, introductory text, or markdown code blocks around the transcription.'
      ]);
      
      return result.response.text() || '';
    } catch (e) {
      console.error(`[RAG OCR Parse Error] failed to transcribe: ${fileName}`, e);
      throw new Error(`Failed to perform OCR on image document: ${e instanceof Error ? e.message : 'Unknown error'}`);
    }
  }

  throw new Error(`Unsupported document file format: ${mimeType}`);
}
