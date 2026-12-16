#!/usr/bin/env bash
# Checks a deployed WeatherHub from the outside and exits non-zero on the first
# check that still fails after a few attempts.
# Usage: scripts/deploy/smoke.sh https://<host>
set -euo pipefail

base=${1:?usage: smoke.sh https://<host>}
base=${base%/}
[[ $base == https://* ]] || {
  echo "smoke: the base URL must start with https://" >&2
  exit 1
}
ATTEMPTS=${SMOKE_ATTEMPTS:-5}
reason=''

# One request: the response headers, a blank line, then the body.
fetch() {
  curl -sS --max-time 15 --proto =https,http -D - "$@"
}

# Fails with $reason set unless the response in $1 has status $2.
status_is() {
  grep -q "^HTTP/[0-9.]* $2" <<< "$1" || {
    reason="expected HTTP $2, got: $(head -n 1 <<< "$1")"
    return 1
  }
}

has() {
  grep -qi -- "$2" <<< "$1" || {
    reason="no match for: $2"
    return 1
  }
}

check_home() {
  local r
  r=$(fetch "$base/") || { reason="request failed"; return 1; }
  status_is "$r" 200 && has "$r" 'WeatherHub' &&
    has "$r" '^strict-transport-security: max-age=' &&
    has "$r" '^x-content-type-options: nosniff' &&
    has "$r" '^cache-control: no-cache'
}

check_deep_link() {
  local r
  r=$(fetch "$base/miejsce/nie-istnieje") || { reason="request failed"; return 1; }
  status_is "$r" 200 && has "$r" 'WeatherHub'
}

check_health() {
  local r
  r=$(fetch "$base/api/health") || { reason="request failed"; return 1; }
  status_is "$r" 200 && has "$r" '"status":"ok"' &&
    has "$r" '^strict-transport-security: max-age='
}

# A bare /api goes to the API (its JSON 404), not to the app shell.
check_bare_api() {
  local r
  r=$(fetch "$base/api") || { reason="request failed"; return 1; }
  has "$r" '^content-type: application/json'
}

check_https_redirect() {
  local r
  r=$(curl -sS --max-time 15 -o /dev/null -w '%{http_code} %{redirect_url}' "http://${base#https://}/") ||
    { reason="request failed"; return 1; }
  [ "$r" = "301 $base/" ] || {
    reason="got: $r"
    return 1
  }
}

for check in check_home check_deep_link check_health check_bare_api check_https_redirect; do
  for ((attempt = 1; ; attempt++)); do
    reason=''
    if "$check"; then
      break
    fi
    if [ "$attempt" -ge "$ATTEMPTS" ]; then
      echo "smoke: $check failed: $reason" >&2
      exit 1
    fi
    sleep 3
  done
done
echo "smoke: $base OK"
