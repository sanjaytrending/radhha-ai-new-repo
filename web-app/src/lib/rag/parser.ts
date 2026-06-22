/**
 * Parses file buffers depending on their MIME type.
 * Supports PDF, TXT, and provides hooks for future OCR/image document ingestion.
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

  // 2. PDF files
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

  // 3. Image OCR placeholder (Support future image/OCR document ingestion)
  if (cleanMime.startsWith('image/') || fileName.endsWith('.png') || fileName.endsWith('.jpg') || fileName.endsWith('.jpeg')) {
    console.log(`[RAG Future OCR Trigger] Received image format: ${cleanMime}. Routing to multimodal description hook.`);
    
    // In production, this can call Google Gemini (Gemini 2.5 Pro natively parses text from images):
    // const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    // const model = genAI.getGenerativeModel({ model: "gemini-2.5-pro" });
    // const result = await model.generateContent([
    //   { inlineData: { data: buffer.toString("base64"), mimeType } },
    //   "Transcribe all text from this document image accurately. Do not add explanations."
    // ]);
    // return result.response.text();
    
    throw new Error('Image and OCR document ingestion is planned for future rollout. Please upload PDF or Text documents for now.');
  }

  throw new Error(`Unsupported document file format: ${mimeType}`);
}
