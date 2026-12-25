#!/usr/bin/env bash
# Sends a release tarball to the server, runs smoke.sh against the site and
# rolls back when it fails. CI runs it with the deploy key (forced command:
# remote.sh only); by hand it runs with your own key.
#
# Usage: scripts/deploy/push.sh <release.tgz> <commit>   (run inside the repo)
# Env: SSH_HOST, SSH_PORT, SSH_USER, DEPLOY_BASE_URL (https://<host>);
#      optional SSH_KEY_FILE, SSH_KNOWN_HOSTS_FILE;
#      DEPLOY_FORCE=1 deploys even when nothing deployable changed;
#      DEPLOY_EXPECT_FORCED_COMMAND=1 (CI) refuses a key that can run any
#      command; DEPLOY_SMOKE runs instead of smoke.sh (tests).
set -euo pipefail

tarball=${1:?usage: push.sh <release.tgz> <commit>}
commit=${2:?usage: push.sh <release.tgz> <commit>}
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
smoke=${DEPLOY_SMOKE:-$here/smoke.sh}
: "${SSH_HOST:?}" "${SSH_PORT:?}" "${SSH_USER:?}" "${DEPLOY_BASE_URL:?}"
[ -f "$tarball" ] || {
  echo "push: $tarball is not a file" >&2
  exit 1
}
commit=$(git rev-parse --verify --quiet "$commit^{commit}") || {
  echo "push: $2 is not a commit in this repository" >&2
  exit 1
}
# What a release is built from; a change anywhere else (docs, editor
# settings) does not need a deploy.
DEPLOY_PATHS=(apps packages scripts/deploy .github/workflows/ci.yml .github/actions
  package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json .node-version)

# Keepalives: the first deploy's place import keeps the session silent for minutes.
# Attempts: the host sometimes does not answer GitHub's runners at first.
ssh_opts=(-p "$SSH_PORT" -o BatchMode=yes -o ConnectTimeout=20 -o ConnectionAttempts=3 -o ServerAliveInterval=30 -o ServerAliveCountMax=4)
if [ -n "${SSH_KEY_FILE:-}" ]; then
  ssh_opts+=(-i "$SSH_KEY_FILE" -o IdentitiesOnly=yes)
fi
if [ -n "${SSH_KNOWN_HOSTS_FILE:-}" ]; then
  ssh_opts+=(-o "UserKnownHostsFile=$SSH_KNOWN_HOSTS_FILE" -o StrictHostKeyChecking=yes)
fi

remote() {
  ssh "${ssh_opts[@]}" "$SSH_USER@$SSH_HOST" "weatherhub/bin/remote.sh $*"
}

warn() {
  if [ "${GITHUB_ACTIONS:-}" = true ]; then
    echo "::warning::$*"
  else
    echo "push: warning: $*" >&2
  fi
}

# The deploy key must be limited to remote.sh: with the forced command in
# place, `true` reaches remote.sh as an unknown command and fails.
if [ "${DEPLOY_EXPECT_FORCED_COMMAND:-}" = 1 ] &&
  ssh "${ssh_opts[@]}" "$SSH_USER@$SSH_HOST" true > /dev/null 2>&1; then
  echo "push: the deploy key can run any command; restore its forced command in authorized_keys" >&2
  exit 1
fi

status=$(remote status)
if ! grep -q '^cron: present$' <<< "$status"; then
  warn "the ensure-api.sh cron line is missing on the server"
fi
deployed=$(sed -n 's/^release: [0-9T.]*Z-\([0-9a-f]*\)$/\1/p' <<< "$status")
# 2> /dev/null: in a partial clone git may try to fetch an unknown commit.
if [ -n "$deployed" ] && deployed=$(git rev-parse --verify --quiet "$deployed^{commit}" 2> /dev/null); then
  # A re-run of an older workflow must not put an older commit over a newer one.
  if [ "$deployed" != "$commit" ] && git merge-base --is-ancestor "$commit" "$deployed"; then
    echo "push: $deployed is deployed and already contains $commit; nothing to do"
    exit 0
  fi
  # Only a release that passed smoke.sh: after a red deploy, try again.
  if [ "${DEPLOY_FORCE:-}" != 1 ] && grep -q '^checked: yes$' <<< "$status" &&
    git diff --quiet "$deployed" "$commit" -- "${DEPLOY_PATHS[@]}"; then
    echo "push: nothing deployable changed since $deployed; nothing to do"
    exit 0
  fi
fi

# CI cannot update the server scripts, so a change to them must be installed
# (install-server.sh) before it is deployed.
expected=$(cd -- "$here/server" && sha256sum remote.sh ensure-api.sh relay/app.cjs)
actual=$(remote version)
if [ "$expected" != "$actual" ]; then
  echo "push: the server scripts differ from scripts/deploy/server; run install-server.sh first" >&2
  exit 1
fi

result=$(remote deploy "$commit" < "$tarball")
echo "$result"
id=$(sed -n 's/^deployed //p' <<< "$result")
if ! "$smoke" "$DEPLOY_BASE_URL"; then
  echo "push: the smoke test failed, rolling back" >&2
  remote rollback || echo "push: the rollback failed too" >&2
  exit 1
fi
remote confirm "$id" || {
  echo "push: deployed and passed the smoke test, but could not record it; the next run deploys again" >&2
  exit 1
}
