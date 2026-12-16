#!/usr/bin/env bash
set -euo pipefail
log=$(mktemp)
trap 'rm -f "$log"' EXIT
if npm ci --no-audit --no-fund 2>&1 | tee "$log"; then
  exit 0
fi
if grep -Fq 'can only install packages when' "$log" && grep -Fq 'are in sync' "$log"; then
  echo 'mismatch=true' >> "$GITHUB_OUTPUT"
fi
exit 1
