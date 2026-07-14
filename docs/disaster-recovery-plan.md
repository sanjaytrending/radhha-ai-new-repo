# Radha AI — Disaster Recovery Plan

## Overview
This document defines the disaster recovery procedures for the Radha AI platform. It covers failure scenarios, recovery procedures, backup validation, and operational runbooks.

## Recovery Objectives

| Metric | Target | Current | Verification |
|--------|--------|---------|-------------|
| RPO (Recovery Point Objective) | 1 hour | 1 hour (WAL streaming + hourly pg_dump) | `scripts/backup-verify.mjs` |
| RTO (Recovery Time Objective) | 30 minutes | 15-30 min (DB size dependent) | Restore duration tracked in backup logs |
| MTTR (Mean Time to Recover) | 15 minutes | 10 min (auto-restart patterns) | Monitored via health check uptime |

## Architecture Overview

```
┌─────────────┐     ┌──────────────┐     ┌──────────────┐
│  PostgreSQL  │────►│  WAL Archive  │────►│  S3/GCS      │
│  (Primary)   │     │  (continuous) │     │  (offsite)   │
└──────┬───────┘     └──────────────┘     └──────────────┘
       │
       │ streaming replication
       ▼
┌─────────────┐     ┌──────────────┐
│  PostgreSQL  │     │  Hourly      │
│  (Standby)   │     │  pg_dump     │
└─────────────┘     └──────────────┘
                          │
                          ▼
                    ┌──────────────┐
                    │  Backup      │
                    │  Validation  │
                    │  (automated) │
                    └──────────────┘
```

## Failure Scenarios

### Scenario 1: PostgreSQL Primary Failure

**Impact:** Complete service outage. All API endpoints return 500.

**Symptoms:** Health check database component fails. PgBouncer reports connection errors.

**Recovery Steps:**

1. **Verify failure:**
   ```bash
   docker compose ps postgres
   docker compose logs postgres --tail 50
   pg_isready -h localhost -p 5432
   ```

2. **Attempt auto-recovery:**
   ```bash
   docker compose restart postgres
   # Check logs for recovery progress
   docker compose logs postgres --tail 20
   ```

3. **If restart fails — promote standby:**
   ```bash
   # On standby node
   pg_ctl promote -D /var/lib/postgresql/data
   
   # Update PgBouncer config to point to new primary
   # Update application DATABASE_URL
   ```

4. **If no standby — restore from latest backup:**
   ```bash
   # List available backups
   ls -lt /backups/radha_ai_*.dump
   
   # Restore
   pg_restore -h new-host -U radha_app -d radha_ai \
     --verbose --no-owner --no-privileges \
     /backups/radha_ai_LATEST.dump
   ```

5. **Point-in-Time Recovery (PITR)** — for minimal data loss:
   ```bash
   # 1. Restore base backup
   pg_restore -d radha_ai /backups/radha_ai_base.dump
   
   # 2. Configure recovery with WAL
   # Create standby.signal and postgresql.auto.conf:
   # restore_command = 'aws s3 cp s3://bucket/wal/%f %p'
   # recovery_target_time = '2026-07-13 12:00:00 UTC'
   
   # 3. Start PostgreSQL — it replays WAL to target time
   ```

**RTO:** 5 min (standby promotion) to 30 min (full restore). **RPO:** < 1 min (WAL) to 1 hour (dump).

---

### Scenario 2: WebSocket Server Failure

**Impact:** Real-time messaging unavailable. Staff dashboards not updated live. Queued messages preserved.

**Architecture:** Dual-replica with Redis pub/sub, Nginx `ip_hash` load balancing.

**Recovery Steps:**

1. **Docker auto-restart:** Container restarts via `restart: unless-stopped` policy (5-15s)
2. **During restart:** Remaining replica handles all traffic transparently
3. **Post-restart:** Clients reconnect with Socket.IO exponential backoff + JWT re-auth
4. **If both replicas fail:**
   ```bash
   docker compose up -d websocket-server
   docker compose logs websocket-server --tail 20
   ```

**RTO:** 0s (replica failover) to 15s (auto-restart). **No data loss** (state in Redis/PostgreSQL).

---

### Scenario 3: Redis Failure

**Impact:** Caching disabled, rate limiting degrades to DB backend, WebSocket pub/sub degraded.

**Recovery Steps:**

1. Docker auto-restarts Redis container
2. Rate limiter uses DB backend (fail-closed: blocks on uncertainty)
3. WebSocket servers reconnect after Redis restart
4. Verify: `redis-cli ping` → `PONG`

**RTO:** Auto-restart time (~10s). **RPO:** 0 (Redis is ephemeral cache).

---

### Scenario 4: Full Application Failure (Web App)

**Impact:** HTTP API unavailable. Background jobs continue via Trigger.dev.

**Recovery Steps:**

1. **Check health:**
   ```bash
   curl -f http://localhost:3000/api/health
   ```
2. **Check logs:**
   ```bash
   docker compose logs web-app --tail 100
   ```
3. **Restart:**
   ```bash
   docker compose restart web-app
   ```
4. **If persistent — rollback:**
   ```bash
   docker compose down web-app
   docker compose up -d web-app  # uses previous image
   ```

**RTO:** 10-30s (restart) to 5 min (rollback).

---

### Scenario 5: Full Region Failure

**Impact:** Complete service unavailability.

**Prerequisites:** Multi-region deployment with DNS failover.

**Recovery Steps:**

1. Verify secondary region has recent backups
2. Promote PostgreSQL standby in secondary region
3. Update DNS (TTL 60s for fast failover)
4. Verify all services in secondary region
5. Run `npm run validate:arch` to verify infrastructure

**RTO:** 5-15 min (DNS propagation). **RPO:** < 1 hour (WAL shipping).

---

## Backup Strategy

| Backup Type | Frequency | Retention | Target RPO |
|------------|-----------|-----------|------------|
| WAL archiving | Continuous | 7 days | < 1 minute |
| Full pg_dump | Hourly | 30 days | 1 hour |
| Schema-only | Daily | 90 days | N/A (documentation) |

## Backup Validation

Automated validation runs post-backup:

```bash
# Validate backup integrity
pg_restore -l /backups/radha_ai_LATEST.dump > /dev/null

# Full restore test (run in CI)
node scripts/backup-verify.mjs
```

The `scripts/backup-verify.mjs` script:
1. Creates a validation database
2. Restores the latest backup
3. Validates table count, row counts, and extensions
4. Measures restore duration
5. Cleans up the validation database
6. Reports metrics (RTO, integrity status)

## Secrets Management

| Secret | Source | Rotation | Backup |
|--------|--------|----------|--------|
| DATABASE_URL | `.env.production` | On credential change | Encrypted in vault |
| Encryption keys | `scripts/rotate-secrets.sh` | 90 days | Key escrow |
| JWT_SECRET | `.env.production` | 180 days | Key escrow |
| AI API keys | `.env.production` | Per-provider | Per-provider dashboard |
| WhatsApp tokens | Auto-rotated | 60 days | `token-rotation.ts` |

## Environment Isolation

| Environment | Database | Redis | Purpose |
|-------------|----------|-------|---------|
| Development | Local Docker | Local Docker | Feature development |
| Staging | Separate RDS | Separate ElastiCache | Integration testing |
| Production | Production RDS | Production ElastiCache | Live traffic |

All environments use the same Docker images — only configuration differs.

## Runbooks

### Database Health Check
```bash
# Connection check
curl -f http://localhost:3000/api/health | jq .database

# Pool stats
curl -f http://localhost:9090/api/metrics | grep radha_db_connection_pool

# Slow queries
docker compose logs postgres | grep "duration"
```

### AI Gateway Health Check
```bash
# Provider status
curl -f http://localhost:3000/api/health | jq .ai

# Cost metrics
curl -f http://localhost:9090/api/metrics | grep radha_ai_cost_total

# Latency
curl -f http://localhost:9090/api/metrics | grep radha_ai_response_time_ms
```

### Queue Health Check
```bash
# Retry queue depth
curl -f http://localhost:9090/api/metrics | grep radha_queue_depth

# Tenant fairness
curl -f http://localhost:9090/api/metrics | grep radha_tenant_queue
```

### Rollback Procedure
```bash
# 1. Identify previous stable image
docker images radha-ai-webapp

# 2. Roll back
docker compose stop web-app
docker compose up -d web-app  # uses :latest or tag

# 3. Verify
curl -f http://localhost:3000/api/health

# 4. If DB migration rollback needed
node scripts/db-rollback.mjs --version <previous>
```

## Monitoring Integration

| Alert | Action | Channel |
|-------|--------|---------|
| DatabaseDown | Auto-restart + page on-call | Slack #radha-critical |
| SlowAIResponses | Fallback provider switch | Slack #radha-alerts |
| QueueBacklog | Scale workers | Slack #radha-alerts |
| HighErrorRate | Rollback + page | Slack #radha-critical |
| BudgetExceeded | Rate-limit AI calls | Slack #radha-alerts |

## Testing Schedule

| Test | Frequency | Responsible |
|------|-----------|-------------|
| Backup restore test | Daily (automated) | CI pipeline |
| Failover test | Weekly | Infrastructure team |
| Full DR drill | Monthly | DevOps team |
| Secrets rotation | Quarterly | Security team |

## Contact

| Role | Contact | Escalation |
|------|---------|------------|
| Infrastructure Lead | [TBD] | 15 min |
| Database Administrator | [TBD] | 15 min |
| Security Officer | [TBD] | 30 min |
| DevOps Engineer | [TBD] | 5 min (24/7) |
