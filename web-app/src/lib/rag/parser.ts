import mammoth from 'mammoth';
import { GoogleGenerativeAI } from '@google/generative-ai';

/**
 * Custom helper to parse CSV buffer text and output a clean Markdown table structure
 */
function parseCSV(buffer: Buffer): string {
  const text = buffer.toString('utf-8');
  const lines = text.split(/\r?\n/);
  const formattedRows: string[][] = [];

  for (const line of lines) {
    if (!line.trim()) continue;
    
    // Simple state-machine to split columns by commas, ignoring commas inside double quotes
    const cells: string[] = [];
    let currentCell = '';
    let insideQuotes = false;
    
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        insideQuotes = !insideQuotes;
      } else if (char === ',' && !insideQuotes) {
        cells.push(currentCell.trim());
        currentCell = '';
      } else {
        currentCell += char;
      }
    }
    cells.push(currentCell.trim());
    
    // Clean outer quotes from cells
    const cleanCells = cells.map(c => c.replace(/^"|"$/g, '').trim());
    formattedRows.push(cleanCells);
  }

  if (formattedRows.length === 0) return '';
  
  // Format rows as a Markdown table
  const tableLines: string[] = [];
  const header = formattedRows[0];
  tableLines.push(`| ${header.join(' | ')} |`);
  
  const separator = header.map(() => '---').join(' | ');
  tableLines.push(`| ${separator} |`);
  
  for (let i = 1; i < formattedRows.length; i++) {
    const row = formattedRows[i];
    // Pad row if cells are shorter than header
    while (row.length < header.length) {
      row.push('');
    }
    tableLines.push(`| ${row.slice(0, header.length).join(' | ')} |`);
  }
  
  return tableLines.join('\n');
}

/**
 * Parses file buffers depending on their MIME type.
 * Supports PDF (with OCR fallback), DOCX, TXT, CSV, and Image OCR via Gemini.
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

  // 2. CSV Files
  if (cleanMime === 'text/csv' || fileName.endsWith('.csv') || cleanMime === 'application/csv') {
    try {
      console.log(`[RAG Ingestion] Parsing CSV file: ${fileName}...`);
      return parseCSV(buffer);
    } catch (e) {
      console.error(`[RAG CSV Parse Error] failed to parse: ${fileName}`, e);
      throw new Error(`Failed to parse CSV document: ${e instanceof Error ? e.message : 'Unknown error'}`);
    }
  }

  // 3. DOCX files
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

  // 4. PDF files (with scanned/empty OCR fallback)
  if (cleanMime === 'application/pdf' || fileName.endsWith('.pdf')) {
    try {
      const { PDFParse } = require('pdf-parse');
      const parser = new PDFParse(new Uint8Array(buffer));
      await parser.load();
      const data = await parser.getText();
      const parsedText = data.text || '';
      
      // If the parsed text is sufficient, return it
      if (parsedText.trim().length >= 30) {
        return parsedText;
      }
      
      // Fallback: scanned PDF OCR via Gemini
      console.log(`[RAG PDF Ingestion] Scanned PDF detected (parsed characters < 30) for: ${fileName}. Running Gemini 2.0 Flash multimodal OCR...`);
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
            mimeType: 'application/pdf'
          }
        },
        'Transcribe all text from this PDF document accurately. Maintain tables, lists, headers, and structure as best as possible. Do not include any explanations, introductory text, or markdown code blocks around the transcription.'
      ]);
      
      return result.response.text() || '';
    } catch (e) {
      console.error(`[RAG PDF Parse Error] failed to parse or run OCR: ${fileName}`, e);
      throw new Error(`Failed to parse PDF document structure: ${e instanceof Error ? e.message : 'Unknown error'}`);
    }
  }

  // 5. Image OCR via Gemini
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
