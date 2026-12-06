#!/usr/bin/env bash
# Build an arm64 image here, ship it to the Pi over SSH, restart and wait for health.
# Usage: npm run deploy [-- host]     (DEPLOY_HOST, DEPLOY_DIR override the defaults)
set -euo pipefail
cd "$(dirname "$0")/.."

host=${1:-${DEPLOY_HOST:-pi5}}
dir=${DEPLOY_DIR:-docker/glide-keys}
image=glide-keys

if [ -n "$(git status --porcelain)" ]; then
  echo "warning: working tree is dirty; deploying uncommitted changes" >&2
fi

echo "==> build $image (linux/arm64)"
docker build --pull --platform linux/arm64 --provenance=false -t "$image" .

echo "==> prepare $host:$dir"
ssh "$host" "mkdir -p '$dir'"

echo "==> ship config (never .env)"
rsync -az docker-compose.yml "$host:$dir/"

echo "==> ship image"
docker save "$image" | gzip | ssh "$host" docker load

echo "==> restart"
ssh "$host" "cd '$dir' && docker compose up -d --no-build --remove-orphans --wait --wait-timeout 60 \
  && docker image prune -f >/dev/null && docker compose ps"
