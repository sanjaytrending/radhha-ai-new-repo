#!/bin/bash
# Radha AI — Enterprise Secret Rotation Script
# Rotates critical secrets with zero-downtime deployment support.
# Usage: ./rotate-secrets.sh <secret-name>
# Secrets: encryption-key, jwt-secret, nextauth-secret, relay-secret, internal-api-secret

set -euo pipefail

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1"; }
log_error() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] ERROR: $1" >&2; }

generate_key() {
    openssl rand -hex 32
}

rotate_encryption_key() {
    log "Rotating ENCRYPTION_KEY..."
    local NEW_KEY=$(generate_key)
    log "New ENCRYPTION_KEY generated."
    log "ACTION REQUIRED:"
    log "  1. Add to production as ENCRYPTION_KEY_V2: ${NEW_KEY}"
    log "  2. Deploy with both keys active"
    log "  3. Run re-encryption job to migrate data to V2"
    log "  4. Remove old ENCRYPTION_KEY after all data is migrated"
    echo "${NEW_KEY}" > /dev/null  # In production, output to secure storage
}

rotate_jwt_secret() {
    log "Rotating JWT_SECRET..."
    local NEW_SECRET=$(generate_key)
    log "New JWT_SECRET: ${NEW_SECRET}"
    log "ACTION REQUIRED:"
    log "  1. Update JWT_SECRET in all environment files"
    log "  2. Rolling restart of all services"
    log "  3. Existing sessions will require re-login"
}

rotate_nextauth_secret() {
    log "Rotating NEXTAUTH_SECRET..."
    local NEW_SECRET=$(generate_key)
    log "New NEXTAUTH_SECRET: ${NEW_SECRET}"
    log "ACTION REQUIRED:"
    log "  1. Update NEXTAUTH_SECRET in web-app environment"
    log "  2. Restart web-app service"
    log "  3. All sessions will be invalidated"
}

rotate_relay_secret() {
    log "Rotating RELAY_SECRET..."
    local NEW_SECRET=$(generate_key)
    log "New RELAY_SECRET: ${NEW_SECRET}"
    log "ACTION REQUIRED:"
    log "  1. Update RELAY_SECRET in websocket-server and web-app environments"
    log "  2. Rolling restart of websocket-server replicas then web-app"
}

rotate_internal_api_secret() {
    log "Rotating INTERNAL_API_SECRET..."
    local NEW_SECRET=$(generate_key)
    log "New INTERNAL_API_SECRET: ${NEW_SECRET}"
    log "Update INTERNAL_API_SECRET in web-app environment and restart."
}

case "${1:-}" in
    encryption-key)
        rotate_encryption_key
        ;;
    jwt-secret)
        rotate_jwt_secret
        ;;
    nextauth-secret)
        rotate_nextauth_secret
        ;;
    relay-secret)
        rotate_relay_secret
        ;;
    internal-api-secret)
        rotate_internal_api_secret
        ;;
    all)
        rotate_encryption_key
        rotate_jwt_secret
        rotate_nextauth_secret
        rotate_relay_secret
        rotate_internal_api_secret
        ;;
    *)
        echo "Usage: $0 {encryption-key|jwt-secret|nextauth-secret|relay-secret|internal-api-secret|all}"
        exit 1
        ;;
esac
