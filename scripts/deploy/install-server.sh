#!/usr/bin/env bash
# Installs or updates the server scripts (remote.sh, ensure-api.sh) and the
# relay between the web server and the API (relay/app.cjs) with your own SSH
# key. The CI deploy key can run remote.sh only, so it cannot do this.
# One-time setup (shared/.env, shared/deploy.conf, cron, the deploy key) is in
# docs/deployment.md.
#
# Usage: scripts/deploy/install-server.sh   Env: SSH_HOST, SSH_PORT, SSH_USER
set -euo pipefail

here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
: "${SSH_HOST:?}" "${SSH_PORT:?}" "${SSH_USER:?}"

remote() {
  ssh -p "$SSH_PORT" -o BatchMode=yes "$SSH_USER@$SSH_HOST" "$@"
}

# Sends file $1 of server/ to $2 with mode $3. Writes next to the old file,
# checks it arrived whole, then renames, so a running deploy never reads half
# a script.
install_file() {
  local sum
  sum=$(sha256sum < "$here/server/$1" | cut -d ' ' -f 1)
  remote "cat > $2.new && echo '$sum  $2.new' | sha256sum -c --quiet &&
    chmod $3 $2.new && mv -f $2.new $2" < "$here/server/$1"
}

remote 'umask 077 && mkdir -p weatherhub/bin weatherhub/releases weatherhub/shared weatherhub/run weatherhub/logs weatherhub/relay'
install_file relay/app.cjs weatherhub/relay/app.cjs 600
# LiteSpeed keeps the relay running with the old file; stopped, it starts again
# with the next request. LiteSpeed names the process after its directory.
remote 'cd weatherhub/relay && { pkill -u "$(id -u)" -f "^lsnode:$(pwd -P)/" || true; }'
for f in remote.sh ensure-api.sh; do
  install_file "$f" "weatherhub/bin/$f" 700
done
remote 'weatherhub/bin/remote.sh version'
