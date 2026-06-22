/**
 * Chunker service for Radha AI RAG Document Ingestion.
 * Recursively splits text at logical boundaries (paragraphs, newlines, sentences, words)
 * with a sliding window overlap.
 */
export function chunkText(
  text: string,
  chunkSize: number = 1000,
  chunkOverlap: number = 200
): string[] {
  const chunks: string[] = [];
  let currentIndex = 0;

  // Clean double spaces and empty segments
  const sanitizedText = text.replace(/[ \t]+/g, ' ').trim();

  while (currentIndex < sanitizedText.length) {
    let endIndex = currentIndex + chunkSize;
    
    if (endIndex >= sanitizedText.length) {
      chunks.push(sanitizedText.substring(currentIndex).trim());
      break;
    }

    // Look back inside the last 150 characters to find a good split boundary
    const lookbackThreshold = 150;
    const windowStart = Math.max(currentIndex, endIndex - lookbackThreshold);
    const searchWindow = sanitizedText.substring(windowStart, endIndex);

    let splitIndex = -1;

    // Check boundaries in order of preference: paragraph, newline, sentence, word
    const boundaries = ['\n\n', '\n', '. ', '? ', '! ', ' '];
    for (const boundary of boundaries) {
      const idx = searchWindow.lastIndexOf(boundary);
      if (idx !== -1) {
        splitIndex = windowStart + idx + (boundary.trim() === '.' || boundary.trim() === '?' || boundary.trim() === '!' ? 2 : 1);
        break;
      }
    }

    // If a boundary is found, split there, otherwise split hard at the chunk size
    if (splitIndex !== -1 && splitIndex > currentIndex) {
      endIndex = splitIndex;
    }

    const chunk = sanitizedText.substring(currentIndex, endIndex).trim();
    if (chunk.length > 5) {
      chunks.push(chunk);
    }

    currentIndex = endIndex - chunkOverlap;

    // Safeguard against infinite loops
    if (currentIndex >= endIndex) {
      currentIndex = endIndex;
    }
  }

  return chunks;
}
