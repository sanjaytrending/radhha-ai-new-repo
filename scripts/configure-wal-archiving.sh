#!/bin/bash
# Radha AI — WAL Archiving Configuration for Point-in-Time Recovery
# Usage: Run on the PostgreSQL host to enable continuous archiving.
# Requires: postgresql 16 with pgvector extension

set -euo pipefail

PG_DATA="${PG_DATA:-/var/lib/postgresql/data}"
ARCHIVE_DIR="${ARCHIVE_DIR:-/backups/wal}"
PG_CONF="${PG_DATA}/postgresql.conf"

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1"; }

# Ensure archive directory exists
mkdir -p "${ARCHIVE_DIR}"
chown postgres:postgres "${ARCHIVE_DIR}"

# Enable WAL archiving in postgresql.conf
log "Configuring WAL archiving in ${PG_CONF}..."

cat >> "${PG_CONF}" << 'WALCONF'

# Radha AI — WAL Archiving for Point-in-Time Recovery
wal_level = replica
archive_mode = on
archive_command = 'test ! -f /backups/wal/%f && cp %p /backups/wal/%f'
archive_timeout = 60
max_wal_senders = 3
wal_keep_size = 1024
WALCONF

log "WAL archiving configured. Archive destination: ${ARCHIVE_DIR}"
log "Restart PostgreSQL to apply: pg_ctl restart"

# Create recovery instructions
cat > /backups/wal/README.md << 'README'
# Radha AI — WAL Archive

## Point-in-Time Recovery

To restore to a specific point in time:

1. Stop the PostgreSQL container
2. Restore the latest full backup: pg_restore -d radha_ai latest_backup.dump
3. Create recovery.conf (or set in postgresql.conf for PG16):
   restore_command = 'cp /backups/wal/%f %p'
   recovery_target_time = '2024-01-01 12:00:00'
4. Start PostgreSQL — it will replay WAL to the target time
5. Run: SELECT pg_wal_replay_resume();

## Retention

WAL files older than 7 days should be pruned:
   find /backups/wal -name '0000000*' -type f -mtime +7 -delete

Always verify archive integrity after pruning.
README

log "WAL archiving setup complete."
