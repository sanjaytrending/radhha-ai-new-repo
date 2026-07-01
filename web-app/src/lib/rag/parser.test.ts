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
      expect(result).toBe('Hello, this is plain text content.');
    });

    it('should parse markdown content', async () => {
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('# Heading\n\nThis is **bold** text.', 'utf-8');
      const result = await parseDocument(buffer, 'text/markdown', 'readme.md');
      expect(result).toContain('# Heading');
      expect(result).toContain('**bold**');
    });

    it('should parse text with .txt extension', async () => {
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('Plain text file content', 'utf-8');
      const result = await parseDocument(buffer, 'text/plain', 'document.txt');
      expect(result).toBe('Plain text file content');
    });

    it('should support image OCR for png files', async () => {
      process.env.GEMINI_API_KEY = 'mock-key';
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('fake png data', 'utf-8');
      const result = await parseDocument(buffer, 'image/png', 'photo.png');
      expect(result).toBe('mocked ocr text');
    });

    it('should support image OCR for JPEG files', async () => {
      process.env.GEMINI_API_KEY = 'mock-key';
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('fake jpeg data', 'utf-8');
      const result = await parseDocument(buffer, 'image/jpeg', 'photo.jpg');
      expect(result).toBe('mocked ocr text');
    });

    it('should throw error for unsupported formats', async () => {
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('some content', 'utf-8');
      await expect(
        parseDocument(buffer, 'application/json', 'data.json')
      ).rejects.toThrow('Unsupported document file format');
    });

    it('should parse DOCX format using mammoth', async () => {
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('fake docx content', 'utf-8');
      const result = await parseDocument(buffer, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'doc.docx');
      expect(result).toBe('mocked docx text');
    });

    it('should detect file type by extension when MIME is text/plain', async () => {
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('Markdown content', 'utf-8');
      const result = await parseDocument(buffer, 'text/plain', 'document.md');
      expect(result).toBe('Markdown content');
    });
  });
});
