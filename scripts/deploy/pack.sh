#!/usr/bin/env bash
# Builds the release tarball that push.sh sends to the server:
#   api/  the API with production dependencies only (`pnpm deploy --prod`)
#   web/  the static front (`nuxt generate`) with the .htaccess templates of
#         the site and of api/ (the way to the API), _nuxt/.htaccess (long
#         cache for hashed assets), and the public Storybook in web/storybook/
#         with its own .htaccess (framing)
# It builds in the working tree (apps/*/dist, apps/web/.output), like `pnpm build`.
# Usage: scripts/deploy/pack.sh <out.tgz>
set -euo pipefail

out=$(realpath -m -- "${1:?usage: pack.sh <out.tgz>}")
cd -- "$(git rev-parse --show-toplevel)"
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT

pnpm build
scripts/deploy/build-storybook.sh
pnpm --filter @weatherhub/api deploy --prod "$stage/api"
cp -R apps/web/.output/public "$stage/web"
cp scripts/deploy/htaccess "$stage/web/.htaccess"
node scripts/deploy/inline-scripts.mjs "$stage/web"
mkdir "$stage/web/api"
cp scripts/deploy/htaccess-api "$stage/web/api/.htaccess"
cp scripts/deploy/htaccess-assets "$stage/web/_nuxt/.htaccess"
cp -R apps/web/storybook-static "$stage/web/storybook"
cp scripts/deploy/htaccess-storybook "$stage/web/storybook/.htaccess"
# The build also copies apps/web/public (robots.txt and the files of the
# installed app mean nothing below the root) and Storybook's telemetry
# metadata: neither belongs on the site.
rm -rf "$stage/web/storybook/robots.txt" "$stage/web/storybook/project.json" \
  "$stage/web/storybook/sw-off.js" "$stage/web/storybook/icons" "$stage"/web/storybook/manifest.*.webmanifest
# Fail here, not on the server.
for f in api/dist/main.js api/dist/migrate.js api/dist/geonames-import.js api/dist/climate-fill.js \
  api/drizzle/meta/_journal.json api/data/common-passwords.txt api/package.json \
  api/node_modules/@weatherhub/shared/data/counties.topo.json \
  web/index.html web/200.html web/.htaccess web/api/.htaccess web/_nuxt/.htaccess \
  web/sw.js web/sw-off.js web/manifest.pl.webmanifest web/manifest.en.webmanifest web/icons/icon-192.png \
  web/storybook/index.html web/storybook/iframe.html web/storybook/index.json web/storybook/.htaccess; do
  [ -f "$stage/$f" ] || {
    echo "pack: the release has no $f" >&2
    exit 1
  }
done
grep -q 'sb-manager' "$stage/web/storybook/index.html" || {
  echo "pack: web/storybook/index.html is not the Storybook page" >&2
  exit 1
}
tar -czf "$out" -C "$stage" api web
echo "pack: $(du -h "$out" | cut -f1) in $out"
