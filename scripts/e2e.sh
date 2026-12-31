#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export POSTGRES_USER=pfadikoch POSTGRES_DB=pfadikoch SUPABASE_ANON_KEY=sb_publishable_local_test
export VITE_SUPABASE_ANON_KEY=$SUPABASE_ANON_KEY
POSTGRES_PASSWORD=$(openssl rand -hex 24)
AUTH_TEST_SECRET=$(openssl rand -hex 32)
export POSTGRES_PASSWORD AUTH_TEST_SECRET
export TEST_DATABASE_URL="postgresql+asyncpg://pfadikoch:$POSTGRES_PASSWORD@127.0.0.1:5432/pfadikoch"
project="pfadi-test-$(openssl rand -hex 8)"
compose=(docker compose --env-file /dev/null -p "$project" -f docker-compose.yml -f compose.e2e.yml)
schema=$(mktemp)
cleanup() {
  cd "$root"
  rm -f "$schema"
  "${compose[@]}" down -v
}
root=$PWD
trap cleanup EXIT
"${compose[@]}" up --build -d --wait || { "${compose[@]}" logs --tail=25 auth backend frontend; exit 1; }
(cd backend && python -m pytest -q --tb=short)
cd frontend
pnpm exec openapi-typescript http://127.0.0.1:8000/openapi.json -o "$schema"
cmp src/types/api.ts "$schema" || { echo 'Run pnpm generate:types against the current API'; exit 1; }
pnpm test:e2e
cd ..
