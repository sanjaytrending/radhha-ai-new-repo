# AI Integrations Skill

## Trigger
Use when: Creating or modifying AI provider integrations, agent logic, RAG pipeline, or intent classification.

## Architecture
- **Gateway pattern**: All providers behind `src/lib/ai/gateway.ts`
- **Supported providers**: OpenAI, Gemini, xAI/Grok, Groq
- **Hotel-level config**: Each hotel can specify provider and API keys
- **Cost tracking**: Every AI call logged to `ai_token_logs`

## Provider Integration Template

```ts
// src/lib/ai/providers/new-provider.ts
import { AIProvider, AIRequest, AIResponse } from "../types";

export class NewProvider implements AIProvider {
  private client: SomeClient;

  constructor(config: { apiKey: string; baseUrl?: string }) {
    this.client = new SomeClient({ apiKey: config.apiKey });
  }

  async generate(request: AIRequest): Promise<AIResponse> {
    const startTime = Date.now();
    const result = await this.client.chat.completions.create({
      model: request.model ?? "default-model",
      messages: request.messages,
      temperature: request.temperature ?? 0.7,
    });
    return {
      content: result.choices[0].message.content ?? "",
      model: result.model,
      usage: {
        promptTokens: result.usage?.prompt_tokens ?? 0,
        completionTokens: result.usage?.completion_tokens ?? 0,
        totalTokens: result.usage?.total_tokens ?? 0,
      },
      latencyMs: Date.now() - startTime,
    };
  }
}
```

## RAG Pipeline (Trigger.dev)
```
ingestDocumentTask
  └→ validateDocument (check file type, size, virus scan)
     └→ extractDocument (parse PDF/DOCX/TXT)
        └→ chunkDocument (split into semantic chunks)
           └→ embedDocument (generate vector embeddings)
              └→ indexDocument (store in pgvector)
                 └→ notifyIngestion (webhook/notification)
```

## Validation Checklist
- [ ] Provider extends `AIProvider` interface
- [ ] Gateway updated with new provider in `src/lib/ai/gateway.ts`
- [ ] Cost tracking via `ai_token_logs` insert
- [ ] Hotel-level provider config supported
- [ ] Fallback logic for provider failures
- [ ] Token limits and rate limiting handled
- [ ] Pino logging for all AI interactions
- [ ] Tests in `src/lib/ai/` matching existing patterns
- [ ] Provider added to hotel settings schema if needed

## References
- `src/lib/ai/` — gateway, agents, providers
- `src/lib/rag/` — RAG pipeline
- `src/trigger/rag/` — Trigger.dev RAG tasks
- `context/ARCHITECTURE.md` — AI system topology
