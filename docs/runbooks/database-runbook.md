# Database Operations Runbook

## Connection Pool Management

```bash
# Check pool stats
curl -s http://localhost:3000/api/metrics | grep radha_db_connection_pool

# Expected values:
# radha_db_connection_pool{state="idle"} — should be > 0
# radha_db_connection_pool{state="active"} — should be < 80% of total
# radha_db_connection_pool{state="total"} — equals pool max

# If waiting count > 10, increase pool size:
# Set DB_POOL_MAX=50 in environment
```

## Slow Query Detection

```bash
# Check application logs for slow queries
docker compose logs web-app | grep "SLOW QUERY"

# Check PostgreSQL slow query log
docker compose logs postgres | grep "duration"
```

## RLS Verification

```sql
-- Verify tenant isolation works
SELECT current_setting('app.current_hotel_id');
SELECT current_setting('app.current_user_id');
SELECT current_setting('app.current_user_role');

-- Test cross-tenant isolation
-- As hotel A user, should see 0 rows from hotel B
```

## Migration Rollback

```bash
# Roll back the most recent migration
# (migrations should be additive — rollback is for dev/staging only)
psql -d radha_ai -f web-app/src/lib/db/migrations/ROLLBACK_latest.sql
```

## Backup

```bash
# Manual backup
pg_dump -h localhost -U radha_app -d radha_ai \
  --format=custom --verbose \
  -f /backups/radha_ai_$(date +%Y%m%d_%H%M%S).dump

# Verify backup
node scripts/backup-verify.mjs
```
