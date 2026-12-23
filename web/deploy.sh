#!/usr/bin/env bash
# Runs on the host: web/deploy.sh <git-ref>
set -euo pipefail
cd "$(dirname "$0")/.."
git fetch --quiet origin
git checkout --quiet --detach "${1:?usage: web/deploy.sh <git-ref>}"

revision=$(git rev-parse HEAD)
compose=(sudo env "NADHIR_CODE_REVISION=$revision" "NADHIR_WEB_ENV=$PWD/web.env" docker compose)
web=("${compose[@]}" --env-file web.env -f web/docker-compose.yml)
worker=("${compose[@]}" --env-file worker.env -f worker/docker-compose.eu.yml -p nadhir-eu-worker)

"${web[@]}" build
"${worker[@]}" build
"${web[@]}" up -d --no-build --wait --wait-timeout 90
"${worker[@]}" up -d --no-build --wait --wait-timeout 90
echo "deployed $revision"
