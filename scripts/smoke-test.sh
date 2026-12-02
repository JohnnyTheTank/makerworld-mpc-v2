#!/usr/bin/env bash
# Checks that a running HTTP server answers sensibly. Used on the Docker image in CI (ci.yml) and
# after a deploy (deploy.yml):
#
#   scripts/smoke-test.sh <base-url> [expected-version]
#
# With an expected version it first waits (up to a minute) until /healthz reports that version, so
# a blue-green deploy is checked on the new machine. /mcp is called without any authorization:
# initialize and tools/list must answer 200, and the tool list must be read-only.
# It makes no request to MakerWorld.
set -euo pipefail

base="${1:?usage: smoke-test.sh <base-url> [expected-version]}"
base="${base%/}"
want="${2:-}"

fail() {
  echo "::error::smoke test: $*" >&2
  exit 1
}

got=""
for i in $(seq 1 12); do
  got=$(curl -fsS --max-time 10 "$base/healthz" | sed -n 's/.*"version":"\([^"]*\)".*/\1/p' || true)
  if [ -n "$got" ] && { [ -z "$want" ] || [ "$got" = "$want" ]; }; then break; fi
  echo "healthz reports '${got:-nothing}', waiting for ${want:-an answer} ($i/12)…"
  sleep 5
done
[ -n "$got" ] || fail "$base/healthz does not answer"
[ -z "$want" ] || [ "$got" = "$want" ] || fail "$base/healthz reports $got, expected $want"
echo "ok   healthz $got"

curl -fsS --max-time 10 "$base/.well-known/mcp/server-card" | grep -q '"streamable-http"' ||
  fail "server card"
curl -fsS --max-time 10 -o /dev/null "$base/privacy" || fail "/privacy"
curl -fsS --max-time 10 -H 'Accept: text/html' "$base/" | grep -q 'search_models' ||
  fail "landing page does not list the tools"
echo "ok   server card, /privacy, landing page"

if [[ "$base" == https://* ]]; then
  curl -fsS --max-time 10 -o /dev/null -D - "$base/" | grep -qi '^strict-transport-security: max-age=' ||
    fail "no Strict-Transport-Security header"
  echo "ok   HSTS"
fi

post() {
  curl -sS --max-time 10 -X POST "$base/mcp" -w '\n%{http_code}' \
    -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' --data "$1"
}

initialize='{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"smoke-test","version":"1"}}}'
out=$(post "$initialize")
[ "$(echo "$out" | tail -1)" = "200" ] || fail "/mcp initialize answered $(echo "$out" | tail -1), expected 200"
echo "$out" | grep -q '"serverInfo"' || fail "/mcp initialize: no serverInfo"
echo "ok   /mcp initialize → 200 without authorization"

out=$(post '{"jsonrpc":"2.0","id":2,"method":"tools/list"}')
[ "$(echo "$out" | tail -1)" = "200" ] || fail "/mcp tools/list answered $(echo "$out" | tail -1), expected 200"
echo "$out" | grep -q '"search_models"' || fail "/mcp tools/list: search_models is missing"
if echo "$out" | grep -q '"readOnlyHint":false'; then
  fail "/mcp tools/list: the public server lists a tool that is not read-only"
fi
echo "ok   /mcp tools/list → read-only tools"
