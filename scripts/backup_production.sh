#!/bin/bash
# ==============================================================================
# Production Database Automated Backup Script with 14-day Rotation
# Usage: ./scripts/backup_production.sh
# Can be scheduled via crontab: 0 2 * * * /path/to/backup_production.sh
# ==============================================================================

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/emp-database}"
CONTAINER_NAME="${CONTAINER_NAME:-emp-postgres-prod}"
DB_USER="${POSTGRES_USER:-emp}"
DB_NAME="${POSTGRES_DB:-education}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_FILE="${BACKUP_DIR}/emp_${DB_NAME}_${TIMESTAMP}.dump"

mkdir -p "${BACKUP_DIR}"

echo "[$(date)] Starting backup of ${DB_NAME} from container ${CONTAINER_NAME}..."
docker exec "${CONTAINER_NAME}" pg_dump -U "${DB_USER}" -d "${DB_NAME}" -F c > "${BACKUP_FILE}"

echo "[$(date)] Backup completed: ${BACKUP_FILE} ($(du -h "${BACKUP_FILE}" | cut -f1))"

# Retention policy: remove backups older than 14 days
echo "[$(date)] Pruning backups older than 14 days..."
find "${BACKUP_DIR}" -type f -name "emp_${DB_NAME}_*.dump" -mtime +14 -exec rm -f {} \;

echo "[$(date)] Backup routine finished successfully."
