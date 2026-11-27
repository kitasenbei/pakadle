#!/usr/bin/env bash
# Nightly backup of the Pakadle Management database. SQLite makes the copy itself (VACUUM INTO)
# through the running container, so it is consistent even while people use the site. The copy is
# checked, compressed and kept for 14 days.
set -euo pipefail

APP="pakadle-management"
DATA="/srv/$APP/data"
BACKUPS="/srv/$APP/backups"
KEEP_DAYS=14
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
SNAPSHOT=".nightly-$STAMP.db"

trap 'rm -f "$DATA/$SNAPSHOT"' EXIT
podman exec "$APP" node -e "
  const { DatabaseSync } = require('node:sqlite')
  new DatabaseSync('/data/$APP.db').exec(\"VACUUM INTO '/data/$SNAPSHOT'\")
  const check = new DatabaseSync('/data/$SNAPSHOT').prepare('PRAGMA integrity_check').get()
  if (Object.values(check)[0] !== 'ok') { console.error('integrity check failed', check); process.exit(1) }
"
mkdir -p "$BACKUPS"
gzip -c "$DATA/$SNAPSHOT" > "$BACKUPS/nightly-$STAMP.db.gz"
find "$BACKUPS" -name 'nightly-*.db.gz' -mtime +"$KEEP_DAYS" -delete
echo "backed up to $BACKUPS/nightly-$STAMP.db.gz ($(du -h "$BACKUPS/nightly-$STAMP.db.gz" | cut -f1))"
