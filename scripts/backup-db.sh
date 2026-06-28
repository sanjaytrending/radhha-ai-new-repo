#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════════
# Radha AI — Automated Database Backup Script
# ═══════════════════════════════════════════════════════════════════════════════
# Runs inside the backup container via cron or manual execution.
# Backups are stored locally and optionally uploaded to S3-compatible storage.
# ═══════════════════════════════════════════════════════════════════════════════

set -euo pipefail

# ── Configuration ─────────────────────────────────────────────────────────────
BACKUP_DIR="/backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="${BACKUP_DIR}/radha_ai_${TIMESTAMP}.dump"
RETENTION_DAYS=${BACKUP_RETENTION_DAYS:-7}
MAX_BACKUPS=14

# Database connection (from environment)
DB_HOST="${DB_HOST:-postgres}"
DB_PORT="${DB_PORT:-5432}"
DB_USER="${POSTGRES_USER:-radha_app}"
DB_NAME="${POSTGRES_DB:-radha_ai}"

# S3 configuration (optional)
S3_ENDPOINT="${BACKUP_S3_ENDPOINT:-}"
S3_BUCKET="${BACKUP_S3_BUCKET:-}"
S3_ACCESS_KEY="${BACKUP_S3_ACCESS_KEY:-}"
S3_SECRET_KEY="${BACKUP_S3_SECRET_KEY:-}"

# ── Logging ───────────────────────────────────────────────────────────────────
log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1"
}

log_error() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] ERROR: $1" >&2
}

# ── Create backup directory ──────────────────────────────────────────────────
mkdir -p "${BACKUP_DIR}"

# ── Wait for PostgreSQL to be ready ──────────────────────────────────────────
log "Waiting for PostgreSQL to be ready..."
until pg_isready -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${DB_NAME}" > /dev/null 2>&1; do
    sleep 2
done
log "PostgreSQL is ready."

# ── Run pg_dump ──────────────────────────────────────────────────────────────
log "Starting backup of database '${DB_NAME}'..."

pg_dump \
    -h "${DB_HOST}" \
    -p "${DB_PORT}" \
    -U "${DB_USER}" \
    -d "${DB_NAME}" \
    -Fc \
    -Z 6 \
    -f "${BACKUP_FILE}" \
    --verbose

if [ $? -eq 0 ]; then
    BACKUP_SIZE=$(stat -c%s "${BACKUP_FILE}" 2>/dev/null || stat -f%z "${BACKUP_FILE}" 2>/dev/null || echo "0")
    BACKUP_SIZE_MB=$(echo "scale=2; ${BACKUP_SIZE} / 1048576" | bc 2>/dev/null || echo "unknown")
    log "Backup created successfully: ${BACKUP_FILE} (${BACKUP_SIZE_MB} MB)"
else
    log_error "pg_dump failed!"
    rm -f "${BACKUP_FILE}"
    exit 1
fi

# ── Verify backup integrity ─────────────────────────────────────────────────
log "Verifying backup integrity..."
if pg_restore -l "${BACKUP_FILE}" > /dev/null 2>&1; then
    log "Backup integrity check PASSED."
else
    log_error "Backup integrity check FAILED!"
    exit 1
fi

# ── Local retention cleanup ──────────────────────────────────────────────────
log "Cleaning up local backups older than ${RETENTION_DAYS} days..."
find "${BACKUP_DIR}" -name "radha_ai_*.dump" -type f -mtime +${RETENTION_DAYS} -delete -print | while read f; do
    log "Deleted old backup: $(basename $f)"
done

# Also enforce max backup count
LOCAL_COUNT=$(ls -1 "${BACKUP_DIR}"/radha_ai_*.dump 2>/dev/null | wc -l)
if [ "${LOCAL_COUNT}" -gt "${MAX_BACKUPS}" ]; then
    log "More than ${MAX_BACKUPS} backups found. Removing oldest..."
    ls -1t "${BACKUP_DIR}"/radha_ai_*.dump | tail -n +$((MAX_BACKUPS + 1)) | while read f; do
        log "Deleted excess backup: $(basename $f)"
        rm -f "$f"
    done
fi

# ── Upload to S3 (optional) ──────────────────────────────────────────────────
if [ -n "${S3_ENDPOINT}" ] && [ -n "${S3_BUCKET}" ] && [ -n "${S3_ACCESS_KEY}" ]; then
    log "Uploading backup to S3: ${S3_BUCKET}..."
    
    if command -v aws > /dev/null 2>&1; then
        AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-us-east-1}" \
        aws s3 cp "${BACKUP_FILE}" \
            "s3://${S3_BUCKET}/backups/$(basename ${BACKUP_FILE})" \
            --endpoint-url "${S3_ENDPOINT}" \
            --storage-class STANDARD_IA \
            --no-progress \
            && log "S3 upload completed." \
            || log_error "S3 upload failed!"
    elif command -v mc > /dev/null 2>&1; then
        # MinIO client fallback
        mc alias set backup "${S3_ENDPOINT}" "${S3_ACCESS_KEY}" "${S3_SECRET_KEY}" > /dev/null 2>&1
        mc cp "${BACKUP_FILE}" "backup/${S3_BUCKET}/backups/$(basename ${BACKUP_FILE})" \
            && log "S3 upload completed via MinIO client." \
            || log_error "S3 upload failed!"
    else
        log_error "Neither 'aws' CLI nor 'mc' (MinIO) client found. Skipping S3 upload."
    fi
else
    log "S3 upload not configured. Skipping."
fi

# ── Summary ──────────────────────────────────────────────────────────────────
TOTAL_BACKUPS=$(ls -1 "${BACKUP_DIR}"/radha_ai_*.dump 2>/dev/null | wc -l)
log "Backup complete. Total local backups: ${TOTAL_BACKUPS}"
