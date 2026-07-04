import type { ParsedDocument, ParsedPage } from './parser';

/**
 * Chunker service for Radha AI RAG Document Ingestion.
 * Recursively splits text at logical boundaries (paragraphs, newlines, sentences, words)
 * with a sliding window overlap.
 *
 * Kept as a standalone character-based splitter (used internally by chunkDocument for
 * oversized paragraphs, and directly by callers that only have a flat string with no
 * page/heading structure worth detecting, e.g. single-chunk correction documents).
 */
export function chunkText(
  text: string,
  chunkSize: number = 2400,
  chunkOverlap: number = 360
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

// ── Semantic chunking (Phase 2) ─────────────────────────────────────────────

export interface Chunk {
  content: string;
  pageNumber: number | null;
  heading: string | null;
  section: string | null;
  paragraphIndex: number;
  chunkIndex: number;
}

interface Paragraph {
  text: string;
  pageNumber: number | null;
  paragraphIndex: number;
  heading: string | null;
  section: string | null;
}

// Heading/section detection patterns, checked in preference order per paragraph.
const MARKDOWN_HEADING_RE = /^(#{1,6})\s+(.+)$/;
const NUMBERED_SECTION_RE = /^\d+(?:\.\d+)*\.?\s+[A-Z].{2,80}$/;
const ALL_CAPS_HEADING_RE = /^[A-Z0-9 &\-,]{4,60}$/;

/**
 * Inspects a single paragraph's first line and classifies it as a heading/section
 * marker, if it looks like one. Returns null if the paragraph is regular body text.
 */
function detectHeading(paragraphText: string): { heading: string; isMajor: boolean } | null {
  const firstLine = paragraphText.split('\n')[0].trim();
  if (!firstLine || firstLine.length > 80) return null;

  const mdMatch = firstLine.match(MARKDOWN_HEADING_RE);
  if (mdMatch) {
    const level = mdMatch[1].length;
    return { heading: mdMatch[2].trim(), isMajor: level <= 2 };
  }

  if (NUMBERED_SECTION_RE.test(firstLine)) {
    return { heading: firstLine, isMajor: true };
  }

  // ALL-CAPS short standalone line, not a full sentence (no trailing period),
  // and short enough to plausibly be a heading rather than a shouted sentence.
  if (
    ALL_CAPS_HEADING_RE.test(firstLine) &&
    firstLine === firstLine.toUpperCase() &&
    !firstLine.endsWith('.') &&
    firstLine.split(/\s+/).length <= 8
  ) {
    return { heading: firstLine, isMajor: true };
  }

  return null;
}

/**
 * Splits parsed document pages/text into paragraphs on blank-line boundaries,
 * carrying forward a running heading/section state (once detected, every
 * subsequent paragraph inherits it until a new heading/section is found).
 */
function splitIntoParagraphs(parsed: ParsedDocument): Paragraph[] {
  const blocks: { pageNumber: number | null; text: string }[] = parsed.pages && parsed.pages.length > 0
    ? parsed.pages.map((p: ParsedPage) => ({ pageNumber: p.pageNumber, text: p.text }))
    : [{ pageNumber: null, text: parsed.text }];

  const paragraphs: Paragraph[] = [];
  let paragraphIndex = 0;
  let currentHeading: string | null = null;
  let currentSection: string | null = null;

  for (const block of blocks) {
    const rawParagraphs = block.text.split(/\n\s*\n/).map(p => p.trim()).filter(p => p.length > 0);

    for (const rawParagraph of rawParagraphs) {
      const detected = detectHeading(rawParagraph);
      if (detected) {
        currentHeading = detected.heading;
        if (detected.isMajor) {
          currentSection = detected.heading;
        }
        // A heading-only paragraph still needs to be searchable/citable, so keep
        // it as its own (short) paragraph rather than discarding it.
      }

      paragraphs.push({
        text: rawParagraph,
        pageNumber: block.pageNumber,
        paragraphIndex: paragraphIndex++,
        heading: currentHeading,
        section: currentSection,
      });
    }
  }

  return paragraphs;
}

const DEFAULT_TARGET_TOKENS = 650; // within the 500-800 token target band
const DEFAULT_OVERLAP_RATIO = 0.12; // within the 10-15% overlap target band
const CHARS_PER_TOKEN = 4; // no tokenizer installed — documented char/4 approximation, adequate for chunk sizing

/**
 * Semantic chunking: page-aware -> paragraph-aware -> heading/section-tagged ->
 * sentence-boundary-respecting token-budget sizing, with overlap that never
 * crosses a page boundary. Replaces fixed-character chunking for document
 * ingestion; each returned chunk carries full citation metadata.
 */
export function chunkDocument(
  parsed: ParsedDocument,
  opts?: { targetTokens?: number; overlapRatio?: number }
): Chunk[] {
  const targetTokens = opts?.targetTokens ?? DEFAULT_TARGET_TOKENS;
  const overlapRatio = opts?.overlapRatio ?? DEFAULT_OVERLAP_RATIO;
  const targetChars = targetTokens * CHARS_PER_TOKEN;
  const overlapChars = Math.round(targetChars * overlapRatio);
  // Hard ceiling before we force-split a paragraph mid-sentence — a bit above
  // the target so a paragraph that slightly overshoots isn't needlessly split.
  const maxChars = Math.round(targetChars * 1.3);

  const paragraphs = splitIntoParagraphs(parsed);
  const chunks: Chunk[] = [];
  let chunkIndex = 0;

  let bufferParagraphs: Paragraph[] = [];
  let bufferChars = 0;

  const flush = (overlapTailFromPrevious?: string) => {
    if (bufferParagraphs.length === 0) return;
    const first = bufferParagraphs[0];
    let content = bufferParagraphs.map(p => p.text).join('\n\n');
    if (overlapTailFromPrevious) {
      content = `${overlapTailFromPrevious}\n\n${content}`;
    }
    chunks.push({
      content: content.trim(),
      pageNumber: first.pageNumber,
      heading: first.heading,
      section: first.section,
      paragraphIndex: first.paragraphIndex,
      chunkIndex: chunkIndex++,
    });
  };

  let pendingOverlap: string | undefined;

  for (const paragraph of paragraphs) {
    // A single paragraph that alone exceeds the max budget must be hard-split
    // (via the existing sentence-boundary-aware chunkText helper) rather than
    // accumulated — otherwise a huge paragraph would produce one giant chunk.
    if (paragraph.text.length > maxChars) {
      // Flush whatever's buffered first, so the oversized paragraph starts its own chunk(s).
      if (bufferParagraphs.length > 0) {
        flush(pendingOverlap);
        pendingOverlap = undefined;
        bufferParagraphs = [];
        bufferChars = 0;
      }
      const subChunks = chunkText(paragraph.text, targetChars, overlapChars);
      for (const sub of subChunks) {
        chunks.push({
          content: sub,
          pageNumber: paragraph.pageNumber,
          heading: paragraph.heading,
          section: paragraph.section,
          paragraphIndex: paragraph.paragraphIndex,
          chunkIndex: chunkIndex++,
        });
      }
      continue;
    }

    const bufferPage = bufferParagraphs.length > 0 ? bufferParagraphs[bufferParagraphs.length - 1].pageNumber : null;
    const crossingPageBoundary = bufferParagraphs.length > 0 && bufferPage !== paragraph.pageNumber;
    const nextChars = bufferChars + paragraph.text.length + (bufferParagraphs.length > 0 ? 2 : 0);

    if (bufferParagraphs.length > 0 && (nextChars > targetChars || crossingPageBoundary)) {
      // A page boundary always forces a break — a chunk must never blend content from
      // two pages under one reported page_number, even if both are individually small.
      // Overlap is only carried forward when we're NOT crossing a page boundary.
      const fullChunkText = bufferParagraphs.map(p => p.text).join('\n\n');
      flush(pendingOverlap);

      pendingOverlap = crossingPageBoundary
        ? undefined
        : fullChunkText.slice(-overlapChars).trim();

      bufferParagraphs = [];
      bufferChars = 0;
    }

    bufferParagraphs.push(paragraph);
    bufferChars += paragraph.text.length + (bufferParagraphs.length > 1 ? 2 : 0);
  }

  flush(pendingOverlap);

  return chunks;
}
