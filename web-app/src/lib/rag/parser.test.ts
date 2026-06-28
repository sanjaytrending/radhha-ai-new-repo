import { describe, it, expect } from 'vitest';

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

    it('should throw error for image files', async () => {
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('fake png data', 'utf-8');
      await expect(
        parseDocument(buffer, 'image/png', 'photo.png')
      ).rejects.toThrow('Image and OCR document ingestion is planned');
    });

    it('should throw error for JPEG files', async () => {
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('fake jpeg data', 'utf-8');
      await expect(
        parseDocument(buffer, 'image/jpeg', 'photo.jpg')
      ).rejects.toThrow('Image and OCR document ingestion is planned');
    });

    it('should throw error for unsupported formats', async () => {
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('some content', 'utf-8');
      await expect(
        parseDocument(buffer, 'application/json', 'data.json')
      ).rejects.toThrow('Unsupported document file format');
    });

    it('should throw error for unsupported DOCX format', async () => {
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('fake docx content', 'utf-8');
      await expect(
        parseDocument(buffer, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'doc.docx')
      ).rejects.toThrow('Unsupported document file format');
    });

    it('should detect file type by extension when MIME is text/plain', async () => {
      const { parseDocument } = await import('./parser');
      const buffer = Buffer.from('Markdown content', 'utf-8');
      const result = await parseDocument(buffer, 'text/plain', 'document.md');
      expect(result).toBe('Markdown content');
    });
  });
});
