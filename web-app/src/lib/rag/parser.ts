import mammoth from 'mammoth';
import { GoogleGenerativeAI } from '@google/generative-ai';

export interface ParsedPage {
  pageNumber: number;
  text: string;
}

export interface ParsedDocument {
  /** Full flattened text — used for the knowledge_documents.content column and any
   * format without real page boundaries (DOCX/TXT/MD/CSV/JSON/images). */
  text: string;
  /** Present only when the source format has real page boundaries (currently: PDF). */
  pages?: ParsedPage[];
}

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
 * Renders a parsed JSON value into readable, indented text so headings/sections
 * can still be regex-detected downstream in the chunker. No page metadata.
 */
function jsonToReadableText(value: unknown, depth: number = 0): string {
  const indent = '  '.repeat(depth);
  if (value === null || value === undefined) return `${indent}null`;
  if (typeof value !== 'object') return `${indent}${String(value)}`;

  if (Array.isArray(value)) {
    return value
      .map((item, i) => `${indent}- [${i}]\n${jsonToReadableText(item, depth + 1)}`)
      .join('\n');
  }

  return Object.entries(value as Record<string, unknown>)
    .map(([key, val]) => {
      if (val !== null && typeof val === 'object') {
        return `${indent}${key}:\n${jsonToReadableText(val, depth + 1)}`;
      }
      return `${indent}${key}: ${String(val)}`;
    })
    .join('\n');
}

async function ocrViaGemini(buffer: Buffer, mimeType: string, contextLabel: string): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: 'gemini-3.6-flash' });

  const result = await model.generateContent([
    { inlineData: { data: buffer.toString('base64'), mimeType } },
    'Transcribe all text from this document accurately. Maintain tables, lists, headers, and structure as best as possible. Do not include any explanations, introductory text, or markdown code blocks around the transcription.'
  ]);

  console.log(`[RAG OCR Ingestion] Gemini 2.0 Flash multimodal transcription complete for: ${contextLabel}`);
  return result.response.text() || '';
}

/**
 * Parses file buffers depending on their MIME type.
 * Supports PDF (with OCR fallback), DOCX, TXT, MD, CSV, JSON, and Image OCR via Gemini.
 * Returns page-level text when the source format has real page boundaries (PDF only,
 * when the parser text was extracted directly rather than via the OCR fallback).
 */
export async function parseDocument(
  buffer: Buffer,
  mimeType: string,
  fileName: string
): Promise<ParsedDocument> {
  const cleanMime = mimeType.toLowerCase().trim();

  // 1. Plain Text / Markdown files
  if (
    cleanMime === 'text/plain' ||
    cleanMime === 'text/markdown' ||
    fileName.endsWith('.txt') ||
    fileName.endsWith('.md')
  ) {
    return { text: buffer.toString('utf-8') };
  }

  // 2. CSV Files
  if (cleanMime === 'text/csv' || fileName.endsWith('.csv') || cleanMime === 'application/csv') {
    try {
      console.log(`[RAG Ingestion] Parsing CSV file: ${fileName}...`);
      return { text: parseCSV(buffer) };
    } catch (e) {
      console.error(`[RAG CSV Parse Error] failed to parse: ${fileName}`, e);
      throw new Error(`Failed to parse CSV document: ${e instanceof Error ? e.message : 'Unknown error'}`);
    }
  }

  // 3. JSON files
  if (cleanMime === 'application/json' || fileName.endsWith('.json')) {
    try {
      console.log(`[RAG Ingestion] Parsing JSON file: ${fileName}...`);
      const parsed = JSON.parse(buffer.toString('utf-8'));
      return { text: jsonToReadableText(parsed) };
    } catch (e) {
      console.error(`[RAG JSON Parse Error] failed to parse: ${fileName}`, e);
      throw new Error(`Failed to parse JSON document: ${e instanceof Error ? e.message : 'Unknown error'}`);
    }
  }

  // 4. DOCX files
  if (
    cleanMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    fileName.endsWith('.docx')
  ) {
    try {
      const result = await mammoth.extractRawText({ buffer });
      return { text: result.value || '' };
    } catch (e) {
      console.error(`[RAG DOCX Parse Error] failed to parse: ${fileName}`, e);
      throw new Error(`Failed to parse DOCX document structure: ${e instanceof Error ? e.message : 'Unknown error'}`);
    }
  }

  // 5. PDF files (with scanned/empty OCR fallback)
  if (cleanMime === 'application/pdf' || fileName.endsWith('.pdf')) {
    try {
      const { PDFParse } = require('pdf-parse');
      const parser = new PDFParse(new Uint8Array(buffer));
      await parser.load();
      const data = await parser.getText();
      const parsedText = data.text || '';

      // If the parsed text is sufficient, return it — including per-page breakdown
      // when the library provided one, so the chunker can attribute page numbers.
      if (parsedText.trim().length >= 30) {
        const pages: ParsedPage[] | undefined =
          Array.isArray(data.pages) && data.pages.length > 0
            ? data.pages.map((p: { num: number; text: string }) => ({ pageNumber: p.num, text: p.text }))
            : undefined;
        return { text: parsedText, pages };
      }

      // Fallback: scanned/image-only PDF. Never OCR a searchable PDF — this branch
      // is only reached when direct text extraction yielded under 30 characters.
      console.log(`[RAG PDF Ingestion] Scanned PDF detected (parsed characters < 30) for: ${fileName}. Running Gemini 2.0 Flash multimodal OCR...`);
      const ocrText = await ocrViaGemini(buffer, 'application/pdf', fileName);
      // No reliable per-page boundary from a single whole-document OCR call.
      return { text: ocrText };
    } catch (e) {
      console.error(`[RAG PDF Parse Error] failed to parse or run OCR: ${fileName}`, e);
      throw new Error(`Failed to parse PDF document structure: ${e instanceof Error ? e.message : 'Unknown error'}`);
    }
  }

  // 6. Image OCR via Gemini
  if (
    cleanMime.startsWith('image/') ||
    fileName.endsWith('.png') ||
    fileName.endsWith('.jpg') ||
    fileName.endsWith('.jpeg')
  ) {
    console.log(`[RAG OCR Ingestion] Processing image document: ${fileName} via Gemini 2.0 Flash...`);
    try {
      const ocrText = await ocrViaGemini(buffer, cleanMime.startsWith('image/') ? cleanMime : 'image/png', fileName);
      return { text: ocrText };
    } catch (e) {
      console.error(`[RAG OCR Parse Error] failed to transcribe: ${fileName}`, e);
      throw new Error(`Failed to perform OCR on image document: ${e instanceof Error ? e.message : 'Unknown error'}`);
    }
  }

  throw new Error(`Unsupported document file format: ${mimeType}`);
}
