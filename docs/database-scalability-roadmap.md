# Radha AI — Database Scalability Roadmap

## Current Architecture

- **Single PostgreSQL instance** with pgvector extension
- **PgBouncer** for transaction pooling (`pool_mode = transaction`, `default_pool_size = 80`, `max_client_conn = 2000`)
- **Connection pool** in app (default `max=20`, configurable via `DB_POOL_MAX`)
- **Writer/Reader pool separation** in `db/client.ts` with transparent query routing
- **RLS** on all tenant tables via `app.current_hotel_id`
- **HNSW vector index** on embeddings

## Bottlenecks

| Constraint | Limit | Risk |
|-----------|:-----:|:----:|
| PostgreSQL `max_connections` | 100 | Connection exhaustion at scale |
| PgBouncer `default_pool_size` | 80 | Under heavy concurrent load |
| Single writer instance | 1 SPOF | No failover capability |
| No read replicas | 0 | Analytics queries compete with production |
| No table partitioning | None | Query performance degrades with data growth |

## Phase 1: Immediate (0-2 weeks)

### 1.1. Connection Pool Tuning
- Set `DB_POOL_MAX=30` for writer, `DB_POOL_MAX=50` for reader
- Tune PgBouncer: `default_pool_size=100`, `max_client_conn=2000`
- Monitor via health endpoint (`/api/health` shows pool stats)

### 1.2. Add Missing Indexes
- `messages(conversation_id, timestamp)` for conversation history queries
- `analytics_events(hotel_id, event_type, created_at)` for analytics
- `audit_logs(hotel_id, timestamp)` for compliance queries

## Phase 2: Short-term (2-4 weeks)

### 2.1. Configure Read Replica
- Set up PostgreSQL streaming replication
- Add replica service to `docker-compose.prod.yml`
- Configure `DATABASE_READ_URL` environment variable
- App already supports reader pool via `db/client.ts` — routing is automatic

### 2.2. Table Partitioning
- Partition `messages` table by `created_at` (monthly)
- Partition `analytics_events` by `created_at` (monthly)
- Partition `audit_logs` by `created_at` (monthly)
- All partition operations preserve RLS policies on parent tables

## Phase 3: Medium-term (1-3 months)

### 3.1. Connection Routing Optimization
- Route analytics/reporting queries to replica pool
- Route real-time AI queries to writer pool
- Use `dbReader` and `dbWriter` explicitly in performance-critical paths

### 3.2. PgBouncer Pool Tuning per Tenant
- Consider per-tenant PgBouncer pools if connection contention arises
- Monitor waiting count via pool telemetry (`db/client.ts:66-76`)

## Phase 4: Long-term (3-6 months)

### 4.1. Horizontal Sharding (Multi-Region)
- Shard by region/geography for data residency
- Use Citus or similar PostgreSQL extension
- RLS policies need to be replicated across shards

### 4.2. Automated Failover
- Configure Patroni or pg_auto_failover
- Automate primary/replica promotion
- Update connection strings via service discovery

## RLS Preservation

All scalability improvements must preserve Row-Level Security:

- Read replicas must have identical RLS policies (replicated via WAL)
- Table partitioning preserves RLS on parent tables; child tables inherit
- Sharding requires cross-shard RLS propagation

## Monitoring

Existing monitoring surfaces:
- Pool stats via `db/client.ts:getPoolStats()` — exposed at `/api/metrics`
- Slow query alerts (`SLOW_QUERY_THRESHOLD_MS`, default 100ms)
- Pool exhaustion warnings (25+ waiting connections)
- PgBouncer stats via health endpoint (`SHOW POOLS`, `SHOW STATS`)
