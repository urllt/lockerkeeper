#!/usr/bin/env bash
# Runs PocketBase for local development on http://127.0.0.1:8090
# Usage: ./scripts/dev-backend.sh [extra pocketbase serve flags]
set -euo pipefail
cd "$(dirname "$0")/.."
./scripts/get-pocketbase.sh

exec .pocketbase/pocketbase serve \
  --dir=backend/pb_data \
  --hooksDir=backend/pb_hooks \
  --migrationsDir=backend/pb_migrations \
  --publicDir=web/build \
  --http=127.0.0.1:8090 \
  "$@"
