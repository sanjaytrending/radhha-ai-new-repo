/**
 * KnowledgeReviewService — Provides AI-driven operations on RAG documents.
 *
 * Operations supported:
 *   - summarizeDocument
 *   - generateFAQ
 *   - findRisks
 *   - reviewCompliance
 *   - reviewSecurity
 *   - explainDocument
 *
 * Uses the hotel's configured chat LLM via executeAIAgent.
 */

import { db } from '@/lib/db/client';
import { getHotelConfig } from '@/lib/db';
import { executeAIAgent, type ChatMessage } from '@/lib/ai/gateway';

// ── Helpers ─────────────────────────────────────────────────────────────────

async function getDocumentText(hotelId: string, documentId: string): Promise<{ title: string; content: string }> {
  const res = await db.tenantQuery(
    hotelId,
    `SELECT title, content FROM knowledge_documents WHERE id = $1 AND hotel_id = $2`,
    [documentId, hotelId]
  );
  if (res.rowCount === 0) {
    throw new Error(`Document not found: ${documentId}`);
  }
  return {
    title: res.rows[0].title,
    content: res.rows[0].content || 'No readable text content available.',
  };
}

async function runReviewPrompt(
  hotelId: string,
  systemPrompt: string,
  docTitle: string,
  docContent: string
): Promise<string> {
  const hotel = await getHotelConfig(hotelId);
  if (!hotel) throw new Error('Hotel tenant configuration not found.');

  const provider = hotel.model_config.provider;
  const model = hotel.model_config.model;
  let apiKey = '';

  if (provider === 'openai') apiKey = process.env.OPENAI_API_KEY || '';
  else if (provider === 'gemini') apiKey = process.env.GEMINI_API_KEY || '';
  else if (provider === 'xai' || provider === 'grok') apiKey = process.env.XAI_API_KEY || '';
  else if (provider === 'groq') apiKey = process.env.GROQ_API_KEY || '';

  // Limit content sent to LLM to avoid token limit errors for huge files
  const maxContentLength = 40000; // ~10k tokens
  const truncatedContent = docContent.length > maxContentLength
    ? docContent.substring(0, maxContentLength) + '\n\n[Content truncated for length]'
    : docContent;

  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt },
    {
      role: 'user',
      content: `Document Title: ${docTitle}\n\nDocument Content:\n${truncatedContent}`,
    },
  ];

  const response = await executeAIAgent(provider, model, apiKey, messages);
  return response.text;
}

// ── Public Service Interface ────────────────────────────────────────────────

export async function summarizeDocument(hotelId: string, documentId: string): Promise<string> {
  const { title, content } = await getDocumentText(hotelId, documentId);
  const prompt = `Summarize this document clearly and concisely. Highlight key takeaways, sections, and important details. Present your summary in clean Markdown format with bold text, lists, and headers where appropriate. Do not reference page numbers unless absolutely necessary.`;
  return runReviewPrompt(hotelId, prompt, title, content);
}

export async function generateFAQ(hotelId: string, documentId: string): Promise<string> {
  const { title, content } = await getDocumentText(hotelId, documentId);
  const prompt = `Based on the following document, generate a list of the top 8-12 frequently asked questions (FAQs) and their corresponding, accurate answers. Format your output as a Q&A list in clean Markdown. The answers must be directly supported by the text.`;
  return runReviewPrompt(hotelId, prompt, title, content);
}

export async function findRisks(hotelId: string, documentId: string): Promise<string> {
  const { title, content } = await getDocumentText(hotelId, documentId);
  const prompt = `Analyze this document to identify any potential risks, liabilities, gaps, contradictions, or operational issues. Format your output in Markdown with a clear list of concerns and recommended mitigation steps.`;
  return runReviewPrompt(hotelId, prompt, title, content);
}

export async function reviewCompliance(hotelId: string, documentId: string): Promise<string> {
  const { title, content } = await getDocumentText(hotelId, documentId);
  const prompt = `Review this document for regulatory and organizational compliance (e.g. hotel policies, standard operating procedures, guest terms). Identify areas where operations might fall out of compliance or need audit. Format in Markdown.`;
  return runReviewPrompt(hotelId, prompt, title, content);
}

export async function reviewSecurity(hotelId: string, documentId: string): Promise<string> {
  const { title, content } = await getDocumentText(hotelId, documentId);
  const prompt = `Conduct a security and privacy review of this document. Identify any leaked credentials, API keys, sensitive PII, or security procedure vulnerabilities mentioned. Suggest remediations. Format in Markdown.`;
  return runReviewPrompt(hotelId, prompt, title, content);
}

export async function explainDocument(hotelId: string, documentId: string): Promise<string> {
  const { title, content } = await getDocumentText(hotelId, documentId);
  const prompt = `Provide an easy-to-understand explanation of this document, translating any complex terminology or corporate jargon into clear plain language suitable for junior staff training. Format in Markdown.`;
  return runReviewPrompt(hotelId, prompt, title, content);
}
