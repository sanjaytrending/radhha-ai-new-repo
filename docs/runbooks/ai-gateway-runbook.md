# AI Gateway Operations Runbook

## Provider Status Check

```bash
# Check all provider statuses
curl -s http://localhost:3000/api/health | jq .ai

# Check per-provider latency
curl -s http://localhost:3000/api/metrics | grep radha_ai_response_time_ms

# Check TTFT
curl -s http://localhost:3000/api/metrics | grep radha_ai_ttft_ms
```

## Cost Monitoring

```bash
# Check cost by provider
curl -s http://localhost:3000/api/metrics | grep radha_ai_cost_total

# Check token usage
curl -s http://localhost:3000/api/metrics | grep radha_ai_tokens_total

# Check hotel budget status via API
# (requires authenticated session)
```

## Fallback Chain

The default fallback chain is: `Groq → Gemini → OpenAI → Grok`

To customize per-hotel, set `priorityOrder` in the gateway call.

## Troubleshooting

| Issue | Check | Resolution |
|-------|-------|------------|
| All providers failing | API key validity, network | Set `AI_ALLOW_MOCK_FALLBACK=true` (dev only) |
| High latency | Per-provider response times | Rearrange fallback order |
| Cost over budget | `radha_ai_cost_total` metric | Reduce model tier or set budget limits |
| Provider returns errors | Provider status page | Remove provider from queue via env |
