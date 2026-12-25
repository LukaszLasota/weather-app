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
# i18n_redirected cookie, then Accept-Language, so it must vary on both), or
# the static redirect page where the server ignores those rules. When the
# server redirects, each rule must work: a half-working set would send every
# visitor to English.
check_root() {
  local r
  r=$(fetch "$base/") || { reason="request failed"; return 1; }
  if ! status_is "$r" 302; then
    status_is "$r" 200 && has "$r" 'location.replace' && has "$r" 'href="/pl/"'
    return
  fi
  redirects_to "$r" en || return 1
  r=$(fetch -H "$polish" "$base/") || { reason="request failed"; return 1; }
  redirects_to "$r" pl || return 1
  r=$(fetch -H "$polish" -H 'Cookie: i18n_redirected=en' "$base/") || {
    reason="request failed"
    return 1
  }
  redirects_to "$r" en
}

polish='Accept-Language: pl-PL,pl;q=0.9'

# A root redirect to /$2/ that caches must not share across languages.
redirects_to() {
  status_is "$1" 302 &&
    has "$1" "^location: \\(https://[^/]*\\)\\{0,1\\}/$2/[[:space:]]*\$" &&
    has "$1" '^vary:.*accept-language' && has "$1" '^vary:.*cookie'
}

check_home() {
  local r
  r=$(fetch "$base/pl/") || { reason="request failed"; return 1; }
  # Vary on Cookie belongs to the root redirect only; here it would split caches.
  if grep -qi '^vary:.*cookie' <<< "$r"; then
    reason="/pl/ varies on Cookie"
    return 1
  fi
  status_is "$r" 200 && has "$r" 'WeatherHub' &&
    has "$r" '^strict-transport-security: max-age=' &&
    has "$r" '^x-content-type-options: nosniff' &&
    has "$r" '^x-frame-options: deny' &&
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

# The public Storybook: its own page, not the app shell, and its stories in a
# frame of the same site, which the rest of the site does not allow. DENY
# next to SAMEORIGIN would win in browsers and leave the frames empty. Its
# files are revalidated (index.json keeps its name across builds), and its
# missing files are a 404, not the app shell.
check_storybook() {
  local r
  r=$(fetch "$base/storybook/") || { reason="request failed"; return 1; }
  status_is "$r" 200 && has "$r" 'sb-manager' || return 1
  r=$(fetch "$base/storybook/iframe.html") || { reason="request failed"; return 1; }
  status_is "$r" 200 && has "$r" '^x-frame-options: sameorigin' &&
    has "$r" '^x-content-type-options: nosniff' || return 1
  if grep -qi '^x-frame-options: deny' <<< "$r"; then
    reason="iframe.html is sent with DENY as well"
    return 1
  fi
  r=$(fetch "$base/storybook/index.json") || { reason="request failed"; return 1; }
  status_is "$r" 200 && has "$r" '^cache-control: no-cache' || return 1
  r=$(fetch "$base/storybook/smoke-missing.js") || { reason="request failed"; return 1; }
  status_is "$r" 404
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
  status_is "$r" 404 && has "$r" '^content-type: application/json'
}

# A request with a body reaches the API too, not only plain ones.
check_api_body() {
  local r
  r=$(fetch -H 'Content-Type: application/json' -d '{"smoke":true}' "$base/api/smoke") ||
    { reason="request failed"; return 1; }
  status_is "$r" 404 && has "$r" '^content-type: application/json'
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

# /api has its own .htaccess: the rule of the document root must reach it too.
check_https_redirect() {
  local r path
  for path in / /api/health; do
    r=$(curl -sS --max-time 15 -o /dev/null -w '%{http_code} %{redirect_url}' "http://${base#https://}$path") ||
      { reason="request failed"; return 1; }
    [ "$r" = "301 $base$path" ] || {
      reason="$path got: $r"
      return 1
    }
  done
}

for check in check_root check_home check_assets check_deep_link check_storybook check_health \
  check_bare_api check_api_body check_api_docs check_validation check_https_redirect; do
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
