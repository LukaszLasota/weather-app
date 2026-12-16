#!/usr/bin/env bash
# Builds the release tarball that push.sh sends to the server:
#   api/  the API with production dependencies only (`pnpm deploy --prod`)
#   web/  the static front (`nuxt generate`) with the .htaccess template
# Usage: scripts/deploy/pack.sh <out.tgz>
set -euo pipefail

out=$(realpath -m -- "${1:?usage: pack.sh <out.tgz>}")
cd -- "$(git rev-parse --show-toplevel)"
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT

pnpm build
pnpm --filter @weatherhub/api deploy --prod "$stage/api"
cp -R apps/web/.output/public "$stage/web"
cp scripts/deploy/htaccess "$stage/web/.htaccess"
# Fail here, not on the server.
for f in api/dist/main.js api/package.json web/index.html web/200.html; do
  [ -f "$stage/$f" ] || {
    echo "pack: the release has no $f" >&2
    exit 1
  }
done
tar -czf "$out" -C "$stage" api web
echo "pack: $(du -h "$out" | cut -f1) in $out"
