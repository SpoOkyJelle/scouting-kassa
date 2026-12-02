#!/bin/sh
# ─── Tappy — Postgres backup ────────────────────────────────────────────────────
# Dumps the whole kassa database from the compose "db" service to a timestamped
# gzip file and prunes dumps older than the retention window. Designed to run on
# the VPS host from the project directory (where docker-compose.yml lives), e.g.
# from cron.
#
# Restore a dump with:
#   gunzip -c /var/backups/tappy/kassa-YYYYMMDD-HHMMSS.sql.gz \
#     | docker compose exec -T db psql -U kassa -d kassa
#
# Env overrides:
#   BACKUP_DIR      where to write dumps     (default /var/backups/tappy)
#   RETENTION_DAYS  how long to keep them    (default 14)
#   PROJECT_DIR     project dir to cd into   (default: the script's parent dir)
set -eu

PROJECT_DIR="${PROJECT_DIR:-$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/tappy}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

cd "$PROJECT_DIR"
mkdir -p "$BACKUP_DIR"

ts=$(date +%Y%m%d-%H%M%S)
file="$BACKUP_DIR/kassa-$ts.sql.gz"
tmp="$file.part"

# -T: no TTY. pg_dump runs inside the db container as the kassa role (local
# socket → trust), so no password is needed here.
if docker compose exec -T db pg_dump -U kassa -d kassa | gzip > "$tmp"; then
  mv "$tmp" "$file"
  echo "[backup] wrote $file ($(du -h "$file" | cut -f1))"
else
  rm -f "$tmp"
  echo "[backup] FAILED" >&2
  exit 1
fi

# Prune old dumps.
find "$BACKUP_DIR" -name 'kassa-*.sql.gz' -mtime +"$RETENTION_DAYS" -delete
echo "[backup] pruned dumps older than ${RETENTION_DAYS} days"
