#!/usr/bin/env bash
# Runs the tests in a container, so nothing needs to be installed.
set -euo pipefail
cd "$(dirname "$0")/.."
exec docker run --rm -v "$PWD:/app:ro" -w /app node:26-slim node --test test/
