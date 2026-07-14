#!/bin/bash
# Radha AI — Automated Restore Testing Script
# Verifies that the latest backup can be restored successfully.
# Run daily via cron or as part of DR readiness checks.

set -euo pipefail

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1"; }
log_error() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] ERROR: $1" >&2; }

BACKUP_DIR="${BACKUP_DIR:-/backups}"
RESTORE_TEST_DB="${RESTORE_TEST_DB:-radha_ai_restore_test}"
DB_HOST="${DB_HOST:-postgres}"
DB_PORT="${DB_PORT:-5432}"
DB_USER="${POSTGRES_USER:-radha_app}"

# Find the latest backup
LATEST_BACKUP=$(ls -1t "${BACKUP_DIR}"/radha_ai_*.dump 2>/dev/null | head -1)

if [ -z "${LATEST_BACKUP}" ]; then
    log_error "No backups found in ${BACKUP_DIR}."
    exit 1
fi

log "Testing restore from backup: $(basename ${LATEST_BACKUP})"
BACKUP_SIZE=$(stat -c%s "${LATEST_BACKUP}" 2>/dev/null || stat -f%z "${LATEST_BACKUP}" 2>/dev/null || echo "0")
log "Backup size: ${BACKUP_SIZE} bytes"

# Step 1: Verify backup integrity
log "Step 1: Running integrity check..."
if ! pg_restore -l "${LATEST_BACKUP}" > /dev/null 2>&1; then
    log_error "Backup integrity check FAILED for ${LATEST_BACKUP}."
    exit 1
fi
log "Integrity check PASSED."

# Step 2: Create temporary restore database
log "Step 2: Creating restore test database '${RESTORE_TEST_DB}'..."
psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d postgres \
    -c "DROP DATABASE IF EXISTS ${RESTORE_TEST_DB};" \
    -c "CREATE DATABASE ${RESTORE_TEST_DB};"

# Step 3: Restore backup to test database
log "Step 3: Restoring backup to '${RESTORE_TEST_DB}'..."
RESTORE_START=$(date +%s%N)
if pg_restore -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" \
    -d "${RESTORE_TEST_DB}" \
    --verbose \
    "${LATEST_BACKUP}" 2>&1 | tail -5; then
    RESTORE_END=$(date +%s%N)
    RESTORE_DURATION_MS=$(( (RESTORE_END - RESTORE_START) / 1000000 ))
    log "Restore completed in ${RESTORE_DURATION_MS}ms."
else
    log_error "Restore FAILED."
    psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d postgres \
        -c "DROP DATABASE IF EXISTS ${RESTORE_TEST_DB};"
    exit 1
fi

# Step 4: Validate restored data
log "Step 4: Validating restored data..."
VALIDATION_ERRORS=0

check_table() {
    local table=$1
    local count=$(psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" \
        -d "${RESTORE_TEST_DB}" \
        -t -c "SELECT COUNT(*) FROM ${table};" 2>/dev/null | tr -d ' ')
    if [ -z "${count}" ]; then
        log_error "Table ${table}: FAILED to query."
        VALIDATION_ERRORS=$((VALIDATION_ERRORS + 1))
    else
        log "Table ${table}: ${count} rows restored."
    fi
}

check_table "hotels"
check_table "users"
check_table "guests"
check_table "conversations"
check_table "messages"

# Step 5: Check extensions
log "Step 5: Validating extensions..."
for ext in uuid-ossp vector; do
    if psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" \
        -d "${RESTORE_TEST_DB}" \
        -t -c "SELECT 1 FROM pg_extension WHERE extname = '${ext}';" 2>/dev/null | grep -q 1; then
        log "Extension ${ext}: PRESENT."
    else
        log_error "Extension ${ext}: MISSING."
        VALIDATION_ERRORS=$((VALIDATION_ERRORS + 1))
    fi
done

# Step 6: Calculate RTO metric
log "Step 6: Recording RTO metric..."
echo "${RESTORE_DURATION_MS}" > "${BACKUP_DIR}/last_restore_duration_ms.txt"
log "RTO metric recorded: ${RESTORE_DURATION_MS}ms"

# Step 7: Cleanup
log "Step 7: Cleaning up test database..."
psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d postgres \
    -c "DROP DATABASE IF EXISTS ${RESTORE_TEST_DB};"

if [ "${VALIDATION_ERRORS}" -gt 0 ]; then
    log_error "Restore test completed with ${VALIDATION_ERRORS} validation errors."
    exit 1
fi

log "Restore test PASSED. Backup is recoverable."
log "Estimated RTO: ${RESTORE_DURATION_MS}ms"
exit 0
