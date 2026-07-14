import { db } from '../db/client';

export interface AIEvaluationResult {
  responseId: string;
  score: number;
  metrics: {
    relevance: number;
    accuracy: number;
    hallucinationRisk: number;
    confidence: number;
  };
  issues: string[];
  passed: boolean;
}

export interface EvaluationDataset {
  id: string;
  name: string;
  queries: EvaluationQuery[];
  createdAt: string;
}

export interface EvaluationQuery {
  query: string;
  expectedResponse: string;
  context?: string[];
  hotelId?: string;
  tolerance?: number;
}

const DEFAULT_SIMILARITY_THRESHOLD = 0.7;

function cosineSimilarity(a: string, b: string): number {
  const tokensA = a.toLowerCase().split(/\W+/);
  const tokensB = b.toLowerCase().split(/\W+/);
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  const intersection = new Set([...setA].filter(x => setB.has(x)));
  const denominator = Math.sqrt(setA.size) * Math.sqrt(setB.size);
  if (denominator === 0) return 0;
  return intersection.size / denominator;
}

function detectPotentialHallucinations(response: string, context: string[]): string[] {
  const issues: string[] = [];
  const factualClaims = response.match(/\b(\d+[,.]?\d*)\s*(rooms?|guests?|bookings?|percent|%|USD|INR|dollars?|rupees?)\b/gi);
  if (factualClaims) {
    for (const claim of factualClaims) {
      let found = false;
      for (const ctx of context) {
        if (ctx.toLowerCase().includes(claim.toLowerCase())) {
          found = true;
          break;
        }
      }
      if (!found) {
        issues.push(`Unverifiable factual claim: "${claim}" not found in context`);
      }
    }
  }
  return issues;
}

async function evaluateResponse(
  query: string,
  actualResponse: string,
  expectedResponse: string,
  context: string[],
  tolerance: number = DEFAULT_SIMILARITY_THRESHOLD
): Promise<AIEvaluationResult> {
  const similarity = cosineSimilarity(actualResponse, expectedResponse);
  const hallucinationIssues = detectPotentialHallucinations(actualResponse, context);
  const relevanceScore = Math.min(1, similarity + 0.1);
  const hallucinationRisk = hallucinationIssues.length > 0
    ? Math.min(1, hallucinationIssues.length * 0.3)
    : 0;

  const score = Math.max(0, (relevanceScore * 0.4 + (1 - hallucinationRisk) * 0.6));
  const passed = score >= tolerance && hallucinationRisk < 0.5;

  return {
    responseId: crypto.randomUUID(),
    score: Math.round(score * 100) / 100,
    metrics: {
      relevance: Math.round(relevanceScore * 100) / 100,
      accuracy: Math.round(similarity * 100) / 100,
      hallucinationRisk: Math.round(hallucinationRisk * 100) / 100,
      confidence: Math.round(Math.min(1, score + 0.1) * 100) / 100,
    },
    issues: hallucinationIssues,
    passed,
  };
}

export async function runEvaluationSuite(
  dataset: EvaluationDataset,
  generateResponse: (query: string, hotelId?: string) => Promise<string>
): Promise<{ results: AIEvaluationResult[]; summary: { total: number; passed: number; failed: number; averageScore: number } }> {
  const results: AIEvaluationResult[] = [];

  for (const query of dataset.queries) {
    try {
      const actualResponse = await generateResponse(query.query, query.hotelId);
      const result = await evaluateResponse(
        query.query,
        actualResponse,
        query.expectedResponse,
        query.context || [],
        query.tolerance
      );
      results.push(result);
    } catch (err) {
      results.push({
        responseId: crypto.randomUUID(),
        score: 0,
        metrics: { relevance: 0, accuracy: 0, hallucinationRisk: 1, confidence: 0 },
        issues: [`Evaluation failed: ${err instanceof Error ? err.message : String(err)}`],
        passed: false,
      });
    }
  }

  const passed = results.filter(r => r.passed).length;
  const averageScore = results.reduce((sum, r) => sum + r.score, 0) / results.length;

  return {
    results,
    summary: {
      total: results.length,
      passed,
      failed: results.length - passed,
      averageScore: Math.round(averageScore * 100) / 100,
    },
  };
}

export async function storeEvaluationResult(
  hotelId: string | null,
  suiteName: string,
  summary: { total: number; passed: number; failed: number; averageScore: number }
): Promise<void> {
  try {
    await db.query(
      `INSERT INTO ai_evaluation_results (hotel_id, suite_name, total_queries, passed, failed, average_score, evaluated_at)
       VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)`,
      [hotelId, suiteName, summary.total, summary.passed, summary.failed, summary.averageScore]
    );
  } catch (err) {
    console.error('[AI Evaluation] Failed to store results:', err);
  }
}
