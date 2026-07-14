# Queue Operations Runbook

## Queue Depth Monitoring

```bash
# Check retry queue depth
curl -s http://localhost:3000/api/metrics | grep radha_queue_depth{queue="retry"}

# Check dead letter queue depth
curl -s http://localhost:3000/api/metrics | grep radha_queue_depth{queue="dead_letter"}

# Check tenant queue fairness
curl -s http://localhost:3000/api/metrics | grep radha_tenant_queue
```

## Dead Letter Queue Management

```bash
# Query dead letter items via API
# (requires authenticated session)

# Retry dead letter items — automatic via retryDeadLetter()
# Manual: update status to 'pending' to reprocess
```

## Tenant Queue Fairness

The system enforces per-tenant concurrency limits:

| Tier | Max Concurrent | Rate Limit |
|------|---------------|------------|
| Free | 2 | 1/sec |
| Standard | 5 | 5/sec |
| Premium | 10 | 20/sec |
| Enterprise | 25 | 50/sec |

## Troubleshooting

| Issue | Check | Resolution |
|-------|-------|------------|
| Queue backlog | Tenant metrics by tier | Scale workers or upgrade tier |
| Dead letter accumulation | Error messages in DLQ | Fix source issue, retry via API |
| Tenant starvation | Fairness metrics | Check if single tenant consuming all workers |
