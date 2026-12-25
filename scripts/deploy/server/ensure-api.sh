#!/usr/bin/env bash
# Keeps the WeatherHub API running on the server. Cron runs `check` every
# 15 minutes (the host advises against every minute, open-questions.md A2);
# remote.sh runs `migrate`, `geonames` and `restart` on every deploy; cron
# runs `climate-fill` once a night.
#
#   check     start the API when it is not running; restart it after three
#             checks in a row without an answer, or when it uses too much memory
#   restart   stop the API and start the current release
#   stop      stop the API
#   status    print whether the API runs and what /api/health answers
#   migrate <dir>
#             apply the database migrations of the unpacked release <dir>
#   geonames <dir>
#             fill the place table (geo_places) with the importer of release
#             <dir> when the table is empty; nothing for a release without one
#   climate-fill
#             prepare the climate normals of a few more Polish cells with the
#             current release; its line goes to the API log and stdout
#
# The API is a plain `node` process listening on the unix socket run/api.sock,
# which no other account can open; the web server reaches it through the relay
# (relay/app.cjs). A release without web/api/.htaccess is older than the relay
# and listens on 127.0.0.1:$PORT behind a proxy rule. The loopback interface
# and its ports are shared by every account on the server, so an answer there
# proves nothing:
# - a process is ours only when its command line is the one start() runs;
# - a start counts only when the new process logs that it listens (main.ts),
#   which it can do only while it holds the address;
# - the API is never started while something else answers on the address.
#
# Layout under $WEATHERHUB_HOME (default ~/weatherhub), see README "Deployment":
#   current -> releases/<id>   shared/.env   shared/deploy.conf   run/   logs/
set -euo pipefail
umask 077

BASE=${WEATHERHUB_HOME:-$HOME/weatherhub}
mkdir -p "$BASE/run" "$BASE/logs"
BASE=$(cd -- "$BASE" && pwd -P)
PIDFILE=$BASE/run/api.pid
FAILFILE=$BASE/run/api.failures
LOG=$BASE/logs/api.log
SOCKET=$BASE/run/api.sock
MAX_LOG_BYTES=${WEATHERHUB_MAX_LOG_BYTES:-$((5 * 1024 * 1024))}
# G15: about 256 MB for the API. The heap flags below cap only the JS heap.
MAX_RSS_KB=${WEATHERHUB_MAX_RSS_KB:-$((256 * 1024))}
START_TIMEOUT=${WEATHERHUB_START_TIMEOUT:-30}
# dist/migrate.js gives up after 60 s itself; this is the backstop.
MIGRATE_TIMEOUT=${WEATHERHUB_MIGRATE_TIMEOUT:-120}
# The import downloads about 16 MB and loads ~270k rows (16 s locally). Within
# the deploy job's 10 minutes (ci.yml), with room for the rest of a deploy
# (about 40 s): a slow GeoNames is cut off, logged, and tried again next deploy.
GEONAMES_TIMEOUT=${WEATHERHUB_GEONAMES_TIMEOUT:-300}
# Five cells, each about three minutes, with a wait for the next hour when
# one hour cannot hold them all (README "Climate normals").
CLIMATE_FILL_TIMEOUT=${WEATHERHUB_CLIMATE_FILL_TIMEOUT:-10800}
LOCK_WAIT=${WEATHERHUB_LOCK_WAIT:-60}
# Heap limits measured for the shared 2 GB account (open-questions.md, A5).
NODE_FLAGS=(--max-old-space-size=128 --max-semi-space-size=2)
# How start() runs the API, and how our_pid() recognises it.
API_ARGS=("--env-file=$BASE/shared/.env" dist/main.js)
SIGNATURE=" ${API_ARGS[*]}"

# Best effort: on a full disk the watchdog must still do its job.
log() {
  printf '%s [ensure-api] %s\n' "$(date -u +%FT%TZ)" "$*" >> "$LOG" 2> /dev/null || true
}

die() {
  log "$*"
  echo "ensure-api: $*" >&2
  exit 1
}

# Reads KEY=value from a config file without sourcing it.
conf() {
  local value
  value=$(sed -n "s/^$2=//p" "$1" 2> /dev/null | tail -n 1)
  [ -n "$value" ] || die "$2 is not set in $1"
  printf '%s\n' "$value"
}

port() {
  local value
  value=$(conf "$BASE/shared/.env" PORT)
  [[ $value =~ ^[0-9]+$ ]] && [ "$value" -ge 1024 ] && [ "$value" -le 65535 ] ||
    die "PORT in shared/.env must be a number from 1024 to 65535"
  printf '%s\n' "$value"
}

lock() {
  exec 9> "$BASE/run/ensure-api.lock"
  flock -w "$1" 9
}

# True while process $1 exists and is not a zombie.
alive() {
  local state
  [[ $1 =~ ^[0-9]+$ ]] || return 1
  state=$(ps -o stat= -p "$1" 2> /dev/null) || return 1
  [[ $state != Z* ]]
}

# True while $1 runs our API: alive and started by start(). -ww: a narrow
# terminal (COLUMNS) must not cut the command line.
is_ours() {
  local args
  alive "$1" || return 1
  args=$(ps -ww -o args= -p "$1" 2> /dev/null) || return 1
  [[ $args == *"$SIGNATURE" ]]
}

# Best effort: without the file, our_pid() finds the API by its command line.
write_pid() {
  { printf '%s\n' "$1" > "$PIDFILE.new" && mv -f "$PIDFILE.new" "$PIDFILE"; } 2> /dev/null ||
    rm -f "$PIDFILE.new" 2> /dev/null || true
}

# Prints the PID of our API process, or fails when it is not running. Finds it
# by its command line when the PID file is missing or stale.
our_pid() {
  local pid args
  pid=$(cat "$PIDFILE" 2> /dev/null || true)
  if is_ours "$pid"; then
    printf '%s\n' "$pid"
    return 0
  fi
  while read -r pid args; do
    if [[ $args == *"$SIGNATURE" ]] && is_ours "$pid"; then
      write_pid "$pid"
      printf '%s\n' "$pid"
      return 0
    fi
  done < <(ps -ww -u "$(id -u)" -o pid=,args=)
  return 1
}

# True when the current release listens on the socket, not on the port.
on_socket() {
  [ -f "$BASE/current/web/api/.htaccess" ]
}

# Where the current release listens, as main.ts logs it.
address() {
  if on_socket; then echo "$SOCKET"; else echo "127.0.0.1:$PORT"; fi
}

# The HTTP status of /api/health, or 000 when nothing answers.
health() {
  local target=("http://127.0.0.1:$PORT/api/health")
  if on_socket; then target=(--unix-socket "$SOCKET" http://localhost/api/health); fi
  curl -s -o /dev/null --max-time 3 -w '%{http_code}' "${target[@]}" || true
}

# 503 means the API runs but its database is down: still alive.
answers() {
  local code
  code=$(health)
  [ "$code" = 200 ] || [ "$code" = 503 ]
}

rotate_log() {
  [ -f "$LOG" ] || return 0
  [ "$(stat -c %s "$LOG")" -gt "$MAX_LOG_BYTES" ] || return 0
  [ ! -f "$LOG.1" ] || mv -f "$LOG.1" "$LOG.2"
  # Copy and truncate: node keeps the file open in append mode. On a full
  # disk the copy fails; truncating anyway frees the space.
  cp "$LOG" "$LOG.1" 2> /dev/null || true
  : > "$LOG"
}

# Stops process $1: SIGTERM, then SIGKILL after 10 s.
kill_pid() {
  local i
  kill -TERM "$1" 2> /dev/null || return 0
  # main.ts exits at most 3 s after SIGTERM.
  for ((i = 0; i < 20; i++)); do
    is_ours "$1" || return 0
    sleep 0.5
  done
  kill -KILL "$1" 2> /dev/null || true
}

start() {
  local release node address pid offset deadline
  local environment=(HOME="$HOME" PATH=/usr/bin:/bin NO_COLOR=1)
  release=$(cd -P -- "$BASE/current/api" 2> /dev/null && pwd) || die "no current release to start"
  node=$(conf "$BASE/shared/deploy.conf" NODE_BIN)
  address=$(address)
  if answers; then
    die "$address answers, but not from our process; not starting (another account may hold it)"
  fi
  # A killed API leaves its socket file behind, and nothing can listen on it again.
  rm -f "$SOCKET"
  if on_socket; then
    chmod 700 "$BASE/run"
    environment+=(API_SOCKET="$SOCKET")
  fi
  rotate_log
  # The start is confirmed by a line in the log: on a full disk, make room.
  if ! printf '%s [ensure-api] starting %s\n' "$(date -u +%FT%TZ)" "${release#"$BASE"/releases/}" \
    >> "$LOG" 2> /dev/null; then
    : > "$LOG" 2> /dev/null || true
    log "starting ${release#"$BASE"/releases/} (log emptied: no space left)"
  fi
  offset=$(stat -c %s "$LOG" 2> /dev/null || echo 0)
  # setsid gives the API its own session, so it outlives the SSH session or
  # cron job that started it (checked on the server). env -i: the same
  # environment from cron and from SSH, and nothing in it that overrides
  # shared/.env. Closing fds 8 and 9 matters: they hold the deploy and
  # ensure-api locks, which the API would otherwise keep for as long as it runs.
  (cd -- "$release" &&
    exec env -i "${environment[@]}" \
      setsid "$node" "${NODE_FLAGS[@]}" "${API_ARGS[@]}" \
      >> "$LOG" 2>&1 < /dev/null 8>&- 9>&-) &
  pid=$!
  write_pid "$pid"
  deadline=$((SECONDS + START_TIMEOUT))
  while [ "$SECONDS" -lt "$deadline" ]; do
    sleep 0.5
    alive "$pid" || die "the API exited while starting (see $LOG)"
    # main.ts logs this line only once it holds the address. Not a pipeline:
    # grep -q stops reading early, and tail's SIGPIPE would fail it.
    if grep -qF "Listening on $address (pid $pid)" < <(tail -c +"$((offset + 1))" "$LOG") &&
      is_ours "$pid" && answers; then
      rm -f "$FAILFILE"
      log "API is up (pid $pid, HTTP $(health))"
      return 0
    fi
  done
  kill_pid "$pid"
  rm -f "$PIDFILE"
  die "the API did not start listening within ${START_TIMEOUT}s"
}

stop() {
  local pid i
  if pid=$(our_pid); then
    log "stopping pid $pid"
    kill_pid "$pid"
  fi
  rm -f "$PIDFILE"
  # Wait until nothing answers, so start() does not take our old process for
  # a stranger.
  for ((i = 0; i < 10; i++)); do
    answers || return 0
    sleep 0.5
  done
}

check() {
  local pid failures rss
  lock 0 || exit 0
  rotate_log
  [ -e "$BASE/current" ] || exit 0
  # The API can die between being found and its memory use being read.
  if pid=$(our_pid) && rss=$(ps -o rss= -p "$pid" 2> /dev/null | tr -d ' '); then
    if [ "${rss:-0}" -gt "$MAX_RSS_KB" ]; then
      log "API uses ${rss} kB, over ${MAX_RSS_KB} kB, restarting"
      stop
      start
      exit 0
    fi
    if answers; then
      rm -f "$FAILFILE"
      exit 0
    fi
    failures=$(($(cat "$FAILFILE" 2> /dev/null || echo 0) + 1))
    # A count that cannot be kept (full disk) would never reach 3.
    if ! { printf '%s\n' "$failures" > "$FAILFILE.new" && mv -f "$FAILFILE.new" "$FAILFILE"; } 2> /dev/null; then
      rm -f "$FAILFILE.new" 2> /dev/null || true
      failures=3
    fi
    if [ "$failures" -lt 3 ]; then
      log "API does not answer ($failures/3)"
      exit 0
    fi
    log "API did not answer 3 times, restarting"
    stop
  else
    log "API is not running"
  fi
  start
}

# Applies the migrations of release directory $1 with the API's node, heap
# flags and shared/.env, in the same clean environment as start(). migrate.js
# prints one line (no connection details), which reaches the public deploy log;
# node's own stderr (a crash, a stack with paths) goes to the API log instead.
migrate() {
  local dir node code=0
  dir=$(cd -P -- "$1/api" 2> /dev/null && pwd) || die "no api/ in $1"
  [ -f "$dir/dist/migrate.js" ] || die "no api/dist/migrate.js in $1"
  node=$(conf "$BASE/shared/deploy.conf" NODE_BIN)
  (cd -- "$dir" &&
    exec env -i HOME="$HOME" PATH=/usr/bin:/bin NO_COLOR=1 \
      timeout -k 10 "$MIGRATE_TIMEOUT" "$node" "${NODE_FLAGS[@]}" \
      "--env-file=$BASE/shared/.env" dist/migrate.js \
      < /dev/null 2>> "$LOG" 8>&- 9>&-) || code=$?
  if [ "$code" -ne 0 ]; then
    # 124/137: timeout stopped it before migrate.js could print its line.
    if [ "$code" -eq 124 ] || [ "$code" -eq 137 ]; then echo "migrate: failed (timeout)"; fi
    log "migrations failed (exit $code) for ${dir#"$BASE"/releases/}"
    return 1
  fi
  log "migrations applied for ${dir#"$BASE"/releases/}"
}

# Fills the place table with release $1's dist/geonames-import.js
# --if-empty, run like migrate(): one line (no connection details) to the
# deploy log, node's stderr to the API log. The import downloads the GeoNames
# dumps, so it runs on the first deploy only (an empty table); a refresh is a
# run by hand without --if-empty (README "Deployment").
geonames() {
  local dir node code=0
  dir=$(cd -P -- "$1/api" 2> /dev/null && pwd) || die "no api/ in $1"
  [ -f "$dir/dist/geonames-import.js" ] || return 0
  node=$(conf "$BASE/shared/deploy.conf" NODE_BIN)
  (cd -- "$dir" &&
    exec env -i HOME="$HOME" PATH=/usr/bin:/bin NO_COLOR=1 \
      timeout -k 10 "$GEONAMES_TIMEOUT" "$node" "${NODE_FLAGS[@]}" \
      "--env-file=$BASE/shared/.env" dist/geonames-import.js --if-empty \
      < /dev/null 2>> "$LOG" 8>&- 9>&-) || code=$?
  if [ "$code" -ne 0 ]; then
    if [ "$code" -eq 124 ] || [ "$code" -eq 137 ]; then echo "geonames: failed (timeout)"; fi
    log "place import failed (exit $code) for ${dir#"$BASE"/releases/}"
    return 1
  fi
}

# Runs the current release's dist/climate-fill.js like migrate(): the API's
# node, heap flags and shared/.env in a clean environment. Its one line goes
# to the API log (and stdout, for a run by hand); node's stderr to the log.
# One run at a time: the script holds a database lock.
climate_fill() {
  local dir node out code=0
  dir=$(cd -P -- "$BASE/current/api" 2> /dev/null && pwd) || die "no current release"
  [ -f "$dir/dist/climate-fill.js" ] || return 0
  node=$(conf "$BASE/shared/deploy.conf" NODE_BIN)
  out=$(cd -- "$dir" &&
    exec env -i HOME="$HOME" PATH=/usr/bin:/bin NO_COLOR=1 \
      timeout -k 10 "$CLIMATE_FILL_TIMEOUT" "$node" "${NODE_FLAGS[@]}" \
      "--env-file=$BASE/shared/.env" dist/climate-fill.js \
      < /dev/null 2>> "$LOG" 8>&- 9>&-) || code=$?
  # 124/137: timeout stopped it before it could print its line.
  if [ "$code" -eq 124 ] || [ "$code" -eq 137 ]; then out="climate-fill: failed (timeout)"; fi
  if [ -n "$out" ]; then
    log "$out"
    echo "$out"
  fi
  [ "$code" -eq 0 ]
}

status() {
  local pid
  if pid=$(our_pid); then
    echo "api: running, pid $pid, /api/health HTTP $(health)"
  else
    echo "api: not running, /api/health HTTP $(health)"
  fi
}

PORT=$(port)
case "${1:-check}" in
  check) check ;;
  restart)
    lock "$LOCK_WAIT" || die "another ensure-api run holds the lock"
    stop
    start
    ;;
  stop)
    lock "$LOCK_WAIT" || die "another ensure-api run holds the lock"
    stop
    ;;
  status) status ;;
  migrate)
    [ $# -eq 2 ] || die "usage: ensure-api.sh migrate <release dir>"
    migrate "$2"
    ;;
  geonames)
    [ $# -eq 2 ] || die "usage: ensure-api.sh geonames <release dir>"
    geonames "$2"
    ;;
  climate-fill) climate_fill ;;
  *) die "usage: ensure-api.sh [check|restart|stop|status|migrate <release dir>|geonames <release dir>|climate-fill]" ;;
esac
