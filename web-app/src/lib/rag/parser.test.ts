import { describe, it, expect, vi } from 'vitest';

vi.mock('mammoth', () => ({
  default: {
    extractRawText: vi.fn().mockResolvedValue({ value: 'mocked docx text' })
  }
}));

vi.mock('@google/generative-ai', () => {
  return {
    GoogleGenerativeAI: class {
      constructor(apiKey: string) {}
      getGenerativeModel(config: any) {
        return {
          generateContent: vi.fn().mockResolvedValue({
            response: {
              text: () => 'mocked ocr text'
            }
          })
        };
      }
    }
  };
});

describe('RAG Parser', () => {
  describe('parseDocument', () => {
    it('should parse plain text buffer', async () => {
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('Hello, this is plain text content.', 'utf-8');
      const result = await parseDocument(buffer, 'text/plain', 'notes.txt');
      expect(result).toEqual({ text: 'Hello, this is plain text content.' });
    });

    it('should parse markdown content', async () => {
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('# Heading\n\nThis is **bold** text.', 'utf-8');
      const result = await parseDocument(buffer, 'text/markdown', 'readme.md');
      expect(result.text).toContain('# Heading');
      expect(result.text).toContain('**bold**');
    });

    it('should parse text with .txt extension', async () => {
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('Plain text file content', 'utf-8');
      const result = await parseDocument(buffer, 'text/plain', 'document.txt');
      expect(result).toEqual({ text: 'Plain text file content' });
    });

    it('should support image OCR for png files', async () => {
      process.env.GEMINI_API_KEY = 'mock-key';
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('fake png data', 'utf-8');
      const result = await parseDocument(buffer, 'image/png', 'photo.png');
      expect(result).toEqual({ text: 'mocked ocr text' });
    });

    it('should support image OCR for JPEG files', async () => {
      process.env.GEMINI_API_KEY = 'mock-key';
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('fake jpeg data', 'utf-8');
      const result = await parseDocument(buffer, 'image/jpeg', 'photo.jpg');
      expect(result).toEqual({ text: 'mocked ocr text' });
    });

    it('should throw error for unsupported formats', async () => {
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('some content', 'utf-8');
      await expect(
        parseDocument(buffer, 'application/zip', 'archive.zip')
      ).rejects.toThrow('Unsupported document file format');
    });

    it('should parse DOCX format using mammoth', async () => {
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('fake docx content', 'utf-8');
      const result = await parseDocument(buffer, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'doc.docx');
      expect(result).toEqual({ text: 'mocked docx text' });
    });

    it('should detect file type by extension when MIME is text/plain', async () => {
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('Markdown content', 'utf-8');
      const result = await parseDocument(buffer, 'text/plain', 'document.md');
      expect(result).toEqual({ text: 'Markdown content' });
    });

    it('should parse JSON format correctly', async () => {
      const { parseDocument } = await import('./parser');
      const json = { key: 'value', nested: { inner: 42 } };
      const buffer = Buffer.from(JSON.stringify(json), 'utf-8');
      const result = await parseDocument(buffer, 'application/json', 'data.json');
      expect(result.text).toContain('key: value');
      expect(result.text).toContain('inner: 42');
    });

    it('should parse CSV format correctly', async () => {
      const { parseDocument } = await import('./parser');
      const csv = 'Header1,Header2\nRow1Val1,Row1Val2\nRow2Val1,Row2Val2';
      const buffer = Buffer.from(csv, 'utf-8');
      const result = await parseDocument(buffer, 'text/csv', 'data.csv');
      expect(result.text).toContain('| Header1 | Header2 |');
      expect(result.text).toContain('| --- | --- |');
      expect(result.text).toContain('| Row1Val1 | Row1Val2 |');
    });
  });
});
