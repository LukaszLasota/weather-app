#!/usr/bin/env bash
# WeatherHub deploy entry point on the server. The CI deploy key may run only
# this script (forced command in ~/.ssh/authorized_keys, the client's command
# arrives in SSH_ORIGINAL_COMMAND); with your own key you call it by path.
#
#   deploy <commit>   read a release tarball (api/, web/) from stdin, apply its
#                     database migrations, start its API, then publish its
#                     front; on failure keep the old one
#   rollback          go back to the release before the current one, once
#   confirm <id>      record that the current release <id> passed smoke.sh
#   restart           restart the API and republish the current front (after
#                     a change in shared/.env or shared/deploy.conf)
#   status            print the current release, whether it passed smoke.sh,
#                     the API state and whether the cron line is there
#   version           print the checksums of the installed server scripts
#
# scripts/deploy/install-server.sh installs this file with your own key; a
# deploy changes the app, never this script.
#
# Layout under $WEATHERHUB_HOME (default ~/weatherhub), see README "Deployment":
#   bin/ (this script, ensure-api.sh)   releases/<UTC time>-<commit>/{api,web}
#   relay/app.cjs (started by the web server, passes /api to run/api.sock)
#   current -> releases/<id>   previous (the release before current)
#   checked (the last release that passed smoke.sh)
#   shared/.env (PORT, DATABASE_URL)   shared/deploy.conf (WEB_DIR, NODE_BIN)
set -euo pipefail
umask 077

BASE=${WEATHERHUB_HOME:-$HOME/weatherhub}
mkdir -p "$BASE/run" "$BASE/releases"
BASE=$(cd -- "$BASE" && pwd -P)
BIN=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
MAX_UPLOAD_BYTES=${WEATHERHUB_MAX_UPLOAD_BYTES:-$((200 * 1024 * 1024))}
UPLOAD_TIMEOUT=${WEATHERHUB_UPLOAD_TIMEOUT:-300}
LOCK_WAIT=${WEATHERHUB_LOCK_WAIT:-120}
KEEP_RELEASES=3
ID_PATTERN='^[0-9]{8}T[0-9]{6}[.][0-9]{3}Z-[0-9a-f]{7,40}$'

die() {
  echo "remote: $*" >&2
  exit 1
}

# Reads KEY=value from a config file without sourcing it.
conf() {
  local value
  value=$(sed -n "s/^$2=//p" "$1" 2> /dev/null | tail -n 1)
  [ -n "$value" ] || die "$2 is not set in $1"
  printf '%s\n' "$value"
}

lock() {
  exec 8> "$BASE/run/deploy.lock"
  flock -w "$LOCK_WAIT" 8 || die "another deploy is running"
}

# Prints releases/<id> of the current release, or nothing.
current_release() {
  readlink "$BASE/current" 2> /dev/null || true
}

previous_release() {
  local prev
  prev=$(cat "$BASE/previous" 2> /dev/null || true)
  [[ ${prev#releases/} =~ $ID_PATTERN ]] && [ -d "$BASE/$prev" ] && printf '%s\n' "$prev"
  return 0
}

switch_to() {
  ln -sfn "$1" "$BASE/current.new"
  mv -Tf "$BASE/current.new" "$BASE/current"
}

# PORT from shared/.env; fails unless it is a number.
api_port() {
  local port
  port=$(conf "$BASE/shared/.env" PORT)
  # The same rule as ensure-api.sh, so a deploy fails before the upload.
  [[ $port =~ ^[0-9]+$ ]] && [ "$port" -ge 1024 ] && [ "$port" -le 65535 ] ||
    die "PORT in shared/.env must be a number from 1024 to 65535"
  printf '%s\n' "$port"
}

# NODE_BIN from shared/deploy.conf. It and our own path go into sed and into
# quoted Apache directives, so they may hold plain characters only.
node_bin() {
  local node
  # `|| return 1`: set -e does not apply inside $( ).
  node=$(conf "$BASE/shared/deploy.conf" NODE_BIN) || return 1
  [[ $BASE$node =~ ^[A-Za-z0-9._/-]+$ ]] ||
    die "unexpected characters in the path of weatherhub or in NODE_BIN"
  printf '%s\n' "$node"
}

# True when the API of release directory $1 is reached through the relay.
behind_relay() {
  [ -f "$1/web/api/.htaccess" ]
}

# Writes the template $2 to $3 with the sed script $1, in one step.
fill_in() {
  sed "$1" "$2" > "$3.new" && chmod 644 "$3.new" && mv -f "$3.new" "$3"
}

# Publishes a release's front. Refuses a WEB_DIR without our marker file, so a
# wrong path can never wipe another site. Checksums, not size and time: two
# builds can produce same-size files within one second. New files go in
# together at the end; /.well-known/ holds the certificate renewal challenges.
# The .htaccess files get today's paths and port, also for an older release.
# One from before the relay has no api/.htaccess: rsync then takes ours away,
# and its proxy rule sends /api to the port again.
sync_web() {
  local web_dir port node values
  local relay=()
  # `|| return 1`: set -e does not apply where sync_web is a condition.
  web_dir=$(conf "$BASE/shared/deploy.conf" WEB_DIR) || return 1
  port=$(api_port) || return 1
  node=$(node_bin) || return 1
  values="s|__API_PORT__|$port|g; s|__RELAY_DIR__|$BASE/relay|g; s|__NODE_BIN__|$node|g"
  if behind_relay "$BASE/$1"; then
    relay=(--exclude=/api/.htaccess --exclude=/api/.htaccess.new)
  fi
  if [ ! -f "$web_dir/.weatherhub-deploy" ]; then
    echo "remote: no .weatherhub-deploy marker in WEB_DIR, not touching it" >&2
    return 1
  fi
  rsync -a -c --delete-after --delay-updates --chmod=D755,F644 \
    --exclude=/.weatherhub-deploy --exclude=/cgi-bin/ --exclude=/.well-known/ \
    --exclude=/.htaccess --exclude=/.htaccess.new "${relay[@]}" \
    "$BASE/$1/web/" "$web_dir/" || return 1
  if behind_relay "$BASE/$1"; then
    fill_in "$values" "$BASE/$1/web/api/.htaccess" "$web_dir/api/.htaccess" || return 1
  fi
  fill_in "$values" "$BASE/$1/web/.htaccess" "$web_dir/.htaccess"
}

# True when release $1 (releases/<id>) is the one that last passed smoke.sh.
is_checked() {
  [ -n "$1" ] && [ "$(cat "$BASE/checked" 2> /dev/null)" = "${1#releases/}" ]
}

# True when release $1 (releases/<id>) passed smoke.sh at some time. Unlike
# `checked`, a restore, rollback or restart does not take this away. Releases
# confirmed before the .passed marker existed count through `checked`.
passed() {
  [ -n "$1" ] && { [ -e "$BASE/$1/.passed" ] || is_checked "$1"; }
}

# Points `previous` at $1, or removes it when $1 is empty.
set_previous() {
  if [ -n "$1" ]; then
    printf '%s\n' "$1" > "$BASE/previous.new"
    mv -f "$BASE/previous.new" "$BASE/previous"
  else
    rm -f "$BASE/previous"
  fi
}

# Brings back release $1 (none: a first deploy) after release $2 failed, and
# `previous` as it was before the deploy ($3).
restore() {
  rm -f "$BASE/checked"
  if [ -n "$1" ]; then
    switch_to "$1"
    "$BIN/ensure-api.sh" restart || echo "remote: the previous release did not start either" >&2
    sync_web "$1" || echo "remote: could not restore the previous front" >&2
  else
    rm -f "$BASE/current"
    "$BIN/ensure-api.sh" stop || true
  fi
  set_previous "$3"
  rm -rf -- "${BASE:?}/$2"
}

# Keeps the newest $KEEP_RELEASES releases plus the current and previous one.
prune() {
  local cur prev id n=0
  cur=$(current_release)
  prev=$(previous_release)
  while IFS= read -r id; do
    [[ $id =~ $ID_PATTERN ]] || continue
    if [ "releases/$id" = "$cur" ] || [ "releases/$id" = "$prev" ] || [ "$n" -lt "$KEEP_RELEASES" ]; then
      n=$((n + 1))
      continue
    fi
    rm -rf -- "${BASE:?}/releases/$id"
  done < <(ls -1 "$BASE/releases" | sort -r)
}

deploy() {
  local commit=$1 id dir upload web_dir prev old_previous f
  [[ $commit =~ ^[0-9a-f]{7,40}$ ]] || die "the release must be named by a commit hash"
  lock
  # Everything that does not depend on the upload is checked first.
  api_port > /dev/null
  node_bin > /dev/null
  web_dir=$(conf "$BASE/shared/deploy.conf" WEB_DIR)
  [ -f "$web_dir/.weatherhub-deploy" ] || die "no .weatherhub-deploy marker in WEB_DIR"
  rm -rf -- "$BASE"/releases/.incoming-*
  id="$(date -u +%Y%m%dT%H%M%S.%3NZ)-$commit"
  dir="$BASE/releases/.incoming-$id"
  upload="$dir.tgz"
  # Until the release is in place, any exit removes what was unpacked.
  trap "rm -rf -- $(printf '%q ' "$dir" "$upload")" EXIT
  mkdir "$dir"
  # A stalled client must not hold the deploy lock for ever.
  timeout "$UPLOAD_TIMEOUT" head -c "$((MAX_UPLOAD_BYTES + 1))" > "$upload" || die "could not read the upload"
  [ "$(stat -c %s "$upload")" -le "$MAX_UPLOAD_BYTES" ] || die "the upload is larger than $MAX_UPLOAD_BYTES bytes"
  tar -xzf "$upload" -C "$dir" --no-same-owner || die "the upload is not a valid tarball"
  # Only confirm() marks a release as passed.
  rm -f -- "$dir/.passed"
  rm -f -- "$upload"
  for f in api/dist/main.js api/dist/migrate.js api/package.json web/index.html web/200.html web/.htaccess; do
    [ -f "$dir/$f" ] || die "the release has no $f"
  done
  # sync_web fills in the way to the API when it publishes the front.
  if behind_relay "$dir"; then
    grep -q '__RELAY_DIR__' "$dir/web/api/.htaccess" ||
      die "web/api/.htaccess has no __RELAY_DIR__ placeholder"
    [ -f "$BASE/relay/app.cjs" ] || die "no relay/app.cjs; run install-server.sh first"
  else
    grep -q '__API_PORT__' "$dir/web/.htaccess" ||
      die "web/.htaccess has no __API_PORT__ placeholder"
  fi
  [ ! -e "$BASE/releases/$id" ] || die "release $id already exists"
  # Before the switch, while the old API still serves: migrations must only
  # add (README "Deployment"). On failure nothing has changed yet, and the
  # trap removes the unpacked release.
  if ! "$BIN/ensure-api.sh" migrate "$dir"; then
    prev=$(current_release)
    die "migrations failed${prev:+; kept ${prev#releases/}}"
  fi
  # The place table only names a position after the nearest town: without it
  # the site works and says "My location", so a failed import does not stop
  # the deploy (the next deploy tries again while the table is empty).
  "$BIN/ensure-api.sh" geonames "$dir" || echo "remote: place import failed; deploying without it"
  mv "$dir" "$BASE/releases/$id"
  trap - EXIT

  prev=$(current_release)
  old_previous=$(previous_release)
  # `previous` before the switch: a deploy cut off half-way can be rolled back.
  # A current release that never passed smoke.sh (a red deploy whose rollback
  # failed) is no rollback target while an older one is there.
  if [ -n "$old_previous" ] && ! passed "$prev"; then
    set_previous "$old_previous"
  else
    set_previous "$prev"
  fi
  switch_to "releases/$id"
  if ! "$BIN/ensure-api.sh" restart; then
    restore "$prev" "releases/$id" "$old_previous"
    die "the new API did not start; ${prev:+kept ${prev#releases/}}"
  fi
  if ! sync_web "releases/$id"; then
    restore "$prev" "releases/$id" "$old_previous"
    die "could not publish the new front; ${prev:+kept ${prev#releases/}}"
  fi
  prune
  echo "deployed $id"
}

rollback() {
  local cur prev
  lock
  prev=$(previous_release)
  [ -n "$prev" ] || die "no previous release to go back to"
  cur=$(current_release)
  # Until it finishes, the site may mix two releases: nothing is checked.
  rm -f "$BASE/checked"
  switch_to "$prev"
  if ! "$BIN/ensure-api.sh" restart; then
    # Back to the release that was running: a dead API helps nobody.
    if [ -n "$cur" ]; then
      switch_to "$cur"
      "$BIN/ensure-api.sh" restart || true
    fi
    die "the previous release did not start; kept ${cur#releases/}"
  fi
  sync_web "$prev" || die "could not publish the previous front"
  rm -f "$BASE/previous"
  if [[ ${cur#releases/} =~ $ID_PATTERN ]] && [ "$cur" != "$prev" ]; then
    rm -rf -- "${BASE:?}/$cur"
  fi
  echo "rolled back to ${prev#releases/}"
}

# Records that release $1, the current one, passed smoke.sh.
confirm() {
  [[ $1 =~ $ID_PATTERN ]] || die "usage: confirm <release id>"
  lock
  [ "$(current_release)" = "releases/$1" ] || die "$1 is not the current release"
  : > "$BASE/releases/$1/.passed"
  printf '%s\n' "$1" > "$BASE/checked.new"
  mv -f "$BASE/checked.new" "$BASE/checked"
}

# Restarts the API and republishes the current front with today's settings.
restart() {
  local cur
  lock
  cur=$(current_release)
  [ -n "$cur" ] || die "no current release"
  rm -f "$BASE/checked"
  "$BIN/ensure-api.sh" restart ||
    die "the API did not start (see logs/api.log); fix shared/.env and run restart again"
  sync_web "$cur" || die "could not publish the front"
  echo "restarted ${cur#releases/}"
}

status() {
  local cur
  cur=$(current_release)
  if [ -n "$cur" ]; then
    echo "release: ${cur#releases/}"
  else
    echo "release: none"
  fi
  # push.sh skips a deploy only for a release that passed smoke.sh.
  if is_checked "$cur"; then
    echo "checked: yes"
  else
    echo "checked: no"
  fi
  "$BIN/ensure-api.sh" status
  local cron
  cron=$(crontab -l 2> /dev/null || true)
  if grep -q '^[^#].*ensure-api\.sh check' <<< "$cron"; then
    echo "cron: present"
  else
    echo "cron: missing"
  fi
}

version() {
  (cd -- "$BIN" && sha256sum remote.sh ensure-api.sh)
  # Missing until install-server.sh runs: push.sh then sees a difference.
  (cd -- "$BASE" && sha256sum relay/app.cjs 2> /dev/null) || true
}

main() {
  local args
  if [ $# -eq 0 ]; then
    read -r -a args <<< "${SSH_ORIGINAL_COMMAND:-}"
    set -- "${args[@]}"
  fi
  # Read: no child needs it, and CloudLinux's crontab wrapper fails while it
  # is set (checked on the server).
  unset SSH_ORIGINAL_COMMAND
  # Called by path (your own key) or through the forced command: same words.
  if [ $# -gt 0 ] && [[ $1 == remote.sh || $1 == */remote.sh ]]; then
    shift
  fi
  case "${1:-}" in
    deploy)
      [ $# -eq 2 ] || die "usage: deploy <commit>"
      deploy "$2"
      ;;
    confirm)
      [ $# -eq 2 ] || die "usage: confirm <release id>"
      confirm "$2"
      ;;
    rollback | restart | status | version)
      [ $# -eq 1 ] || die "usage: $1"
      "$1"
      ;;
    *) die "unknown command; use deploy <commit>, rollback, confirm <id>, restart, status or version" ;;
  esac
}

main "$@"
