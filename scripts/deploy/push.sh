#!/usr/bin/env bash
# Sends a release tarball to the server, runs smoke.sh against the site and
# rolls back when it fails. CI runs it with the deploy key (forced command:
# remote.sh only); by hand it runs with your own key.
#
# Usage: scripts/deploy/push.sh <release.tgz> <commit>   (run inside the repo)
# Env: SSH_HOST, SSH_PORT, SSH_USER, DEPLOY_BASE_URL (https://<host>);
#      optional SSH_KEY_FILE, SSH_KNOWN_HOSTS_FILE, and DEPLOY_SMOKE (the
#      check to run instead of smoke.sh, for tests).
set -euo pipefail

tarball=${1:?usage: push.sh <release.tgz> <commit>}
commit=${2:?usage: push.sh <release.tgz> <commit>}
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
smoke=${DEPLOY_SMOKE:-$here/smoke.sh}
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

# A re-run of an older workflow must not put an older commit over a newer one.
status=$(remote status)
deployed=$(sed -n 's/^release: [0-9T.]*Z-\([0-9a-f]*\)$/\1/p' <<< "$status")
if [ -n "$deployed" ] && [ "$deployed" != "$commit" ] &&
  git merge-base --is-ancestor "$commit" "$deployed" 2> /dev/null; then
  echo "push: $deployed is deployed and already contains $commit; nothing to do"
  exit 0
fi
if ! grep -q '^cron: present$' <<< "$status"; then
  echo "push: warning: the ensure-api.sh cron line is missing on the server" >&2
fi

remote deploy "$commit" < "$tarball"
if ! $smoke "$DEPLOY_BASE_URL"; then
  echo "push: the smoke test failed, rolling back" >&2
  remote rollback || echo "push: the rollback failed too" >&2
  exit 1
fi
