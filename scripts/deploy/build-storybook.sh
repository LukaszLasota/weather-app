#!/usr/bin/env bash
# Builds the Storybook into apps/web/storybook-static. It can finish its build
# and never exit (seen in CI on 2026-12-23, until the job's time limit). It
# takes under a minute: after three, stop it with everything it started and try
# once more.
set -euo pipefail
cd -- "$(dirname -- "$0")/../.."

build() { timeout --signal=KILL 3m pnpm --filter @weatherhub/web storybook:build; }
build || {
  echo "build-storybook: failed or timed out (exit $?), trying once more" >&2
  build
}
