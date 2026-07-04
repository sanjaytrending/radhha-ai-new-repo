/**
 * Security Analyzer — AI-Powered Security Review
 * 
 * Uses the existing AI gateway to generate detailed security analysis
 * for individual scan findings.
 */

import { executeAIAgent } from '../../ai/gateway';
import type { ChatMessage } from '../../ai/openai';
import { getChildLogger } from '../../logger';

const logger = getChildLogger('security-ai-review');

export interface AISecurityReview {
  explanation: string;
  exploitScenario: string;
  owaspReference: string;
  suggestedFix: string;
  affectedFiles: string;
}

/**
 * Generate an AI-powered security review for a specific finding.
 * Reuses the existing AI gateway (Groq → Gemini → OpenAI → Grok failover).
 */
export async function generateSecurityReview(finding: {
  ruleId: string;
  category: string;
  severity: string;
  confidence: string;
  message: string;
  snippet: string;
  file: string;
  line: number;
  cwe: string;
  owasp: string;
  recommendation: string;
}): Promise<AISecurityReview> {
  const systemPrompt = `You are a Senior Application Security Engineer conducting a code security review.

Your task is to analyze a security finding and provide a STRUCTURED security review.

Respond in EXACTLY this format with these 5 sections. Use markdown formatting:

## Why This Is Dangerous
[Explain what the vulnerability is and why it matters in this specific context]

## Example Exploit Scenario
[Provide a concrete, realistic attack scenario showing how an attacker could exploit this vulnerability]

## OWASP Reference
[Reference the relevant OWASP Top 10 category with a brief explanation of how this finding maps to it]

## Suggested Fix
[Provide a specific code-level fix. Show before/after code if possible]

## Affected Scope
[Describe what other parts of the application might be affected by similar patterns]

Be specific, technical, and actionable. Do not use generic advice.`;

  const userMessage = `Analyze this security finding:

**Rule**: ${finding.ruleId} — ${finding.category}
**Severity**: ${finding.severity} | **Confidence**: ${finding.confidence}
**CWE**: ${finding.cwe} | **OWASP**: ${finding.owasp}
**File**: ${finding.file}:${finding.line}

**Finding**: ${finding.message}

**Code Snippet**:
\`\`\`typescript
${finding.snippet}
\`\`\`

**Initial Recommendation**: ${finding.recommendation}`;

  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userMessage },
  ];

  try {
    const response = await executeAIAgent(
      'groq',
      'llama-3.3-70b-versatile',
      process.env.GROQ_API_KEY || '',
      messages
    );

    const content = response.message || '';

    // Parse sections from the response
    const sections = parseSections(content);

    return {
      explanation: sections['Why This Is Dangerous'] || 'Analysis not available.',
      exploitScenario: sections['Example Exploit Scenario'] || 'No exploit scenario generated.',
      owaspReference: sections['OWASP Reference'] || `${finding.owasp}: ${finding.cwe}`,
      suggestedFix: sections['Suggested Fix'] || finding.recommendation,
      affectedFiles: sections['Affected Scope'] || 'Review similar patterns across the codebase.',
    };
  } catch (err) {
    logger.error({ error: err instanceof Error ? err.message : String(err), ruleId: finding.ruleId }, '[AI Security Review] Failed to generate review');

    // Return a structured response using the static finding data
    return {
      explanation: `This ${finding.severity} severity ${finding.category} vulnerability (${finding.cwe}) was detected with ${finding.confidence} confidence.`,
      exploitScenario: 'AI review unavailable. Please analyze the code snippet manually.',
      owaspReference: `${finding.owasp} — See https://owasp.org/Top10/`,
      suggestedFix: finding.recommendation,
      affectedFiles: `Review ${finding.file} and similar files for the same pattern.`,
    };
  }
}

/**
 * Parse markdown sections from AI response.
 */
function parseSections(content: string): Record<string, string> {
  const sections: Record<string, string> = {};
  const lines = content.split('\n');
  let currentSection = '';
  let currentContent: string[] = [];

  for (const line of lines) {
    const headerMatch = line.match(/^##\s+(.+)/);
    if (headerMatch) {
      if (currentSection) {
        sections[currentSection] = currentContent.join('\n').trim();
      }
      currentSection = headerMatch[1].trim();
      currentContent = [];
    } else {
      currentContent.push(line);
    }
  }

  if (currentSection) {
    sections[currentSection] = currentContent.join('\n').trim();
  }

  return sections;
}
