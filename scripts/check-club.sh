#!/usr/bin/env bash
# Checks the club's settings against its flight log in myWebLog:
#   scripts/check-club.sh [token file] [settings file]
# Without a settings file, it suggests one. Only reads, saves nothing, and prints no names.
# YEAR=2025 scripts/check-club.sh looks at another year.
set -euo pipefail
cd "$(dirname "$0")/.."

token="$(realpath -m "${1:-myweblog-token}")"
club="$(realpath -m "${2:-club.json}")"
[[ -s "$token" ]] || { echo "$token is missing. Line 1 is the token, line 2 the client id." >&2; exit 1; }
settings=()
if [[ -e "$club" ]]; then settings=(-v "$club:/club.json:ro"); fi
exec docker run --rm -e CLUB_FILE=/club.json -e YEAR="${YEAR:-}" "${settings[@]}" \
  -v "$token:/run/secrets/myweblog-token:ro" -v "$PWD/server:/app/server:ro" -v "$PWD/package.json:/app/package.json:ro" \
  -w /app node:26-slim node server/check-club.mjs
