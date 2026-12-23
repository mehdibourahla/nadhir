#!/usr/bin/env bash
# Runs on the host: web/deploy.sh <git-ref>
set -euo pipefail
cd "$(dirname "$0")/.."
git fetch --quiet origin
git checkout --quiet --detach "${1:?usage: web/deploy.sh <git-ref>}"

export NADHIR_CODE_REVISION NADHIR_WEB_ENV
NADHIR_CODE_REVISION=$(git rev-parse HEAD)
NADHIR_WEB_ENV="$PWD/web.env"
web=(docker compose --env-file web.env -f web/docker-compose.yml)
worker=(docker compose --env-file worker.env -f worker/docker-compose.eu.yml -p nadhir-eu-worker)

"${web[@]}" build
"${worker[@]}" build
"${web[@]}" up -d --no-build --wait --wait-timeout 90
"${worker[@]}" up -d --no-build --wait --wait-timeout 90
echo "deployed $NADHIR_CODE_REVISION"
