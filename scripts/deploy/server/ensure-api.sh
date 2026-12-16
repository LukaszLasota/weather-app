#!/usr/bin/env bash
# Keeps the WeatherHub API running on the server. Cron runs `check` every
# minute; remote.sh runs `restart` on every deploy.
#
#   check     start the API when it is not running; restart it after three
#             checks in a row without an answer
#   restart   stop the API and start the current release
#   stop      stop the API
#   status    print whether the API runs and what /api/health answers
#
# The API is a plain `node` process listening on 127.0.0.1:$PORT behind the
# `.htaccess` proxy. The loopback interface and its ports are shared by every
# account on the server, so an answer on the port proves nothing: a process is
# ours only when the PID file names it and its working directory is one of our
# releases. The script never starts the API while something else answers on
# the port.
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
MAX_LOG_BYTES=${WEATHERHUB_MAX_LOG_BYTES:-$((5 * 1024 * 1024))}
START_TIMEOUT=${WEATHERHUB_START_TIMEOUT:-30}
# Heap limits measured for the shared 2 GB account (open-questions.md, A5).
NODE_FLAGS=(--max-old-space-size=128 --max-semi-space-size=2)

log() {
  printf '%s [ensure-api] %s\n' "$(date -u +%FT%TZ)" "$*" >> "$LOG"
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

# True while the process exists and is not a zombie (a node started by this
# run stays our child until the script exits).
running() {
  local state
  state=$(ps -o stat= -p "$1" 2> /dev/null) || return 1
  [[ $state != Z* ]]
}

# Prints the PID of our API process, or fails when it is not running.
our_pid() {
  local pid cwd
  pid=$(cat "$PIDFILE" 2> /dev/null) || return 1
  [[ $pid =~ ^[0-9]+$ ]] && running "$pid" || return 1
  cwd=$(readlink "/proc/$pid/cwd" 2> /dev/null) || return 1
  [[ $cwd == "$BASE"/releases/*/api ]] || return 1
  printf '%s\n' "$pid"
}

# The HTTP status of /api/health, or 000 when nothing answers.
health() {
  curl -s -o /dev/null --max-time 3 -w '%{http_code}' "http://127.0.0.1:$PORT/api/health" || true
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
  # Copy and truncate: node keeps the file open in append mode.
  cp "$LOG" "$LOG.1"
  : > "$LOG"
}

start() {
  local release node pid i
  release=$(cd -P -- "$BASE/current/api" 2> /dev/null && pwd) || die "no current release to start"
  node=$(conf "$BASE/shared/deploy.conf" NODE_BIN)
  if answers; then
    die "port $PORT answers, but not from our process; not starting (another account may hold it)"
  fi
  log "starting ${release#"$BASE"/releases/}"
  # setsid and nohup exec in place, so $! is the node process itself. Closing
  # fds 8 and 9 matters: they hold the deploy and ensure-api locks, which the
  # API would otherwise keep for as long as it runs.
  (cd -- "$release" &&
    exec setsid nohup "$node" "${NODE_FLAGS[@]}" --env-file="$BASE/shared/.env" dist/main.js \
      >> "$LOG" 2>&1 < /dev/null 8>&- 9>&-) &
  pid=$!
  printf '%s\n' "$pid" > "$PIDFILE"
  for ((i = 0; i < START_TIMEOUT * 2; i++)); do
    sleep 0.5
    running "$pid" || die "the API exited while starting (see $LOG)"
    if answers; then
      our_pid > /dev/null || die "pid $pid is not a WeatherHub release"
      rm -f "$FAILFILE"
      log "API is up (HTTP $(health))"
      return 0
    fi
  done
  stop
  die "the API did not answer within ${START_TIMEOUT}s"
}

stop() {
  local pid i
  if ! pid=$(our_pid); then
    rm -f "$PIDFILE"
    return 0
  fi
  log "stopping pid $pid"
  kill -TERM "$pid" 2> /dev/null || true
  # main.ts exits at most 3 s after SIGTERM.
  for ((i = 0; i < 20; i++)); do
    running "$pid" || break
    sleep 0.5
  done
  kill -KILL "$pid" 2> /dev/null || true
  rm -f "$PIDFILE"
  # Wait for the port to close, so start() does not take our old process
  # for a stranger.
  for ((i = 0; i < 10; i++)); do
    answers || return 0
    sleep 0.5
  done
}

check() {
  local failures
  exec 9> "$BASE/run/ensure-api.lock"
  flock -n 9 || exit 0
  rotate_log
  [ -e "$BASE/current" ] || exit 0
  if our_pid > /dev/null; then
    if answers; then
      rm -f "$FAILFILE"
      exit 0
    fi
    failures=$(($(cat "$FAILFILE" 2> /dev/null || echo 0) + 1))
    printf '%s\n' "$failures" > "$FAILFILE"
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

restart() {
  exec 9> "$BASE/run/ensure-api.lock"
  flock -w 60 9 || die "another ensure-api run holds the lock"
  stop
  start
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
  restart) restart ;;
  stop) stop ;;
  status) status ;;
  *) die "usage: ensure-api.sh [check|restart|stop|status]" ;;
esac
