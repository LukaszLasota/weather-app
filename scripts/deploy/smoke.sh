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
RETRY_DELAY=${SMOKE_RETRY_DELAY:-3}
reason=''
asset=''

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

# The bare root sends visitors to a language: a 302 from .htaccess (by the
# i18n_redirected cookie or Accept-Language, so it must vary on both), or the
# static redirect page where the server ignores that rule.
check_root() {
  local r
  r=$(fetch "$base/") || { reason="request failed"; return 1; }
  if status_is "$r" 302; then
    has "$r" '^location: \(https://[^/]*\)\{0,1\}/\(pl\|en\)/[[:space:]]*$' &&
      has "$r" '^vary:.*accept-language' && has "$r" '^vary:.*cookie'
  else
    status_is "$r" 200 && has "$r" 'location.replace' && has "$r" 'href="/pl/"'
  fi
}

check_home() {
  local r
  r=$(fetch "$base/pl/") || { reason="request failed"; return 1; }
  status_is "$r" 200 && has "$r" 'WeatherHub' &&
    has "$r" '^strict-transport-security: max-age=' &&
    has "$r" '^x-content-type-options: nosniff' &&
    has "$r" '^cache-control: no-cache' || return 1
  asset=$(grep -o '/_nuxt/[A-Za-z0-9._-]*\.js' <<< "$r" | head -n 1 || true)
  [ -n "$asset" ] || {
    reason="no /_nuxt/ script in the page"
    return 1
  }
}

# Build assets: cached for a year when they exist, a plain 404 when not (so
# Nuxt reloads a stale page, and no error is cached).
check_assets() {
  local r
  r=$(fetch "$base$asset") || { reason="request failed"; return 1; }
  status_is "$r" 200 && has "$r" '^cache-control: .*immutable' || return 1
  r=$(fetch "$base/_nuxt/smoke-missing.js") || { reason="request failed"; return 1; }
  status_is "$r" 404 || return 1
  if grep -qi '^cache-control: .*immutable' <<< "$r"; then
    reason="a missing asset is cached as immutable"
    return 1
  fi
}

check_deep_link() {
  local r
  r=$(fetch "$base/pl/place/nie-istnieje") || { reason="request failed"; return 1; }
  status_is "$r" 200 && has "$r" 'WeatherHub' && has "$r" '^cache-control: no-cache'
}

check_health() {
  local r
  r=$(fetch "$base/api/health") || { reason="request failed"; return 1; }
  status_is "$r" 200 && has "$r" '"status":"ok"' &&
    has "$r" '^strict-transport-security: max-age=' &&
    has "$r" '^x-content-type-options: nosniff'
}

# A bare /api goes to the API (its JSON 404), not to the app shell.
check_bare_api() {
  local r
  r=$(fetch "$base/api") || { reason="request failed"; return 1; }
  has "$r" '^content-type: application/json'
}

# The OpenAPI document lists the public routes. It needs no call to the
# weather source: an outage there must not roll back a deploy.
check_api_docs() {
  local r
  r=$(fetch "$base/api/docs-json") || { reason="request failed"; return 1; }
  status_is "$r" 200 && has "$r" '^content-type: application/json' &&
    has "$r" '"/api/forecast"' && has "$r" '"/api/places/search"' &&
    has "$r" '"/api/places/{id}"'
}

# Query validation works: a latitude out of range is a 400, before any cache
# or source lookup. The only check the request limit counts (60 a minute per
# address, before validation): the runner's address sends nothing else, so a
# 429 here means the limit itself broke.
check_validation() {
  local r
  r=$(fetch "$base/api/forecast?lat=999&lon=0") || { reason="request failed"; return 1; }
  status_is "$r" 400 && has "$r" '"statusCode":400'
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

for check in check_root check_home check_assets check_deep_link check_health check_bare_api check_api_docs \
  check_validation check_https_redirect; do
  for ((attempt = 1; ; attempt++)); do
    reason=''
    if "$check"; then
      break
    fi
    if [ "$attempt" -ge "$ATTEMPTS" ]; then
      echo "smoke: $check failed: $reason" >&2
      exit 1
    fi
    sleep "$RETRY_DELAY"
  done
done
echo "smoke: $base OK"
