#!/usr/bin/env bash
# Checks a deployed WeatherHub from the outside. Exits non-zero on the first
# failed check. Usage: scripts/deploy/smoke.sh https://<host>
set -euo pipefail

base=${1:?usage: smoke.sh https://<host>}
base=${base%/}
[[ $base == https://* ]] || {
  echo "smoke: the base URL must start with https://" >&2
  exit 1
}
curl_opts=(-sS --max-time 15 --retry 3 --retry-delay 2 --retry-all-errors --proto =https,http)

fail() {
  echo "smoke: $*" >&2
  exit 1
}

# Prints the response headers and body of one request.
fetch() {
  curl "${curl_opts[@]}" -D - "$@"
}

page=$(fetch "$base/") || fail "GET / failed"
grep -q '^HTTP/[0-9.]* 200' <<< "$page" || fail "GET / is not 200"
grep -q 'WeatherHub' <<< "$page" || fail "GET / does not look like WeatherHub"
grep -qi '^strict-transport-security: max-age=' <<< "$page" || fail "GET / has no HSTS header"
grep -qi '^x-content-type-options: nosniff' <<< "$page" || fail "GET / has no X-Content-Type-Options"

deep=$(fetch "$base/miejsce/nie-istnieje") || fail "GET a deep link failed"
grep -q '^HTTP/[0-9.]* 200' <<< "$deep" || fail "a deep link does not get the app shell (200.html)"
grep -q 'WeatherHub' <<< "$deep" || fail "a deep link does not get the app shell"

health=$(fetch "$base/api/health") || fail "GET /api/health failed"
grep -q '^HTTP/[0-9.]* 200' <<< "$health" || fail "/api/health is not 200: $(tail -n 1 <<< "$health")"
grep -q '"status":"ok"' <<< "$health" || fail "/api/health is not ok: $(tail -n 1 <<< "$health")"
grep -qi '^strict-transport-security: max-age=' <<< "$health" || fail "/api/health has no HSTS header"

# A bare /api goes to the API (its JSON 404), not to the app shell.
bare=$(fetch "$base/api") || fail "GET /api failed"
grep -qi '^content-type: application/json' <<< "$bare" || fail "GET /api is not answered by the API"

plain=$(curl -sS --max-time 15 -o /dev/null -w '%{http_code} %{redirect_url}' "http://${base#https://}/") ||
  fail "GET http:// failed"
[ "$plain" = "301 $base/" ] || fail "http:// does not redirect to https:// (got: $plain)"

echo "smoke: $base OK"
