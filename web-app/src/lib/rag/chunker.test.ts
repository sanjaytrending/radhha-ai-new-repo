import { describe, it, expect } from 'vitest';
import { chunkText } from './chunker';

describe('RAG Chunker', () => {
  it('should return empty array for empty text', () => {
    expect(chunkText('')).toEqual([]);
  });

  it('should return single chunk for short text', () => {
    const chunks = chunkText('Hello world');
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toBe('Hello world');
  });

  it('should handle default parameters', () => {
    const text = 'A moderately long text that should fit in one chunk with the default chunk size of 1000 characters.';
    const chunks = chunkText(text);
    expect(chunks).toHaveLength(1);
  });

  it('should split text at boundaries with small chunks', () => {
    const text = 'First chunk.\n\nSecond chunk.\n\nThird chunk.';
    const chunks = chunkText(text, 20, 5);
    expect(chunks.length).toBeGreaterThan(1);
  });

  it('should clean up excessive whitespace', () => {
    const text = 'Hello    world.    Extra    spaces.';
    const chunks = chunkText(text);
    expect(chunks[0]).not.toContain('    ');
  });
});
