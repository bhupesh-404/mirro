#!/usr/bin/env sh
# Nightly database backup for the Docker Compose deployment. Keeps the last 7 days.
# Run from the repo root, or schedule it (crontab -e):
#   15 3 * * * cd /home/ubuntu/mirro && sh infra/backup.sh >> backups/backup.log 2>&1
set -eu

cd "$(dirname "$0")/.."
mkdir -p backups
file="backups/mirro-$(date +%Y%m%d-%H%M%S).sql.gz"

# pg_dump runs inside the postgres container, so no client is needed on the VM.
docker compose -f infra/docker-compose.yml --env-file .env exec -T postgres \
  sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner' | gzip > "$file"

find backups -name 'mirro-*.sql.gz' -mtime +7 -delete
echo "$(date -Iseconds) wrote $file"
