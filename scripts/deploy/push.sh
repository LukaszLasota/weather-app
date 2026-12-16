#!/usr/bin/env bash
# Sends a release tarball to the server, runs smoke.sh against the site and
# rolls back when it fails. CI runs it with the deploy key (forced command:
# remote.sh only); by hand it runs with your own key.
#
# Usage: scripts/deploy/push.sh <release.tgz> <commit>
# Env: SSH_HOST, SSH_PORT, SSH_USER, DEPLOY_BASE_URL (https://<host>);
#      optional SSH_KEY_FILE, SSH_KNOWN_HOSTS_FILE.
set -euo pipefail

tarball=${1:?usage: push.sh <release.tgz> <commit>}
commit=${2:?usage: push.sh <release.tgz> <commit>}
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
: "${SSH_HOST:?}" "${SSH_PORT:?}" "${SSH_USER:?}" "${DEPLOY_BASE_URL:?}"

ssh_opts=(-p "$SSH_PORT" -o BatchMode=yes -o ConnectTimeout=20)
if [ -n "${SSH_KEY_FILE:-}" ]; then
  ssh_opts+=(-i "$SSH_KEY_FILE" -o IdentitiesOnly=yes)
fi
if [ -n "${SSH_KNOWN_HOSTS_FILE:-}" ]; then
  ssh_opts+=(-o "UserKnownHostsFile=$SSH_KNOWN_HOSTS_FILE" -o StrictHostKeyChecking=yes)
fi

remote() {
  ssh "${ssh_opts[@]}" "$SSH_USER@$SSH_HOST" "weatherhub/bin/remote.sh $*"
}

# CI cannot update the server scripts, so a change to them must be installed
# (install-server.sh) before it is deployed.
expected=$(cd -- "$here/server" && sha256sum remote.sh ensure-api.sh)
actual=$(remote version)
if [ "$expected" != "$actual" ]; then
  echo "push: the server scripts differ from scripts/deploy/server; run install-server.sh first" >&2
  exit 1
fi

remote deploy "$commit" < "$tarball"
if ! "$here/smoke.sh" "$DEPLOY_BASE_URL"; then
  echo "push: the smoke test failed, rolling back" >&2
  remote rollback || echo "push: the rollback failed too" >&2
  exit 1
fi
