#!/usr/bin/env bash
# Installs or updates the server scripts (remote.sh, ensure-api.sh) with your
# own SSH key. The CI deploy key can run remote.sh only, so it cannot do this.
# One-time setup (shared/.env, shared/deploy.conf, cron, the deploy key) is in
# README "Deployment".
#
# Usage: scripts/deploy/install-server.sh   Env: SSH_HOST, SSH_PORT, SSH_USER
set -euo pipefail

here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
: "${SSH_HOST:?}" "${SSH_PORT:?}" "${SSH_USER:?}"

remote() {
  ssh -p "$SSH_PORT" -o BatchMode=yes "$SSH_USER@$SSH_HOST" "$@"
}

remote 'umask 077 && mkdir -p weatherhub/bin weatherhub/releases weatherhub/shared weatherhub/run weatherhub/logs'
for f in remote.sh ensure-api.sh; do
  sum=$(sha256sum < "$here/server/$f" | cut -d ' ' -f 1)
  # Write next to the old file, check it arrived whole, then rename, so a
  # running deploy never reads half a script.
  remote "cat > weatherhub/bin/$f.new && echo '$sum  weatherhub/bin/$f.new' | sha256sum -c --quiet &&
    chmod 700 weatherhub/bin/$f.new && mv -f weatherhub/bin/$f.new weatherhub/bin/$f" \
    < "$here/server/$f"
done
remote 'cd weatherhub/bin && sha256sum remote.sh ensure-api.sh'
